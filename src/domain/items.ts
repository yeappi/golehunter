// ガチャとアイテム: 何が出るか、成功するか
import { CONFIG, ENEMIES, GRADED, GRADES, ITEMS, type ItemKind } from '../config.js';
import { addDays, diffDays } from './day.js';
import { pickWeighted, type Rng } from './rng.js';

/** grade は GRADES の番号。等級のない物は null。until は使える最後の日 */
export interface Item { id: string; kind: ItemKind; grade: number | null; until: string }
export interface Wallet { coins: number; tickets: number; items: Item[]; seals: Record<string, number> }
export type Prize = { kind: ItemKind; grade: number | null } | { kind: 'seal'; enemyId: string };

export const emptyWallet = (): Wallet => ({ coins: 0, tickets: 0, items: [], seals: {} });
export const itemName = (i: { kind: ItemKind; grade: number | null }) => (i.grade === null ? '' : GRADES[i.grade]!) + ITEMS[i.kind].name;
export const lastDay = (today: string) => addDays(today, CONFIG.item.days - 1);
/** 1 なら今夜まで。0 以下は期限切れ */
export const itemDays = (i: Item, today: string) => diffDays(today, i.until) + 1;
export const isGraded = (k: string): k is (typeof GRADED)[number] => (GRADED as readonly string[]).includes(k);

export function rollPrize(rng: Rng): Prize {
  const g = CONFIG.gacha, table: [number, () => Prize][] = [
    ...g.grades.map((w, grade): [number, () => Prize] => [w, () => ({ kind: pickWeighted(rng, GRADED, () => 1), grade })]),
    [g.brk, () => ({ kind: 'brk', grade: null })], [g.swap, () => ({ kind: 'swap', grade: null })],
    [g.seal, () => ({ kind: 'seal', enemyId: pickWeighted(rng, ENEMIES, e => e.appear).id })]];
  return pickWeighted(rng, table, t => t[0])[1]();
}
export const succeeds = (grade: number | null, rng: Rng) => grade === null || rng() < CONFIG.item.rates[grade]!;
/** 合成で使う分。期限が近い順。足りなければ null */
export function mergeable(items: Item[], grade: number): Item[] | null {
  const list = items.filter(i => i.grade === grade).sort((a, b) => a.until.localeCompare(b.until)).slice(0, CONFIG.item.mergeFrom);
  return grade < GRADES.length - 1 && list.length === CONFIG.item.mergeFrom ? list : null;
}
