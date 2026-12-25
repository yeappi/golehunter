import type { AppView, GroupView } from '../../app/view.js';
import { CONFIG, PAGES, TABS, type PageId, type TabId } from '../../config.js';
import { avatar, esc, icon } from '../html.js';
import { spriteSvg } from '../sprites.js';

const ICON: Record<TabId, string> = { battle: icon.sword, chat: icon.chat, stats: icon.stats, me: icon.me };
/** 数字は読んでほしいもの。点は「何か動きがあった」だけ */
export const badge = (n: number, dot = false) => n ? `<i class="badge">${n > 99 ? '99+' : n}</i>` : dot ? '<i class="badge dot"></i>' : '';

export const navHtml = (v: AppView, tab: TabId) => TABS.map(t => {
  const sum = (k: 'battle' | 'chat') => v.groups.reduce((s, g) => s + g.unread[k], 0);
  const mark = t.id === tab ? '' : t.id === 'battle' ? badge(sum('battle')) : t.id === 'chat' ? badge(sum('chat') + v.noticeUnread, v.groups.some(g => g.unread.moved)) : '';
  return `<button data-do="tab" data-value="${t.id}" ${t.id === tab ? 'aria-current="page"' : ''}><span>${ICON[t.id]}${mark}</span>${t.name}</button>`;
}).join('');

/** チャットの左端。一番上は自分だけの通知、その下にグループ */
export const railHtml = (v: AppView, room: string | null) => `<button data-do="enter" data-value="chat" aria-label="自分への通知" ${room ? '' : 'aria-current="true"'}><span>${icon.bell}</span>${badge(room ? v.noticeUnread : 0)}</button><hr>
  ${v.groups.map(g => `<button data-do="enter" data-value="chat" data-id="${g.id}" aria-label="${esc(g.name)}" ${g.id === room ? 'aria-current="true"' : ''}><span>${esc([...g.name][0]!)}</span>${badge(g.unread.chat, g.unread.moved)}</button>`).join('')}
  ${v.groups.length < CONFIG.groupSlots ? `<button class="add" data-do="new-group" aria-label="グループを作る"><span>${icon.plus}</span></button>` : ''}`;

const NOTE: Partial<Record<TabId, string>> = { chat: 'じぶんだけに届く', me: 'ここの数字はじぶんだけに見える' };
/** warn: 歯車に点を付ける（引き継ぎコードをまだ控えていない） */
export function headHtml(tab: TabId, g: GroupView | null, warn = false): string {
  if (g && tab === 'battle') return `<button class="back" data-do="back" aria-label="戻る">${icon.back}</button><h1>${esc(g.name)}</h1><span class="left">${questState(g)}</span>`;
  if (g) return `<h1>${esc(g.name)}</h1><small>今日うごいた ${g.members.filter(m => m.active).length} / ${g.members.length}人</small>`;
  return `<h1>${tab === 'chat' ? '通知' : TABS.find(t => t.id === tab)!.name}</h1>${NOTE[tab] ? `<small>${NOTE[tab]}</small>` : ''}${tab === 'me' ? `<button class="gear" data-do="settings" aria-label="設定">${icon.gear}${badge(0, warn)}</button>` : ''}`;
}

/** 全画面の上。トークはチーム名だけ、ほかは何の画面かも出す */
export const pageHeadHtml = (page: PageId, g: GroupView) => `<button class="back" data-do="close-page" aria-label="チームの入口に戻る">${icon.back}</button><h1>${page === 'talk' ? esc(g.name) : PAGES[page]}</h1>${page === 'talk' ? '' : `<small>${esc(g.name)}</small>`}`;

/** まだ記録していない人。押すと煽れる。じぶんなら記録へ */
export function sleepersHtml(g: GroupView, me: string): string {
  const list = g.members.filter(m => !m.active).sort((a, b) => Number(b.id === me) - Number(a.id === me));
  return list.length ? `<div class="sleepers"><b>まだの人</b>${list.map(m => m.id === me ? `<button class="self" data-do="record">${avatar(m, 'zzz')}じぶん</button>`
    : `<button data-do="poke" data-id="${m.id}" aria-label="${esc(m.name)}を煽る">${avatar(m, 'zzz')}${esc(m.name)}</button>`).join('')}</div>` : '';
}
/** トークの上に置く、敵の細い帯 */
export function stripHtml(g: GroupView): string {
  const q = g.quest; if (!q) return '';
  return `<button data-do="enter" data-value="battle" data-id="${g.id}" class="foe-strip ${q.menace ? 'menace' : ''}" aria-label="討伐へ。${esc(q.enemyName)}、残りHP ${Math.ceil(100 * q.hp / q.maxHp)}%">${spriteSvg(q.enemyId, 2)}
    <span><span class="row"><b>${esc(q.enemyName)}</b><small>${questState(g)}</small></span><span class="hp"><i style="width:${(100 * q.hp) / q.maxHp}%"></i></span></span>${icon.next}</button>`;
}
export const questState = (g: GroupView) => g.quest?.status === 'active' ? `あと${g.quest.daysLeft}日` : g.quest?.status === 'won' ? '討伐成功' : '討伐失敗';
