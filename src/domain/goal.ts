// 今日の食べる量: 標準の摂取量、警告の線、ごほうびの減り方。数値は config の goal だけにある
import { CONFIG } from '../config.js';

export interface Body { sex: 'm' | 'f'; cm: number; age: number; kg: number }
/** つまみの線（kcal）。low から high まで動く。mid が標準、stop より下は赤い警告、none 以下はチェックが要る */
export interface Lines { low: number; none: number; stop: number; mid: number; high: number }
/** 0ふつう 1少なすぎる 2危険 */
export type Risk = 0 | 1 | 2;

const G = CONFIG.goal;
const round = (n: number) => Math.round(n / G.step) * G.step;
/** 国立健康・栄養研究所の式。何もしなくても体が使う分 */
export const restingOf = (b: Body) => (0.1238 + 0.0481 * b.kg + 0.0234 * b.cm - 0.0138 * b.age - 0.5473 * (b.sex === 'm' ? 1 : 2)) * 1000 / 4.186;
/** 18歳未満と、やせている人は、標準より下へ動かせない */
export const mustEat = (b: Body) => b.age < G.adult || b.kg / (b.cm / 100) ** 2 < G.thin;
export function linesOf(b: Body): Lines {
  const stop = G.stop[b.sex], mid = Math.max(stop + G.step * 4, round(restingOf(b) * G.active));
  return { low: mustEat(b) ? mid : G.low, none: G.none, stop, mid, high: round(mid * G.high) };
}
export const riskOf = (kcal: number, l: Lines): Risk => kcal <= l.none ? 2 : kcal < l.stop ? 1 : 0;
/** ごほうびの割合。config の cut が入っている時だけ、stop から none に向かって指数関数で減り、none 以下は0 */
export function payOf(kcal: number, l: Lines): number {
  if (!G.cut) return 1;
  const x = Math.min(1, Math.max(0, (kcal - l.none) / (l.stop - l.none)));
  return Math.expm1(G.fade * x) / Math.expm1(G.fade);
}
/** つまみの位置（0〜100）と量。真ん中が標準 */
export const kcalAt = (pos: number, l: Lines) => round(pos <= 50 ? G.low + (l.mid - G.low) * pos / 50 : l.mid + (l.high - l.mid) * (pos - 50) / 50);
export const posOf = (kcal: number, l: Lines) => kcal <= l.mid ? 50 * (kcal - G.low) / (l.mid - G.low) : 50 + 50 * (kcal - l.mid) / (l.high - l.mid);
export function planName(kcal: number, l: Lines): string {
  const r = kcal / l.mid;
  return r < 0.6 ? 'かなり少なめ' : r < 0.94 ? 'ひかえめ' : r <= 1.06 ? 'ふつう' : r <= 1.35 ? '食べる日' : 'ごちそうの日';
}
export function bodyProblem(b: Body): string | null {
  const L = CONFIG.limits, ok = (n: number, min: number, max: number) => Number.isFinite(n) && n >= min && n <= max;
  return b.sex !== 'm' && b.sex !== 'f' ? '性別を選んでね' : !ok(b.cm, 100, 230) ? '身長を確かめてね' : !ok(b.kg, L.kgMin, L.kgMax) ? '体重を確かめてね' : !Number.isInteger(b.age) || !ok(b.age, 6, 110) ? '年齢を確かめてね' : null;
}
