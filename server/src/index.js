import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';
import { openDb } from './db.js';
import { seedDemo } from './seed.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = process.env.DATA_DIR || join(root, 'data');
mkdirSync(dataDir, { recursive: true });

// Секрет для подписи токенов: из окружения или сгенерированный при первом запуске.
const secretFile = join(dataDir, 'secret');
const secret =
  process.env.AUTH_SECRET ||
  (existsSync(secretFile) ? readFileSync(secretFile, 'utf8') : (writeFileSync(secretFile, randomBytes(32).toString('hex')), readFileSync(secretFile, 'utf8')));

const uploadsDir = process.env.UPLOADS_DIR || join(root, 'uploads');
const db = openDb(join(dataDir, 'quizroom.db'));
if (process.env.SEED_DEMO !== '0') seedDemo(db, uploadsDir);

const { server } = createApp({
  db,
  secret,
  uploadsDir,
  staticDir: join(root, '..', 'client', 'dist'),
});

const port = Number(process.env.PORT) || 3000;
server.listen(port, () => console.log(`Quizroom: http://localhost:${port}`));
