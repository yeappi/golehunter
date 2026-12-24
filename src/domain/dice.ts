import { CONFIG } from '../config.js';
import { between, pickWeighted, type Rng } from './rng.js';

export type Hand = keyof typeof CONFIG.dice.spread;
export type Kind = 'miss' | 'graze' | 'poke' | 'slash' | 'multi' | 'heavy' | 'thrust' | 'crit' | 'cleave' | 'all' | 'slay';
export type Extra = keyof typeof CONFIG.dice.extras;
export const KIND_NAME: Record<Kind, string> = { miss: 'ミス', graze: 'かすり', poke: '小突き', slash: '斬り', multi: '連撃', heavy: '強斬り', thrust: '突き', crit: '会心', cleave: '大斬り', all: '総攻撃', slay: '一撃必殺' };
const HAND_NAME: Record<Hand, string> = { pin: 'ピンゾロ', zoro: 'ゾロ目', shigoro: 'シゴロ', hifumi: 'ヒフミ', high: '', low: '', none: '目なし' };
const KINDS: readonly (readonly Kind[])[] = [['miss'], ['graze', 'poke'], ['slash', 'multi'], ['heavy', 'thrust'], ['crit'], ['cleave', 'all']];

/** 割合の表から、当たった番号を返す */
export const roll = (rng: Rng, weights: readonly number[]) => pickWeighted(rng, weights.map((_, i) => i), i => weights[i]!);
export const die = (rng: Rng) => between(rng, 1, 6);
export function handOf(dice: readonly number[]): { hand: Hand; eye: number } {
  const [a, b, c] = [...dice].sort() as [number, number, number], s = `${a}${b}${c}`;
  if (s === '111') return { hand: 'pin', eye: 1 };
  if (a === c) return { hand: 'zoro', eye: a };
  if (s === '456') return { hand: 'shigoro', eye: 0 };
  if (s === '123') return { hand: 'hifumi', eye: 0 };
  const eye = a === b ? c : b === c ? a : 0;
  return { hand: !eye ? 'none' : eye > 3 ? 'high' : 'low', eye };
}
export const isRare = (hand: Hand) => hand === 'pin' || hand === 'zoro' || hand === 'shigoro';
export const handName = (hand: Hand, eye: number) => HAND_NAME[hand] || `目 ${eye}`;
/** 2個目まで見て、あと1個でそろう役 */
export function reachOf(dice: readonly number[]): 'pin' | 'zoro' | 'shigoro' | 'hifumi' | null {
  const [a, b] = dice as [number, number];
  return a === b ? a === 1 ? 'pin' : 'zoro' : a > 3 && b > 3 ? 'shigoro' : a < 4 && b < 4 ? 'hifumi' : null;
}

export interface Throw { dice: number[]; level: number; kind: Kind; hits: number[] }
/** 3つ振って、強さと攻撃の種類まで決める。floor は最低の強さ、cap は最高の強さ */
export function throwDice(rng: Rng, o: { floor?: number; cap?: number; awake: number; maxHp: number }): Throw {
  const D = CONFIG.dice, dice = [die(rng), die(rng), die(rng)], { hand } = handOf(dice), floor = o.floor ?? 0, cap = o.cap ?? 5;
  const odds = D.spread[hand].map((x, i) => i < floor || i > cap ? 0 : x), level = odds.some(Boolean) ? roll(rng, odds) : hand === 'pin' ? cap : floor;
  const kind = level === 5 && hand === 'pin' && rng() < D.slayRate ? 'slay' : pickWeighted(rng, KINDS[level]!, () => 1);
  return { dice, level, kind, hits: hitsOf(rng, kind, o.awake, o.maxHp) };
}
function hitsOf(rng: Rng, kind: Kind, awake: number, maxHp: number): number[] {
  const D = CONFIG.dice;
  if (kind === 'miss') return [];
  if (kind === 'slay') return [Math.round(maxHp * D.slay)];
  const [min, max] = D.power[kind] as [number, number], n = kind === 'multi' ? 2 + roll(rng, D.multi) : kind === 'all' ? Math.max(1, awake) : 1;
  return Array.from({ length: n }, () => between(rng, min, max));
}
/** 付く特殊攻撃。can は今できる物。倍プッシュは中〜会心にだけ付き、ピンゾロには付かない */
export function extraOf(rng: Rng, t: Throw, can: readonly Extra[]): Extra | null {
  const D = CONFIG.dice, { hand } = handOf(t.dice);
  if (!t.level || rng() * 100 >= D.extra[hand]) return null;
  const list = can.filter(e => e !== 'double' || t.level >= 2 && t.level < 5 && hand !== 'pin');
  return list.length ? pickWeighted(rng, list, e => D.extras[e]) : null;
}
/** 倍プッシュの次の1個。出目は先に決めておき、画面には色だけを渡す */
export function nextBet(rng: Rng): { die: number; hint: number } { const d = die(rng); return { die: d, hint: roll(rng, d > 3 ? CONFIG.dice.bet.win : CONFIG.dice.bet.lose) }; }

// ---- 見せ方。結果が決まって保存された後に選ぶので、ここで何が出ても結果は変わらない ----
/** 予告は3種類に分ける（スロットの作法に合わせた）
 *  確定: 操作や動きそのものがおかしくなる物。1回でもガセると信用がなくなるので、絶対に外さない
 *  激アツ: 赤と全員ダッシュ。9割以上は当たる
 *  煽り: 白・緑、敵がビクッ、1〜2段の消灯。いくらでもガセる */
export type Scene = 'nostop' | 'stutter' | 'revive' | 'reverse' | 'freeze' | 'twitch' | 'line' | 'dark' | 'pack';
/** 確定の予告。min はそれが約束する強さ */
export const SURE = { nostop: { min: 3, rate: 13 }, stutter: { min: 3, rate: 8 }, revive: { min: 3, rate: 10 }, reverse: { min: 4, rate: 16 }, freeze: { min: 5, rate: 35 } } as const;
// 以下の%は、左から 弱い・中・強か特殊・会心以上
const MAYBE = { twitch: [9, 11, 9, 5], line: [11, 13, 13, 9], dark: [6, 9, 14, 13], pack: [.12, .4, 8, 13] } as const;
const TONE = [[88, 11.75, .25, 0], [68, 31, 1, 0], [20, 34, 46, 0], [6, 14, 52, 28]] as const;
const PUSH = [.012, .04, .4, .5] as const;
/** aura: 0なし 1緑 2赤 3金（金は会心以上が確定）。1個止まるごとの色。slide: 3個目がいったん止まって見える目 */
export interface Show { aura: [number, number, number]; scene: Scene | null; tone: number; offs: number; push: boolean; slide: number | null }
export function showOf(t: { dice: number[]; level: number; extra?: Extra | null }, rng: Rng): Show {
  const { hand } = handOf(t.dice), q = t.level >= 4 ? 3 : t.level === 3 || t.extra ? 2 : t.level === 2 ? 1 : 0, good = q >= 2;
  const table: [Scene | null, number][] = [
    ...(Object.keys(SURE) as (keyof typeof SURE)[]).map((n): [Scene, number] => [n, t.level >= SURE[n].min ? SURE[n].rate : 0]),
    ...(Object.keys(MAYBE) as (keyof typeof MAYBE)[]).map((n): [Scene, number] => [n, MAYBE[n][q]!])];
  table.push([null, Math.max(0, 100 - table.reduce((a, x) => a + x[1], 0))]);
  const scene = pickWeighted(rng, table, x => x[1])[0], tone = roll(rng, TONE[q]!), top = roll(rng, TONE[q]!);
  const offs = good ? 1 + roll(rng, [15, 35, 50]) : 1 + roll(rng, [72, 28]);      // 3段の消灯は確定
  // 色を飛ばして上がったら確定。弱い時は必ず1段ずつ
  const down = (n: number, w: readonly [number, number, number]) => [n, Math.max(0, n - 1), 0][roll(rng, [n > 1 && !good ? 0 : w[0], w[1], good ? w[2] : 0])]!;
  const second = down(top, [50, 35, 15]), first = down(second, [35, 40, 25]);
  let slide: number | null = null;
  if (scene !== 'nostop' && isRare(hand) && rng() < .35) { slide = pickWeighted(rng, [1, 2, 3, 4, 5, 6].filter(n => n !== t.dice[2] && !isRare(handOf([t.dice[0]!, t.dice[1]!, n]).hand)), () => 1); }
  return { aura: [first, second, top], scene, tone, offs, push: scene !== 'revive' && rng() < PUSH[q]!, slide };
}
