// 調整用シミュレーション（本番の抽選とは別）。全員が同じ枚数カードをやる／1人だけ休む場合の勝率を見る
import { CONFIG, ENEMIES, TASKS } from '../src/config';
import { missedShare, rollAp, cardOf, type TaskId } from '../src/domain/cards';
import { addDays } from '../src/domain/day';
import { attack, newQuest, settle } from '../src/domain/quest';

let seed = 12345;
const rng = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
const N = 600, scale = Number(process.argv[2] ?? 1), past = new Set<string>();
for (const team of [[4], [4, 4], [4, 4, 4, 4], [4, 4, 4, 0], [3, 3, 3, 3], [5, 5, 5, 5], [6, 6, 6, 6], [2, 2, 2, 2]]) {
  const rates = ENEMIES.map(e => {
    let wins = 0;
    for (let i = 0; i < N; i++) {
      let q = newQuest({ id: 'q', groupId: 'g' }, team.length, '2026-01-01', rng, { ...e, hp: Math.round(e.hp * scale) });
      const users = team.map((_, u) => `${i}-${u}`);
      for (let d = 0; q.status === 'active'; d++) {
        const day = addDays('2026-01-01', d), done = new Set<string>();
        let ap = 0;
        q = settle(q, day, rng, prev => missedShare(users, prev, (u, t) => done.has(`${prev}:${u}:${t}`) || past.has(`${prev}:${u}:${t}`))).quest;
        if (q.status !== 'active') break;
        team.forEach((cards, u) => {
          for (const t of [...TASKS].map(t => [rng(), t.id] as [number, TaskId]).sort((a, b) => a[0] - b[0]).slice(0, cards)) {
            past.add(`${day}:${users[u]}:${t[1]}`);
            ap += rollAp(cardOf(users[u]!, day, t[1]).kind, rng);
          }
          if (cards) ap += CONFIG.likeAp;
        });
        for (let a = 0; a < ap && q.status === 'active'; a++) q = attack(q, day, rng).quest;
      }
      if (q.status === 'won') wins++;
      past.clear();
    }
    return (100 * wins) / N;
  });
  const avg = rates.reduce((s, r, i) => s + r * ENEMIES[i]!.appear, 0) / 100;
  console.log(`${JSON.stringify(team).padEnd(12)}`, ENEMIES.map((e, i) => `${e.id} ${rates[i]!.toFixed(0)}%`).join(' / '), ` 平均 ${avg.toFixed(0)}%`);
}
