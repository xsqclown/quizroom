// Ответ засчитывается, только если выбран ровно правильный набор вариантов.
export function isCorrect(chosen, correct) {
  if (!Array.isArray(chosen) || chosen.length !== correct.length) return false;
  const set = new Set(correct);
  return chosen.every((id) => set.has(id)) && new Set(chosen).size === chosen.length;
}

// С бонусом за скорость: половина очков за правильность, вторая половина
// убывает линейно от мгновенного ответа до последней секунды.
export function scoreAnswer({ correct, elapsedMs, limitMs, basePoints, speedBonus }) {
  if (!correct) return 0;
  if (!speedBonus) return basePoints;
  const share = Math.min(Math.max(elapsedMs / limitMs, 0), 1);
  return Math.round(basePoints * (1 - share / 2));
}

// Места с учётом равенства очков: 1, 2, 2, 4.
export function rank(players) {
  const sorted = [...players].sort((a, b) => b.score - a.score || a.nickname.localeCompare(b.nickname, 'ru'));
  let place = 0;
  let prevScore = null;
  return sorted.map((p, i) => {
    if (p.score !== prevScore) {
      place = i + 1;
      prevScore = p.score;
    }
    return { ...p, place };
  });
}

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function makeRoomCode(random = Math.random) {
  let code = '';
  for (let i = 0; i < 6; i++) code += CODE_ALPHABET[Math.floor(random() * CODE_ALPHABET.length)];
  return code;
}
