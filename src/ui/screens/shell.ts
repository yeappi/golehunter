import type { AppView, GroupView } from '../../app/view.js';
import { CONFIG, TABS, type TabId } from '../../config.js';
import { esc, icon, sword } from '../html.js';
import { spriteSvg } from '../sprites.js';

const ICON: Record<TabId, string> = { battle: icon.sword, chat: icon.chat, record: icon.plus, feed: icon.feed, me: icon.me };
const unreadOf = (g: GroupView) => Object.values(g.unread).reduce((a, b) => a + b, 0);

export const navHtml = (g: GroupView, tab: TabId) => TABS.map(t => {
  const n = t.id === 'record' || t.id === 'me' || t.id === tab ? 0 : g.unread[t.id];
  return `<button data-do="tab" data-value="${t.id}" class="${t.id === 'record' ? 'main' : ''}" ${t.id === tab ? 'aria-current="page"' : ''}><span>${ICON[t.id]}${n ? `<i>${n > 99 ? '99+' : n}</i>` : ''}</span>${t.name}</button>`;
}).join('');

/** 記録とじぶんはグループに関係なく共通なので、グループ切り替えを出さない */
export function headHtml(v: AppView, g: GroupView, tab: TabId): string {
  if (tab === 'record') return '<h1>記録</h1><small>1回で全グループに届く</small>';
  if (tab === 'me') return '<h1>じぶん</h1><small>ここの数字はじぶんだけに見える</small>';
  return `<div class="groups">${v.groups.map(x => `<button data-do="group" data-value="${x.id}" aria-label="${esc(x.name)}" ${x.id === g.id ? 'aria-current="true"' : ''}>${esc([...x.name][0]!)}${x.id !== g.id && unreadOf(x) ? '<i></i>' : ''}</button>`).join('')}
    ${v.groups.length < CONFIG.groupSlots ? `<button class="add" data-do="new-group" aria-label="グループを作る">${icon.plus}</button>` : ''}</div>
    <h1>${esc(g.name)}</h1><span class="purse">${sword(g.members.find(m => m.id === v.me.id)!.ap)}</span>`;
}

/** チャットと活動の上に置く、敵の細い帯 */
export function stripHtml(g: GroupView): string {
  const q = g.quest; if (!q) return '';
  return `<button data-do="tab" data-value="battle" class="${q.menace ? 'menace' : ''}" aria-label="討伐へ。${esc(q.enemyName)}、HP ${q.hp} / ${q.maxHp}">${spriteSvg(q.enemyId, 2)}
    <span><span class="row"><b>${esc(q.enemyName)}</b><small>${q.status === 'active' ? `あと${q.daysLeft}日` : q.status === 'won' ? '討伐成功' : '討伐失敗'}</small></span><span class="hp"><i style="width:${(100 * q.hp) / q.maxHp}%"></i></span></span>${icon.next}</button>`;
}
