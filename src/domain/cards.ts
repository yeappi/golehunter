// タスクカード: 期待度と当たりのAP
import { CONFIG } from '../config.js';
import { between, pickWeighted, seeded, type Rng } from './rng.js';

/** 期待度が日替わりのタスク */
export type TaskId = 'activity' | 'weight';
export type CardKind = (typeof CONFIG.cards)[number] | typeof CONFIG.lowCard;
export const kindOf = (expect: number): CardKind => CONFIG.cards.find(c => c.expect === expect) ?? CONFIG.lowCard;

/** その人・その日・そのタスクのカード */
export function cardOf(userId: string, day: string, task: TaskId): { kind: CardKind } {
  const r = seeded(`card:${userId}:${day}:${task}`), kind = pickWeighted(r, CONFIG.cards, c => c.appear);
  return { kind };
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
/** 開封中に色が上がる回数。結果が決まった後の見せ方で、結果は変えない。ガセも色は上がる */
export function risesOf(rank: number, grade: Grade, rng: Rng): number {
  const c = CONFIG.reveal, chance = grade === 'miss' ? c.upOnMiss : grade === 'under' ? c.upOnUnder : c.upOnHit;
  let n = 0;
  while (rank + n < CONFIG.cards.length - 1 && rng() < chance) n++;
  return n;
}
