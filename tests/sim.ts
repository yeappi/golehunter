// 調整用シミュレーション（本番の抽選とは別）。全員が同じ回数／1人だけ休む場合の勝率を見る
import { ENEMIES } from '../src/config';
import { addDays } from '../src/domain/day';
import { attack, newQuest, settle } from '../src/domain/quest';

let seed = 12345;
const rng = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
const N = 6000;
for (const team of [[4], [4, 4], [4, 4, 4], [4, 4, 4, 4], [4, 4, 4, 0], [5, 5, 5, 0], [5, 5, 5, 5], [2, 2, 2, 2]]) {
  const perDay = team.reduce((a, b) => a + b, 0);
  const rates = ENEMIES.map(e => {
    let wins = 0;
    for (let i = 0; i < N; i++) {
      let q = newQuest({ id: 'q', groupId: 'g' }, team.length, '2026-01-01', rng, e);
      for (let d = 0; q.status === 'active'; d++) {
        const day = addDays('2026-01-01', d);
        q = settle(q, day, rng).quest;
        for (let a = 0; a < perDay && q.status === 'active'; a++) q = attack(q, day, rng).quest;
      }
      if (q.status === 'won') wins++;
    }
    return (100 * wins) / N;
  });
  const avg = rates.reduce((s, r, i) => s + r * ENEMIES[i]!.appear, 0) / 100;
  console.log(`${JSON.stringify(team).padEnd(12)}`, ENEMIES.map((e, i) => `${e.id} ${rates[i]!.toFixed(0)}%`).join(' / '), ` 平均 ${avg.toFixed(0)}%`);
}
