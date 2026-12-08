import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

const SCHEMA = `
PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;

CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY,
  email         TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name          TEXT NOT NULL,
  role          TEXT NOT NULL CHECK (role IN ('organizer', 'participant')),
  password_hash TEXT NOT NULL,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS quizzes (
  id                INTEGER PRIMARY KEY,
  owner_id          INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title             TEXT NOT NULL,
  description       TEXT NOT NULL DEFAULT '',
  time_per_question INTEGER NOT NULL DEFAULT 20,
  base_points       INTEGER NOT NULL DEFAULT 1000,
  speed_bonus       INTEGER NOT NULL DEFAULT 1,
  show_answers      INTEGER NOT NULL DEFAULT 1,
  shuffle_questions INTEGER NOT NULL DEFAULT 0,
  created_at        TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at        TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS questions (
  id         INTEGER PRIMARY KEY,
  quiz_id    INTEGER NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
  position   INTEGER NOT NULL,
  category   TEXT NOT NULL DEFAULT 'Общие знания',
  kind       TEXT NOT NULL CHECK (kind IN ('text', 'image')),
  text       TEXT NOT NULL,
  image_url  TEXT,
  multiple   INTEGER NOT NULL DEFAULT 0,
  time_limit INTEGER,
  options    TEXT NOT NULL,
  correct    TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  id          INTEGER PRIMARY KEY,
  quiz_id     INTEGER NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
  host_id     INTEGER NOT NULL REFERENCES users(id),
  code        TEXT NOT NULL,
  status      TEXT NOT NULL DEFAULT 'lobby' CHECK (status IN ('lobby', 'live', 'finished')),
  quiz_title  TEXT NOT NULL,
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  finished_at TEXT
);
CREATE INDEX IF NOT EXISTS sessions_code ON sessions(code, status);

CREATE TABLE IF NOT EXISTS players (
  id         INTEGER PRIMARY KEY,
  session_id INTEGER NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  user_id    INTEGER NOT NULL REFERENCES users(id),
  nickname   TEXT NOT NULL,
  score      INTEGER NOT NULL DEFAULT 0,
  place      INTEGER,
  joined_at  TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (session_id, user_id)
);

CREATE TABLE IF NOT EXISTS answers (
  id          INTEGER PRIMARY KEY,
  session_id  INTEGER NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  question_id INTEGER NOT NULL,
  player_id   INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  chosen      TEXT NOT NULL,
  is_correct  INTEGER NOT NULL,
  points      INTEGER NOT NULL,
  elapsed_ms  INTEGER NOT NULL,
  UNIQUE (session_id, question_id, player_id)
);
`;

export function openDb(file) {
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(SCHEMA);
  return db;
}

export function tx(db, fn) {
  db.exec('BEGIN');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function rowToQuestion(row) {
  return {
    id: row.id,
    position: row.position,
    category: row.category,
    kind: row.kind,
    text: row.text,
    imageUrl: row.image_url,
    multiple: Boolean(row.multiple),
    timeLimit: row.time_limit,
    options: JSON.parse(row.options),
    correct: JSON.parse(row.correct),
  };
}

export function rowToQuiz(row) {
  return {
    id: row.id,
    ownerId: row.owner_id,
    title: row.title,
    description: row.description,
    timePerQuestion: row.time_per_question,
    basePoints: row.base_points,
    speedBonus: Boolean(row.speed_bonus),
    showAnswers: Boolean(row.show_answers),
    shuffleQuestions: Boolean(row.shuffle_questions),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
