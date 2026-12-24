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
/** 期待と比べた結果。under がガセ（期待より少ない） */
export type Grade = 'miss' | 'under' | 'as' | 'over';
const GRADE_ORDER = ['over', 'as', 'under', 'miss'] as const;   // odds の並び
/** 達成した時の抽選。ハズレは0 */
export function rollAp(kind: CardKind, rng: Rng): number {
  const grade = pickWeighted(rng, GRADE_ORDER, g => kind.odds[GRADE_ORDER.indexOf(g)]!);
  if (grade === 'miss') return 0;
  const b = CONFIG.bonus;
  if (grade === 'over' && (kind.over[0] >= b.jackpotAp || rng() < b.jackpot)) return b.jackpotAp;
  const [min, max] = kind[grade];
  return between(rng, min, grade === 'over' ? Math.min(max, b.jackpotAp - 1) : max);
}
export const gradeOf = (kind: CardKind, ap: number): Grade => !ap ? 'miss' : ap < kind.as[0] ? 'under' : ap <= kind.as[1] ? 'as' : 'over';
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
/** 開封中に色が上がる回数。結果が決まった後の見せ方で、結果は変えない。ガセも色は上がる */
export function risesOf(rank: number, grade: Grade, rng: Rng): number {
  const c = CONFIG.reveal, chance = grade === 'miss' ? c.upOnMiss : grade === 'under' ? c.upOnUnder : c.upOnHit;
  let n = 0;
  while (rank + n < CONFIG.cards.length - 1 && rng() < chance) n++;
  return n;
}
