import express from 'express';
import { randomBytes } from 'node:crypto';
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { hashPassword, issueToken, publicUser, readToken, verifyPassword } from './auth.js';
import { rowToQuestion, rowToQuiz, tx } from './db.js';
import { httpError } from './rooms.js';

export const CATEGORIES = ['Общие знания', 'IT', 'Наука', 'История', 'География', 'Кино и музыка', 'Спорт', 'Другое'];
const IMAGE_TYPES = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif' };

export function apiRouter({ db, rooms, secret, uploadsDir }) {
  const r = express.Router();
  const wrap = (fn) => (req, res, next) => {
    try {
      const out = fn(req, res);
      if (out !== undefined) res.json(out);
    } catch (err) {
      next(err);
    }
  };

  const auth = (req, _res, next) => {
    const token = (req.get('authorization') || '').replace(/^Bearer /, '');
    const uid = readToken(token, secret);
    const user = uid && db.prepare('SELECT * FROM users WHERE id = ?').get(uid);
    if (!user) return next(httpError(401, 'Нужно войти в аккаунт'));
    req.user = publicUser(user);
    next();
  };
  const organizer = (req, _res, next) =>
    req.user.role === 'organizer' ? next() : next(httpError(403, 'Доступно только организаторам'));

  r.get('/meta', wrap(() => ({ categories: CATEGORIES })));

  r.post(
    '/auth/register',
    wrap((req) => {
      const email = String(req.body.email || '').trim().toLowerCase();
      const name = String(req.body.name || '').trim().slice(0, 40);
      const password = String(req.body.password || '');
      const role = req.body.role === 'organizer' ? 'organizer' : 'participant';
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw httpError(400, 'Проверьте адрес почты');
      if (name.length < 2) throw httpError(400, 'Имя должно быть не короче двух символов');
      if (password.length < 6) throw httpError(400, 'Пароль должен быть не короче шести символов');
      if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(email)) {
        throw httpError(409, 'Аккаунт с этой почтой уже есть');
      }
      const { lastInsertRowid } = db
        .prepare('INSERT INTO users (email, name, role, password_hash) VALUES (?, ?, ?, ?)')
        .run(email, name, role, hashPassword(password));
      const user = db.prepare('SELECT * FROM users WHERE id = ?').get(lastInsertRowid);
      return { token: issueToken(user.id, secret), user: publicUser(user) };
    }),
  );

  r.post(
    '/auth/login',
    wrap((req) => {
      const email = String(req.body.email || '').trim().toLowerCase();
      const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
      if (!user || !verifyPassword(String(req.body.password || ''), user.password_hash)) {
        throw httpError(401, 'Неверная почта или пароль');
      }
      return { token: issueToken(user.id, secret), user: publicUser(user) };
    }),
  );

  r.get('/auth/me', auth, wrap((req) => ({ user: req.user })));

  // Квизы организатора
  r.get(
    '/quizzes',
    auth,
    organizer,
    wrap((req) => {
      const rows = db
        .prepare(
          `SELECT q.*,
             (SELECT COUNT(*) FROM questions WHERE quiz_id = q.id) AS question_count,
             (SELECT COUNT(*) FROM sessions WHERE quiz_id = q.id AND status = 'finished') AS runs
           FROM quizzes q WHERE owner_id = ? ORDER BY updated_at DESC`,
        )
        .all(req.user.id);
      return rows.map((row) => ({ ...rowToQuiz(row), questionCount: row.question_count, runs: row.runs }));
    }),
  );

  r.get(
    '/quizzes/:id',
    auth,
    organizer,
    wrap((req) => {
      const quiz = ownQuiz(db, req.params.id, req.user.id);
      const questions = db
        .prepare('SELECT * FROM questions WHERE quiz_id = ? ORDER BY position')
        .all(quiz.id)
        .map(rowToQuestion);
      return { ...quiz, questions };
    }),
  );

  r.post(
    '/quizzes',
    auth,
    organizer,
    wrap((req) => {
      const data = validateQuiz(req.body);
      const id = tx(db, () => {
        const { lastInsertRowid } = db
          .prepare(
            `INSERT INTO quizzes (owner_id, title, description, time_per_question, base_points, speed_bonus, show_answers, shuffle_questions)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .run(req.user.id, ...quizColumns(data));
        saveQuestions(db, Number(lastInsertRowid), data.questions);
        return Number(lastInsertRowid);
      });
      return { id };
    }),
  );

  r.put(
    '/quizzes/:id',
    auth,
    organizer,
    wrap((req) => {
      const quiz = ownQuiz(db, req.params.id, req.user.id);
      const data = validateQuiz(req.body);
      tx(db, () => {
        db.prepare(
          `UPDATE quizzes SET title = ?, description = ?, time_per_question = ?, base_points = ?, speed_bonus = ?,
             show_answers = ?, shuffle_questions = ?, updated_at = datetime('now') WHERE id = ?`,
        ).run(...quizColumns(data), quiz.id);
        db.prepare('DELETE FROM questions WHERE quiz_id = ?').run(quiz.id);
        saveQuestions(db, quiz.id, data.questions);
      });
      return { id: quiz.id };
    }),
  );

  r.delete(
    '/quizzes/:id',
    auth,
    organizer,
    wrap((req) => {
      const quiz = ownQuiz(db, req.params.id, req.user.id);
      db.prepare('DELETE FROM quizzes WHERE id = ?').run(quiz.id);
      return { ok: true };
    }),
  );

  r.post(
    '/uploads',
    auth,
    organizer,
    wrap((req) => {
      const match = /^data:([\w/+.-]+);base64,(.+)$/.exec(String(req.body.dataUrl || ''));
      const ext = match && IMAGE_TYPES[match[1]];
      if (!ext) throw httpError(400, 'Поддерживаются PNG, JPEG, WebP и GIF');
      const buf = Buffer.from(match[2], 'base64');
      if (buf.length > 3 * 1024 * 1024) throw httpError(400, 'Картинка должна весить не больше 3 МБ');
      mkdirSync(uploadsDir, { recursive: true });
      const name = `${randomBytes(12).toString('hex')}.${ext}`;
      writeFileSync(join(uploadsDir, name), buf);
      return { url: `/uploads/${name}` };
    }),
  );

  // Запуск комнаты
  r.post(
    '/sessions',
    auth,
    organizer,
    wrap((req) => rooms.create(Number(req.body.quizId), req.user)),
  );

  r.get(
    '/sessions/code/:code',
    auth,
    wrap((req) => {
      const room = rooms.get(req.params.code);
      if (!room) throw httpError(404, 'Комната с таким кодом не найдена');
      return { code: room.code, quizTitle: room.quiz.title, phase: room.phase, isHost: room.hostId === req.user.id };
    }),
  );

  // История: проведённые и пройденные квизы
  r.get(
    '/history',
    auth,
    wrap((req) => {
      const hosted = db
        .prepare(
          `SELECT s.id, s.code, s.quiz_title, s.status, s.created_at, s.finished_at,
             (SELECT COUNT(*) FROM players WHERE session_id = s.id) AS players,
             (SELECT nickname FROM players WHERE session_id = s.id AND place = 1 ORDER BY nickname LIMIT 1) AS winner,
             (SELECT MAX(score) FROM players WHERE session_id = s.id) AS top_score
           FROM sessions s WHERE s.host_id = ? AND s.status = 'finished' ORDER BY s.id DESC LIMIT 50`,
        )
        .all(req.user.id);
      const played = db
        .prepare(
          `SELECT s.id, s.quiz_title, s.finished_at, s.created_at, p.score, p.place, p.nickname,
             (SELECT COUNT(*) FROM players WHERE session_id = s.id) AS players,
             (SELECT COUNT(*) FROM answers WHERE player_id = p.id AND is_correct = 1) AS correct,
             (SELECT COUNT(*) FROM answers WHERE player_id = p.id) AS answered
           FROM players p JOIN sessions s ON s.id = p.session_id
           WHERE p.user_id = ? AND s.status = 'finished' ORDER BY s.id DESC LIMIT 50`,
        )
        .all(req.user.id);
      return { hosted, played };
    }),
  );

  r.get(
    '/sessions/:id/results',
    auth,
    wrap((req) => {
      const s = db.prepare('SELECT * FROM sessions WHERE id = ?').get(Number(req.params.id));
      if (!s) throw httpError(404, 'Игра не найдена');
      const me = db.prepare('SELECT id FROM players WHERE session_id = ? AND user_id = ?').get(s.id, req.user.id);
      if (s.host_id !== req.user.id && !me) throw httpError(403, 'Нет доступа к этой игре');
      const players = db
        .prepare('SELECT id, user_id, nickname, score, place FROM players WHERE session_id = ? ORDER BY place, nickname')
        .all(s.id);
      const questions = db
        .prepare('SELECT * FROM questions WHERE quiz_id = ? ORDER BY position')
        .all(s.quiz_id)
        .map(rowToQuestion);
      const stats = db
        .prepare(
          `SELECT question_id, COUNT(*) AS answered, SUM(is_correct) AS correct, AVG(elapsed_ms) AS avg_ms
           FROM answers WHERE session_id = ? GROUP BY question_id`,
        )
        .all(s.id);
      const byQ = new Map(stats.map((x) => [x.question_id, x]));
      return {
        session: { id: s.id, quizTitle: s.quiz_title, status: s.status, createdAt: s.created_at, finishedAt: s.finished_at },
        isHost: s.host_id === req.user.id,
        players: players.map((p) => ({ nickname: p.nickname, score: p.score, place: p.place, isMe: p.user_id === req.user.id })),
        questions: questions.map((q) => ({
          id: q.id,
          text: q.text,
          category: q.category,
          answered: byQ.get(q.id)?.answered ?? 0,
          correct: byQ.get(q.id)?.correct ?? 0,
          avgMs: Math.round(byQ.get(q.id)?.avg_ms ?? 0),
        })),
      };
    }),
  );

  return r;
}

function ownQuiz(db, id, userId) {
  const row = db.prepare('SELECT * FROM quizzes WHERE id = ?').get(Number(id));
  if (!row) throw httpError(404, 'Квиз не найден');
  if (row.owner_id !== userId) throw httpError(403, 'Это чужой квиз');
  return rowToQuiz(row);
}

const clampInt = (v, min, max, fallback) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(Math.max(n, min), max) : fallback;
};

export function validateQuiz(body) {
  const title = String(body.title || '').trim().slice(0, 80);
  if (!title) throw httpError(400, 'Укажите название квиза');
  const questions = Array.isArray(body.questions) ? body.questions : [];
  if (questions.length === 0) throw httpError(400, 'Добавьте хотя бы один вопрос');
  if (questions.length > 50) throw httpError(400, 'В квизе может быть не больше 50 вопросов');

  return {
    title,
    description: String(body.description || '').trim().slice(0, 300),
    timePerQuestion: clampInt(body.timePerQuestion, 5, 120, 20),
    basePoints: clampInt(body.basePoints, 100, 2000, 1000),
    speedBonus: body.speedBonus !== false,
    showAnswers: body.showAnswers !== false,
    shuffleQuestions: Boolean(body.shuffleQuestions),
    questions: questions.map((q, i) => {
      const n = i + 1;
      const kind = q.kind === 'image' ? 'image' : 'text';
      const text = String(q.text || '').trim().slice(0, 300);
      if (!text) throw httpError(400, `Вопрос ${n}: добавьте текст вопроса`);
      const imageUrl = kind === 'image' ? String(q.imageUrl || '').trim() : null;
      if (kind === 'image' && !imageUrl) throw httpError(400, `Вопрос ${n}: загрузите картинку`);
      const options = (Array.isArray(q.options) ? q.options : [])
        .map((o, k) => ({ id: String(o.id || `o${k + 1}`), text: String(o.text || '').trim().slice(0, 120) }))
        .filter((o) => o.text);
      if (options.length < 2) throw httpError(400, `Вопрос ${n}: нужно минимум два варианта ответа`);
      if (options.length > 6) throw httpError(400, `Вопрос ${n}: не больше шести вариантов`);
      if (new Set(options.map((o) => o.id)).size !== options.length) throw httpError(400, `Вопрос ${n}: повторяются варианты`);
      const ids = new Set(options.map((o) => o.id));
      const correct = [...new Set((Array.isArray(q.correct) ? q.correct : []).map(String))].filter((id) => ids.has(id));
      const multiple = Boolean(q.multiple);
      if (correct.length === 0) throw httpError(400, `Вопрос ${n}: отметьте правильный ответ`);
      if (!multiple && correct.length > 1) throw httpError(400, `Вопрос ${n}: при одиночном выборе правильный ответ один`);
      return {
        category: CATEGORIES.includes(q.category) ? q.category : 'Общие знания',
        kind,
        text,
        imageUrl,
        multiple,
        timeLimit: q.timeLimit ? clampInt(q.timeLimit, 5, 120, null) : null,
        options,
        correct,
      };
    }),
  };
}

function quizColumns(d) {
  return [d.title, d.description, d.timePerQuestion, d.basePoints, +d.speedBonus, +d.showAnswers, +d.shuffleQuestions];
}

function saveQuestions(db, quizId, questions) {
  const insert = db.prepare(
    `INSERT INTO questions (quiz_id, position, category, kind, text, image_url, multiple, time_limit, options, correct)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  questions.forEach((q, i) =>
    insert.run(quizId, i, q.category, q.kind, q.text, q.imageUrl, +q.multiple, q.timeLimit,
      JSON.stringify(q.options), JSON.stringify(q.correct)),
  );
}
