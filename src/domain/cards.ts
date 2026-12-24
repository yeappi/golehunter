// タスクカード: 期待度、当たりのAP、未達成の時に敵へたまるpt
import { CONFIG, TASKS } from '../config.js';
import { between, pickWeighted, seeded, type Rng } from './rng.js';

export type TaskId = (typeof TASKS)[number]['id'];
export type CardKind = (typeof CONFIG.cards)[number];

/** その人・その日・そのタスクのカード。pt は画面に出さない */
export function cardOf(userId: string, day: string, task: TaskId): { kind: CardKind; pt: number } {
  const r = seeded(`card:${userId}:${day}:${task}`), kind = pickWeighted(r, CONFIG.cards, c => c.appear);
  return { kind, pt: between(r, kind.pt[0], kind.pt[1]) };
}
/** 達成した時の抽選。外れは0 */
export function rollAp(kind: CardKind, rng: Rng): number {
  if (rng() >= kind.rate) return 0;
  const b = CONFIG.bonus, r = rng();
  if (r < b.jackpot) return b.jackpotAp;
  const [min, max] = r < b.jackpot + b.upper ? kind.up : kind.ap;
  return between(rng, min, max);
}
/** グループのその日の敵ptのうち、未達成の割合。誰もいなければ0 */
export function missedShare(userIds: string[], day: string, done: (userId: string, task: TaskId) => boolean): number {
  let total = 0, missed = 0;
  for (const u of userIds) for (const t of TASKS) {
    const { pt } = cardOf(u, day, t.id);
    total += pt;
    if (!done(u, t.id)) missed += pt;
  }
  return total ? missed / total : 0;
}
/** 開封中に色が上がる回数。結果が決まった後の見せ方で、結果は変えない */
export function risesOf(rank: number, gained: number, rng: Rng): number {
  const chance = gained ? CONFIG.reveal.upOnHit : CONFIG.reveal.upOnMiss;
  let n = 0;
  while (rank + n < CONFIG.cards.length - 1 && rng() < chance) n++;
  return n;
}
