import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isCorrect, makeRoomCode, rank, scoreAnswer } from '../src/scoring.js';

test('isCorrect требует точного совпадения набора', () => {
  assert.equal(isCorrect(['a'], ['a']), true);
  assert.equal(isCorrect(['b', 'a'], ['a', 'b']), true);
  assert.equal(isCorrect(['a'], ['a', 'b']), false);
  assert.equal(isCorrect(['a', 'a'], ['a', 'b']), false);
  assert.equal(isCorrect([], ['a']), false);
});

test('scoreAnswer: бонус за скорость от 100% до 50%', () => {
  const base = { correct: true, limitMs: 20000, basePoints: 1000, speedBonus: true };
  assert.equal(scoreAnswer({ ...base, elapsedMs: 0 }), 1000);
  assert.equal(scoreAnswer({ ...base, elapsedMs: 10000 }), 750);
  assert.equal(scoreAnswer({ ...base, elapsedMs: 20000 }), 500);
  assert.equal(scoreAnswer({ ...base, elapsedMs: 99999 }), 500);
  assert.equal(scoreAnswer({ ...base, correct: false, elapsedMs: 0 }), 0);
  assert.equal(scoreAnswer({ ...base, speedBonus: false, elapsedMs: 15000 }), 1000);
});

test('rank делит места при равенстве очков', () => {
  const out = rank([
    { nickname: 'Б', score: 500 },
    { nickname: 'А', score: 900 },
    { nickname: 'В', score: 500 },
    { nickname: 'Г', score: 100 },
  ]);
  assert.deepEqual(out.map((p) => [p.nickname, p.place]), [['А', 1], ['Б', 2], ['В', 2], ['Г', 4]]);
});

test('makeRoomCode: 6 символов без похожих букв', () => {
  for (let i = 0; i < 200; i++) assert.match(makeRoomCode(), /^[A-HJ-NP-Z2-9]{6}$/);
});
