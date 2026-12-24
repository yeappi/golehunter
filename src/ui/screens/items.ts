// ガチャとアイテムの画面。どちらも下から出る
import type { AppView, GroupView } from '../../app/view.js';
import { CONFIG, ENEMIES, GRADED, GRADES, ITEMS, type ItemKind } from '../../config.js';
import { itemName, mergeable } from '../../domain/items.js';
import { coin, esc, icon } from '../html.js';
import { spriteSvg } from '../sprites.js';

const svg = (d: string) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ART: Record<ItemKind, string> = {
  stop: svg('<path d="M6 3h12M6 21h12M7 3c0 5 4 6 5 9-1 3-5 4-5 9M17 3c0 5-4 6-5 9 1 3 5 4 5 9M10 18h4"/>'),
  sleep: svg('<path d="M10 3h4M10.500 3v5L6 14v5a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2v-5l-4.500-6V3M6 15h12"/>'),
  whet: svg('<path d="M14 4h6v6L9 21l-6-6zM3 5l3 1M6 2l1 3M2 9h3"/>'),
  brk: svg('<path d="M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6zM13 3l-3 6 4 3-3 9"/>'),
  swap: svg('<path d="M4 8h14l-4-4M20 16H6l4 4"/>'),
};
type Thing = { kind: ItemKind; grade: number | null };
export const itemArt = (i: Thing, n = 1) => `<span class="it g${i.grade ?? (i.kind === 'swap' ? 'x' : 's')}">${ART[i.kind]}${i.grade === null ? '' : `<u>${GRADES[i.grade]![0]}</u>`}${n > 1 ? `<s>×${n}</s>` : ''}</span>`;
export const sealArt = (enemyId: string) => `<span class="it gx">${spriteSvg(enemyId, 5)}</span>`;
export const rateText = (grade: number | null) => grade === null ? '必ず成功' : `成功 ${Math.round(CONFIG.item.rates[grade]! * 100)}%`;
const enemyName = (id: string) => ENEMIES.find(e => e.id === id)?.name ?? '？？？';

/** ガチャ。prize があれば開いた後の姿 */
export type PrizeView = Thing | { kind: 'seal'; enemyId: string };
export const prizeArt = (p: PrizeView) => p.kind === 'seal' ? sealArt(p.enemyId) : itemArt(p);
const G = CONFIG.gacha;
export function gachaHtml(v: AppView, prize: PrizeView | null, busy = false): string {
  const { coins, tickets } = v.wallet, can = tickets > 0 || coins >= G.cost;
  const text = busy ? '&nbsp;' : !prize ? `ガチャ<small>戦いで使えるアイテムが出る。期限は${CONFIG.item.days}日</small>`
    : prize.kind === 'seal' ? `${esc(enemyName(prize.enemyId))}のシール<small>めったに出ない。戦績の「倒した敵」に貼られる</small>` : `${itemName(prize)}<small>${ITEMS[prize.kind].what}（${rateText(prize.grade)}）</small>`;
  return `<div class="gacha"><div id="cap" class="${busy ? 'sh' : prize ? 'op' : ''}"><span class="p">${prize ? prizeArt(prize) : ''}</span><i class="u"></i><i class="d"></i></div><p class="pn" role="status">${text}</p>
    <button class="hot big-go" data-do="gacha-draw" ${can && !busy ? '' : 'disabled'}>${tickets ? `${icon.ticket}券で回す（残り${tickets}枚）` : can ? `${coin}${G.cost}で回す` : `あと${G.cost - coins}コイン`}</button>
    <details><summary>出る割合</summary><p>${GRADES.map((n, i) => `${n} ${G.grades[i]}%`).join('・')}<br>${ITEMS.brk.name} ${G.brk}%・${ITEMS.swap.name} ${G.swap}%・シール ${G.seal}%</p></details>
    <button data-do="close" class="plain">閉じる</button></div>`;
}

/** 使えない理由。使えるなら空 */
function blocked(kind: ItemKind, g: GroupView): string {
  const q = g.quest;
  if (!q || q.status !== 'active') return '決着ずみ';
  return kind === 'sleep' ? q.asleep ? '眠ってる' : q.daysLeft <= 1 ? '最後の日' : '' : kind === 'whet' ? q.whetted ? '使用中' : '' : kind === 'brk' && !q.guarded ? '防御中だけ' : '';
}
/** 持ち物。merge は合成する等級で、null なら一覧 */
export function bagHtml(v: AppView, g: GroupView, merge: number | null): string {
  const row = (art: string, name: string, lines: string, button: string) => `<div class="ir">${art}<span class="ix"><b>${name}</b>${lines}</span>${button}</div>`;
  if (merge !== null) return `<h2>どれを作る？<small>${GRADES[merge]}${CONFIG.item.mergeFrom}枚を使う（期限が近い順）</small></h2>${GRADED.map(kind => { const i = { kind, grade: merge + 1 };
    return row(itemArt(i), itemName(i), `<small>${ITEMS[kind].what}</small><small>${rateText(i.grade)}<i>あと${CONFIG.item.days}日</i></small>`, `<button class="ub" data-do="merge" data-value="${kind}" data-id="${merge}">作る</button>`); }).join('')}<button class="plain" data-do="bag">やめる</button>`;
  const piles = new Map<string, { item: AppView['wallet']['items'][number]; n: number }>();
  for (const item of v.wallet.items) { const k = `${item.kind}${item.grade}`, p = piles.get(k); if (p) p.n++; else piles.set(k, { item, n: 1 }); }
  const up = [0, 1].find(x => mergeable(v.wallet.items, x)), low = v.wallet.items.filter(i => i.grade === 0).length;
  return `<h2>アイテム<small>${piles.size ? '期限が近い順' : ''}</small></h2>${[...piles.values()].map(({ item, n }) => { const no = blocked(item.kind, g);
    return row(itemArt(item, n), itemName(item), `<small>${ITEMS[item.kind].what}</small><small>${rateText(item.grade)}<i class="${item.left === 1 ? 'tonight' : ''}">${item.left === 1 ? '今夜まで' : `あと${item.left}日`}</i></small>`, `<button class="ub" data-do="use" data-id="${item.id}" ${no ? 'disabled' : ''}>${no || '使う'}</button>`); }).join('') || '<p class="none">何も持っていない。ガチャで手に入る</p>'}
    <button class="merge-key" data-do="merge-open" data-value="${up ?? ''}" ${up === undefined ? 'disabled' : ''}>${up === undefined ? `合成：初級${CONFIG.item.mergeFrom}枚で中級1枚（いま${low}枚）` : `${GRADES[up]}${CONFIG.item.mergeFrom}枚 → ${GRADES[up + 1]}1枚に合成する`}</button><button class="plain" data-do="close">閉じる</button>`;
}
