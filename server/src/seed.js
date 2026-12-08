import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { hashPassword } from './auth.js';
import { tx } from './db.js';

// Демо-данные для проверки: организатор, два участника и готовый квиз.
export const DEMO_PASSWORD = 'quizroom-demo';
const USERS = [
  { email: 'host@quizroom.demo', name: 'Анна Ведущая', role: 'organizer' },
  { email: 'player1@quizroom.demo', name: 'Игорь', role: 'participant' },
  { email: 'player2@quizroom.demo', name: 'Марина', role: 'participant' },
];

const QUESTIONS = [
  {
    category: 'IT', text: 'Какой протокол держит постоянное двустороннее соединение между браузером и сервером?',
    options: ['HTTP/1.1', 'WebSocket', 'FTP', 'SMTP'], correct: [1],
  },
  {
    category: 'География', text: 'Какие из этих городов стоят на Волге?', multiple: true,
    options: ['Казань', 'Пермь', 'Самара', 'Екатеринбург'], correct: [0, 2],
  },
  {
    category: 'Наука', text: 'Сколько планет в Солнечной системе?', image: 'planets.png',
    options: ['7', '8', '9', '10'], correct: [1],
  },
  {
    category: 'История', text: 'В каком году был запущен первый искусственный спутник Земли?',
    options: ['1957', '1961', '1949', '1969'], correct: [0], timeLimit: 15,
  },
  {
    category: 'Кино и музыка', text: 'Кто написал музыку к балету «Щелкунчик»?',
    options: ['Римский-Корсаков', 'Чайковский', 'Прокофьев', 'Стравинский'], correct: [1],
  },
];

const SEED_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'seed');

export function seedDemo(db, uploadsDir) {
  if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(USERS[0].email)) return;
  tx(db, () => {
    const ids = USERS.map(
      (u) =>
        Number(
          db.prepare('INSERT INTO users (email, name, role, password_hash) VALUES (?, ?, ?, ?)')
            .run(u.email, u.name, u.role, hashPassword(DEMO_PASSWORD)).lastInsertRowid,
        ),
    );
    const quizId = Number(
      db.prepare(
        `INSERT INTO quizzes (owner_id, title, description, time_per_question, base_points, speed_bonus, show_answers)
         VALUES (?, ?, ?, 20, 1000, 1, 1)`,
      ).run(ids[0], 'Разминка перед митапом', 'Пять вопросов обо всём понемногу, чтобы зал проснулся').lastInsertRowid,
    );
    const insert = db.prepare(
      `INSERT INTO questions (quiz_id, position, category, kind, text, image_url, multiple, time_limit, options, correct)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    QUESTIONS.forEach((q, i) => {
      const options = q.options.map((text, k) => ({ id: `o${k + 1}`, text }));
      let imageUrl = null;
      if (q.image && uploadsDir && existsSync(join(SEED_DIR, q.image))) {
        mkdirSync(uploadsDir, { recursive: true });
        copyFileSync(join(SEED_DIR, q.image), join(uploadsDir, `seed-${q.image}`));
        imageUrl = `/uploads/seed-${q.image}`;
      }
      insert.run(quizId, i, q.category, imageUrl ? 'image' : 'text', q.text, imageUrl, q.multiple ? 1 : 0, q.timeLimit ?? null,
        JSON.stringify(options), JSON.stringify(q.correct.map((k) => `o${k + 1}`)));
    });
  });
}
