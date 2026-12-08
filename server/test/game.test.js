import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { io as connect } from 'socket.io-client';
import { createApp } from '../src/app.js';
import { openDb } from '../src/db.js';

let srv, base, tmp;

before(async () => {
  tmp = mkdtempSync(join(tmpdir(), 'quizroom-'));
  const db = openDb(':memory:');
  srv = createApp({ db, secret: 'test-secret', uploadsDir: join(tmp, 'uploads') });
  await new Promise((r) => srv.server.listen(0, r));
  base = `http://localhost:${srv.server.address().port}`;
});

after(() => {
  srv.io.close();
  srv.server.close();
  rmSync(tmp, { recursive: true, force: true });
});

async function api(path, { token, ...body } = {}, method = 'POST') {
  const res = await fetch(base + '/api' + path, {
    method,
    headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) },
    body: method === 'GET' ? undefined : JSON.stringify(body),
  });
  const data = await res.json();
  return { status: res.status, ...data };
}

const register = (email, role) => api('/auth/register', { email, name: 'Игрок ' + email.split('@')[0], password: 'secret1', role });

function client(token) {
  const s = connect(base, { auth: { token }, transports: ['websocket'] });
  s.states = [];
  s.on('room:state', (st) => s.states.push(st));
  s.call = (event, payload) => new Promise((r) => s.emit(event, payload, r));
  s.waitFor = (pred) =>
    new Promise((resolve, reject) => {
      const hit = s.states.find(pred);
      if (hit) return resolve(hit);
      const t = setTimeout(() => reject(new Error('timeout')), 3000);
      const on = (st) => pred(st) && (clearTimeout(t), s.off('room:state', on), resolve(st));
      s.on('room:state', on);
    });
  return s;
}

test('регистрация и вход', async () => {
  const r = await register('a@test.ru', 'participant');
  assert.equal(r.status, 200);
  assert.equal((await register('a@test.ru', 'participant')).status, 409);
  assert.equal((await api('/auth/login', { email: 'a@test.ru', password: 'bad' })).status, 401);
  assert.equal((await api('/auth/login', { email: 'A@test.ru', password: 'secret1' })).status, 200);
});

test('участник не может создавать квизы', async () => {
  const p = await register('p0@test.ru', 'participant');
  const res = await api('/quizzes', { token: p.token, title: 'x', questions: [] });
  assert.equal(res.status, 403);
});

test('полный квиз: комната, ответы, таймер, лидерборд, история', async () => {
  const host = await register('host@test.ru', 'organizer');
  const p1 = await register('p1@test.ru', 'participant');
  const p2 = await register('p2@test.ru', 'participant');

  const quiz = await api('/quizzes', {
    token: host.token,
    title: 'Тест',
    timePerQuestion: 5,
    questions: [
      { text: '2+2', options: [{ id: 'a', text: '4' }, { id: 'b', text: '5' }], correct: ['a'] },
      { text: 'Чётные', multiple: true, options: [{ id: 'a', text: '2' }, { id: 'b', text: '3' }, { id: 'c', text: '4' }], correct: ['a', 'c'] },
    ],
  });
  assert.equal(quiz.status, 200);

  const { code } = await api('/sessions', { token: host.token, quizId: quiz.id });
  assert.match(code, /^[A-Z0-9]{6}$/);

  const h = client(host.token);
  const a = client(p1.token);
  const b = client(p2.token);
  assert.ok((await h.call('host:watch', { code })).ok);
  assert.equal((await a.call('host:watch', { code })).ok, false);
  assert.ok((await a.call('player:join', { code, nickname: 'Аня' })).ok);
  assert.ok((await b.call('player:join', { code, nickname: 'Боря' })).ok);
  await h.waitFor((s) => s.players.length === 2);

  assert.equal((await a.call('host:start', { code })).ok, false);
  assert.ok((await h.call('host:start', { code })).ok);

  const q1 = await a.waitFor((s) => s.phase === 'question' && s.index === 0);
  assert.equal(q1.question.correct, undefined, 'участник не видит правильный ответ заранее');
  assert.ok((await a.call('player:answer', { code, questionId: q1.question.id, chosen: ['a'] })).ok);
  assert.equal((await a.call('player:answer', { code, questionId: q1.question.id, chosen: ['a'] })).ok, false);
  assert.ok((await b.call('player:answer', { code, questionId: q1.question.id, chosen: ['b'] })).ok);

  // Все ответили — вопрос закрылся сам.
  const r1 = await a.waitFor((s) => s.phase === 'reveal' && s.index === 0);
  assert.deepEqual(r1.question.correct, ['a']);
  assert.equal(r1.myAnswer.correct, true);
  assert.ok(r1.myAnswer.points >= 500);

  assert.ok((await h.call('host:next', { code })).ok);
  const q2 = await b.waitFor((s) => s.phase === 'question' && s.index === 1);
  assert.ok((await b.call('player:answer', { code, questionId: q2.question.id, chosen: ['c', 'a'] })).ok);
  // Первый участник молчит — ведущий закрывает вопрос сам.
  assert.ok((await h.call('host:next', { code })).ok);
  await b.waitFor((s) => s.phase === 'reveal' && s.index === 1);
  assert.equal((await a.call('player:answer', { code, questionId: q2.question.id, chosen: ['a'] })).ok, false);

  assert.ok((await h.call('host:next', { code })).ok);
  const fin = await h.waitFor((s) => s.phase === 'finished');
  assert.equal(fin.players.length, 2);
  assert.ok(fin.players.every((p) => p.score > 0));

  const histHost = await api('/history', { token: host.token }, 'GET');
  assert.equal(histHost.hosted.length, 1);
  assert.equal(histHost.hosted[0].players, 2);
  const histP = await api('/history', { token: p1.token }, 'GET');
  assert.equal(histP.played.length, 1);
  assert.equal(histP.played[0].correct, 1);

  const results = await api(`/sessions/${histHost.hosted[0].id}/results`, { token: p2.token }, 'GET');
  assert.equal(results.players.length, 2);
  assert.equal(results.questions.length, 2);

  for (const s of [h, a, b]) s.close();
});

test('вопрос закрывается по таймеру', async () => {
  const host = await register('host2@test.ru', 'organizer');
  const p = await register('p3@test.ru', 'participant');
  const quiz = await api('/quizzes', {
    token: host.token,
    title: 'Таймер',
    questions: [{ text: '?', timeLimit: 5, options: [{ id: 'a', text: 'да' }, { id: 'b', text: 'нет' }], correct: ['a'] }],
  });
  const { code } = await api('/sessions', { token: host.token, quizId: quiz.id });
  const room = srv.rooms.get(code);
  const h = client(host.token);
  const a = client(p.token);
  await h.call('host:watch', { code });
  await a.call('player:join', { code });
  await h.waitFor((s) => s.players.length === 1);
  await h.call('host:start', { code });
  await a.waitFor((s) => s.phase === 'question');
  // Ускоряем время: двигаем дедлайн в прошлое и вызываем закрытие.
  room.deadline = Date.now() - 1;
  assert.equal((await a.call('player:answer', { code, questionId: room.questions[0].id, chosen: ['a'] })).ok, false);
  srv.rooms.closeQuestion(room);
  const st = await a.waitFor((s) => s.phase === 'reveal');
  assert.equal(st.myAnswer, undefined);
  h.close();
  a.close();
});
