// いま記録したらもらえる報酬。食事と運動は時間を空けるほど得で、体重・生活の動き・目標は1日1回
import { CONFIG } from '../config.js';
import { cardOf, kindOf, type CardKind } from '../domain/cards.js';
import { addDays, dayKey, dayStart } from '../domain/day.js';
import { linesOf, type Body } from '../domain/goal.js';
import { grantKey, type ApSource } from '../domain/points.js';
import type { SlotId } from '../config.js';
import type { World } from './world.js';

/** 「できた」で今日のAPを受け取り終えたか。この後の記録は、敵を止める力にだけ入る */
export const settled = (w: World, userId: string, day: string) => (planOn(w, userId, day)?.add ?? 0) > 0;
/** nextAt は、高い方の報酬に戻る時刻。もう戻らない日は null */
export interface Offer { source: ApSource; kind: CardKind; high: boolean; nextAt: number | null }
const HIGH = { meal: ['meal', 'meal2', 'meal3'], exercise: ['exercise', 'exercise2', 'exercise3'] } as const, LOW = ['low1', 'low2', 'low3'] as const;
const has = (w: World, u: string, day: string, s: ApSource) => w.grants.includes(grantKey(u, day, s));

export function offerOf(w: World, userId: string, day: string, now: number, slot: SlotId): Offer | null {
  if (slot === 'goal') return has(w, userId, day, 'goal') ? null : { source: 'goal', kind: kindOf(CONFIG.goal.expect), high: true, nextAt: null };
  if (slot === 'weight' || slot === 'activity') return has(w, userId, day, slot) ? null : { source: slot, kind: cardOf(userId, day, slot).kind, high: true, nextAt: null };
  const S = CONFIG.spaced, high = HIGH[slot].slice(0, S.highMax).find(s => !has(w, userId, day, s)), at = nextHigh(w, userId, day, slot);
  if (high && !waiting(w, userId, day, now, slot)) return { source: high, kind: kindOf(S.high), high: true, nextAt: null };
  const low = LOW.slice(0, S.lowMax).find(s => !has(w, userId, day, s));
  return low ? { source: low, kind: CONFIG.lowCard, high: false, nextAt: at } : null;
}
/** まだ間が空いていない。日付が変わったら待たなくてよい */
function waiting(w: World, userId: string, day: string, now: number, slot: 'meal' | 'exercise') {
  const last = w.highAt[`${userId}:${slot}`];
  return last !== undefined && dayKey(last) === day && now < last + CONFIG.spaced.hours * 3600_000;
}
/** 食事と運動で、高い報酬に戻る時刻。今日のうちに戻らなければ null */
export function nextHigh(w: World, userId: string, day: string, slot: 'meal' | 'exercise'): number | null {
  const last = w.highAt[`${userId}:${slot}`];
  if (last === undefined || dayKey(last) !== day || HIGH[slot].slice(0, CONFIG.spaced.highMax).every(s => has(w, userId, day, s))) return null;
  const at = last + CONFIG.spaced.hours * 3600_000;
  return at < dayStart(addDays(day, 1)) ? at : null;
}
/** その日、敵を止めるためにやった量（1人分。need で打ち止め） */
export function workOf(w: World, userId: string, groupId: string, day: string): number {
  const W = CONFIG.work, from = dayStart(day), to = dayStart(addDays(day, 1)), n = (list: readonly ApSource[]) => list.filter(s => has(w, userId, day, s)).length;
  const social = w.likes.filter(l => l.userId === userId && l.groupId === groupId && l.day === day).length + w.messages.filter(m => m.userId === userId && m.groupId === groupId && m.at >= from && m.at < to).length;
  return Math.min(W.need, W.spaced * (n(HIGH.meal) + n(HIGH.exercise)) + W.once * n(['activity', 'weight', 'goal', 'done']) + Math.min(W.socialMax, social));
}

/** 計算に使う体。体重は、記録があればいちばん新しい物 */
export function bodyOf(w: World, userId: string): Body | null {
  const b = w.bodies[userId]; if (!b) return null;
  const last = w.records.filter(r => r.userId === userId && r.input.kind === 'weight' && r.at >= b.at).at(-1)?.input;
  return { sex: b.sex, cm: b.cm, age: b.age, kg: last?.kind === 'weight' ? last.kg : b.kg };
}
export const linesFor = (w: World, userId: string) => { const b = bodyOf(w, userId); return b && linesOf(b); };
export const planOn = (w: World, userId: string, day: string) => w.plans[userId]?.find(p => p.day === day) ?? null;
/** 「できた」を押せる時刻 */
export const doneFrom = (day: string) => dayStart(day) + (CONFIG.goal.doneHour - CONFIG.dayStartHour) * 3600_000;
