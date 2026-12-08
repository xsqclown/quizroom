import { rowToQuestion, rowToQuiz, tx } from './db.js';
import { isCorrect, makeRoomCode, rank, scoreAnswer } from './scoring.js';

const REVEAL_GRACE_MS = 300;

// Живая комната: состояние квиза в памяти, итоги пишутся в БД.
// Фазы: lobby → question → reveal → question → … → finished.
export class RoomManager {
  constructor({ db, io, now = () => Date.now(), setTimer = unrefTimeout, clearTimer = clearTimeout }) {
    this.db = db;
    this.io = io;
    this.now = now;
    this.setTimer = setTimer;
    this.clearTimer = clearTimer;
    this.rooms = new Map();
  }

  create(quizId, host) {
    const quizRow = this.db.prepare('SELECT * FROM quizzes WHERE id = ?').get(quizId);
    if (!quizRow) throw httpError(404, 'Квиз не найден');
    if (quizRow.owner_id !== host.id) throw httpError(403, 'Можно запускать только свои квизы');
    const quiz = rowToQuiz(quizRow);
    let questions = this.db
      .prepare('SELECT * FROM questions WHERE quiz_id = ? ORDER BY position')
      .all(quizId)
      .map(rowToQuestion);
    if (questions.length === 0) throw httpError(400, 'В квизе нет вопросов');
    if (quiz.shuffleQuestions) questions = shuffle(questions);

    let code;
    do code = makeRoomCode();
    while (this.rooms.has(code));

    const { lastInsertRowid } = this.db
      .prepare('INSERT INTO sessions (quiz_id, host_id, code, quiz_title) VALUES (?, ?, ?, ?)')
      .run(quizId, host.id, code, quiz.title);

    const room = {
      code,
      sessionId: Number(lastInsertRowid),
      hostId: host.id,
      quiz,
      questions,
      phase: 'lobby',
      index: -1,
      startedAt: 0,
      deadline: 0,
      timer: null,
      players: new Map(), // userId → { playerId, userId, nickname, score, online }
      answers: new Map(), // questionId → Map(userId → { chosen, correct, points, elapsedMs })
    };
    this.rooms.set(code, room);
    return { code, sessionId: room.sessionId };
  }

  get(code) {
    return this.rooms.get(String(code || '').toUpperCase());
  }

  join(code, user, nickname) {
    const room = this.get(code);
    if (!room) throw httpError(404, 'Комната не найдена или квиз уже закончился');
    if (room.hostId === user.id) throw httpError(400, 'Ведущий не может играть в своём квизе');
    let player = room.players.get(user.id);
    if (!player) {
      if (room.phase === 'finished') throw httpError(400, 'Квиз уже закончился');
      const name = cleanNickname(nickname) || user.name;
      const { lastInsertRowid } = this.db
        .prepare('INSERT INTO players (session_id, user_id, nickname) VALUES (?, ?, ?)')
        .run(room.sessionId, user.id, name);
      player = { playerId: Number(lastInsertRowid), userId: user.id, nickname: name, score: 0, online: 0 };
      room.players.set(user.id, player);
    }
    return { room, player };
  }

  start(code, userId) {
    const room = this.requireHost(code, userId);
    if (room.phase !== 'lobby') throw httpError(400, 'Квиз уже идёт');
    if (room.players.size === 0) throw httpError(400, 'Дождитесь хотя бы одного участника');
    this.db.prepare("UPDATE sessions SET status = 'live' WHERE id = ?").run(room.sessionId);
    this.openQuestion(room, 0);
  }

  next(code, userId) {
    const room = this.requireHost(code, userId);
    if (room.phase === 'question') return this.closeQuestion(room);
    if (room.phase !== 'reveal') throw httpError(400, 'Сейчас нельзя перейти дальше');
    if (room.index + 1 >= room.questions.length) return this.finish(room);
    this.openQuestion(room, room.index + 1);
  }

  finishEarly(code, userId) {
    const room = this.requireHost(code, userId);
    if (room.phase === 'finished') return;
    if (room.phase === 'question') this.closeQuestion(room, { silent: true });
    this.finish(room);
  }

  answer(code, userId, questionId, chosen) {
    const room = this.get(code);
    if (!room) throw httpError(404, 'Комната не найдена');
    const player = room.players.get(userId);
    if (!player) throw httpError(403, 'Сначала присоединитесь к квизу');
    const question = room.questions[room.index];
    const now = this.now();
    if (room.phase !== 'question' || !question || question.id !== questionId || now > room.deadline) {
      throw httpError(400, 'Время на ответ вышло');
    }
    const bucket = room.answers.get(question.id);
    if (bucket.has(userId)) throw httpError(400, 'Ответ уже принят');

    const ids = Array.isArray(chosen) ? chosen.map(String) : [];
    const valid = new Set(question.options.map((o) => o.id));
    if (ids.length === 0 || !ids.every((id) => valid.has(id))) throw httpError(400, 'Выберите вариант ответа');
    if (!question.multiple && ids.length > 1) throw httpError(400, 'Здесь можно выбрать только один вариант');

    const elapsedMs = now - room.startedAt;
    const correct = isCorrect(ids, question.correct);
    const points = scoreAnswer({
      correct,
      elapsedMs,
      limitMs: room.deadline - room.startedAt,
      basePoints: room.quiz.basePoints,
      speedBonus: room.quiz.speedBonus,
    });
    bucket.set(userId, { chosen: ids, correct, points, elapsedMs });
    player.score += points;

    this.db
      .prepare(
        'INSERT INTO answers (session_id, question_id, player_id, chosen, is_correct, points, elapsed_ms) VALUES (?, ?, ?, ?, ?, ?, ?)',
      )
      .run(room.sessionId, question.id, player.playerId, JSON.stringify(ids), correct ? 1 : 0, points, elapsedMs);
    this.db.prepare('UPDATE players SET score = ? WHERE id = ?').run(player.score, player.playerId);

    this.emitHost(room);
    if (bucket.size >= this.onlineCount(room)) this.closeQuestion(room);
    return { accepted: true };
  }

  setOnline(code, userId, delta) {
    const room = this.get(code);
    const player = room?.players.get(userId);
    if (!player) return;
    player.online = Math.max(0, player.online + delta);
    this.broadcast(room);
  }

  openQuestion(room, index) {
    const question = room.questions[index];
    const limit = (question.timeLimit || room.quiz.timePerQuestion) * 1000;
    room.phase = 'question';
    room.index = index;
    room.startedAt = this.now();
    room.deadline = room.startedAt + limit;
    room.answers.set(question.id, new Map());
    this.clearTimer(room.timer);
    room.timer = this.setTimer(() => this.closeQuestion(room), limit + REVEAL_GRACE_MS);
    this.broadcast(room);
  }

  closeQuestion(room, { silent = false } = {}) {
    if (room.phase !== 'question') return;
    this.clearTimer(room.timer);
    room.timer = null;
    room.phase = 'reveal';
    room.deadline = Math.min(room.deadline, this.now());
    if (!silent) this.broadcast(room);
  }

  finish(room) {
    this.clearTimer(room.timer);
    room.phase = 'finished';
    const ranked = rank([...room.players.values()]);
    tx(this.db, () => {
      const setPlace = this.db.prepare('UPDATE players SET score = ?, place = ? WHERE id = ?');
      for (const p of ranked) setPlace.run(p.score, p.place, p.playerId);
      this.db
        .prepare("UPDATE sessions SET status = 'finished', finished_at = datetime('now') WHERE id = ?")
        .run(room.sessionId);
    });
    this.broadcast(room);
    // Комнату держим ещё немного, чтобы опоздавшие увидели итоги.
    room.timer = this.setTimer(() => this.rooms.delete(room.code), 10 * 60 * 1000);
  }

  requireHost(code, userId) {
    const room = this.get(code);
    if (!room) throw httpError(404, 'Комната не найдена');
    if (room.hostId !== userId) throw httpError(403, 'Управлять квизом может только ведущий');
    return room;
  }

  onlineCount(room) {
    let n = 0;
    for (const p of room.players.values()) if (p.online > 0) n++;
    return n;
  }

  // Участники не получают правильные ответы, пока вопрос открыт.
  snapshot(room, userId) {
    const isHost = userId === room.hostId;
    const question = room.questions[room.index];
    const showCorrect = room.phase === 'reveal' && (room.quiz.showAnswers || isHost);
    const bucket = question ? room.answers.get(question.id) : null;
    const leaderboard = rank([...room.players.values()]).map((p) => ({
      userId: p.userId,
      nickname: p.nickname,
      score: p.score,
      place: p.place,
      online: p.online > 0,
    }));

    const state = {
      code: room.code,
      sessionId: room.sessionId,
      quizTitle: room.quiz.title,
      phase: room.phase,
      total: room.questions.length,
      index: room.index,
      isHost,
      serverNow: this.now(),
      players: leaderboard,
    };

    if (question && room.phase !== 'finished') {
      state.question = {
        id: question.id,
        category: question.category,
        kind: question.kind,
        text: question.text,
        imageUrl: question.imageUrl,
        multiple: question.multiple,
        options: question.options,
        startedAt: room.startedAt,
        deadline: room.deadline,
        answered: bucket ? bucket.size : 0,
        correct: showCorrect ? question.correct : undefined,
      };
      if (room.phase === 'reveal' || isHost) {
        const counts = Object.fromEntries(question.options.map((o) => [o.id, 0]));
        for (const a of bucket?.values() ?? []) for (const id of a.chosen) counts[id] = (counts[id] || 0) + 1;
        state.question.counts = counts;
      }
      const mine = bucket?.get(userId);
      if (mine) {
        state.myAnswer = {
          chosen: mine.chosen,
          correct: room.phase === 'reveal' ? mine.correct : undefined,
          points: room.phase === 'reveal' ? mine.points : undefined,
        };
      }
    }
    const me = room.players.get(userId);
    if (me) state.me = { userId, nickname: me.nickname, score: me.score, place: leaderboard.find((p) => p.userId === userId)?.place };
    return state;
  }

  broadcast(room) {
    if (!this.io) return;
    this.emitHost(room);
    for (const p of room.players.values()) {
      this.io.to(`user:${room.code}:${p.userId}`).emit('room:state', this.snapshot(room, p.userId));
    }
  }

  emitHost(room) {
    this.io?.to(`user:${room.code}:${room.hostId}`).emit('room:state', this.snapshot(room, room.hostId));
  }
}

export function httpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

// Таймеры комнат не должны держать процесс живым при остановке сервера.
function unrefTimeout(fn, ms) {
  const t = setTimeout(fn, ms);
  t.unref?.();
  return t;
}

function cleanNickname(name) {
  return String(name || '').replace(/\s+/g, ' ').trim().slice(0, 24);
}

function shuffle(list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
