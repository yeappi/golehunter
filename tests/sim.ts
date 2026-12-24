// 調整用シミュレーション（本番の抽選とは別）
import { ENEMIES } from '../src/config';
import { attack, newQuest, settle } from '../src/domain/quest';
import { addDays } from '../src/domain/day';

let seed = 12345;
const rng = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);

for (const perDay of [2, 4, 5]) {
  const row = ENEMIES.map(e => {
    let wins = 0; const N = 20000;
    for (let i = 0; i < N; i++) {
      let q = newQuest('2026-01-01', rng, e);
      for (let d = 0; q.status === 'active'; d++) {
        const day = addDays('2026-01-01', d);
        q = settle(q, day, rng).quest;
        for (let a = 0; a < perDay && q.status === 'active'; a++) q = attack(q, day, rng).quest;
      }
      if (q.status === 'won') wins++;
    }
    return `${e.id} ${(100 * wins / N).toFixed(0)}%`;
  });
  console.log(`1日${perDay}回:`, row.join(' / '));
}
