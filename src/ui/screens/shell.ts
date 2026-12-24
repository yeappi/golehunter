import type { AppView, GroupView } from '../../app/view.js';
import { TABS, type TabId } from '../../config.js';
import { esc, icon } from '../html.js';
import { spriteSvg } from '../sprites.js';

const ICON: Record<TabId, string> = { battle: icon.sword, chat: icon.chat, record: icon.plus, feed: icon.feed, me: icon.me };
export const badge = (n: number) => n ? `<i class="badge">${n > 99 ? '99+' : n}</i>` : '';

export const navHtml = (v: AppView, tab: TabId) => TABS.map(t => {
  const n = t.id === tab ? 0 : t.id === 'feed' ? v.feedUnread
    : t.id === 'battle' || t.id === 'chat' ? v.groups.reduce((s, g) => s + g.unread[t.id as 'battle' | 'chat'], 0) : 0;
  return `<button data-do="tab" data-value="${t.id}" class="${t.id === 'record' ? 'main' : ''}" ${t.id === tab ? 'aria-current="page"' : ''}><span>${ICON[t.id]}${badge(n)}</span>${t.name}</button>`;
}).join('');

const NOTE: Partial<Record<TabId, string>> = { record: '1回で全グループに届く', me: 'ここの数字はじぶんだけに見える' };
/** 一覧ではタブの名前、中に入ったらグループの名前と「戻る」 */
export const headHtml = (tab: TabId, g: GroupView | null) => g
  ? `<button class="back" data-do="back" aria-label="一覧に戻る">${icon.back}</button><h1>${esc(g.name)}</h1>`
  : `<h1>${TABS.find(t => t.id === tab)!.name}</h1>${NOTE[tab] ? `<small>${NOTE[tab]}</small>` : ''}`;

/** トークの上に置く、敵の細い帯 */
export function stripHtml(g: GroupView): string {
  const q = g.quest; if (!q) return '';
  return `<button data-do="enter" data-value="battle" data-id="${g.id}" class="${q.menace ? 'menace' : ''}" aria-label="討伐へ。${esc(q.enemyName)}、HP ${q.hp} / ${q.maxHp}">${spriteSvg(q.enemyId, 2)}
    <span><span class="row"><b>${esc(q.enemyName)}</b><small>${questState(g)}</small></span><span class="hp"><i style="width:${(100 * q.hp) / q.maxHp}%"></i></span></span>${icon.next}</button>`;
}
export const questState = (g: GroupView) => g.quest?.status === 'active' ? `あと${g.quest.daysLeft}日` : g.quest?.status === 'won' ? '討伐成功' : '討伐失敗';
