import type { GroupView } from '../../app/view.js';
import { CONFIG, REACTIONS, type ChatChannelId } from '../../config.js';
import { dayKey } from '../../domain/day.js';
import { avatar, byDay, esc, icon, time } from '../html.js';

export function chatBody(g: GroupView, channel: ChatChannelId, me: string, today: string, openId: string | null): string {
  const list = g.messages.filter(m => m.channel === channel);
  if (!list.length) return `<div class="empty"><b># ${channel === 'talk' ? '雑談' : '作戦会議'}</b><p>まだ誰も話していません。</p></div>`;
  return `<div class="messages">${byDay(list, m => dayKey(m.at), today, (m, prev) => {
    const u = g.members.find(x => x.id === m.userId) ?? { id: m.userId, name: '退出した人', color: '#5a4a48' };
    const joined = prev && prev.userId === m.userId && m.at - prev.at < 5 * 60_000;
    const chips = Object.entries(m.reactions).map(([r, users]) => `<button class="react ${users.includes(me) ? 'on' : ''}" data-do="react" data-id="${m.id}" data-value="${r}">${r} ${users.length}</button>`).join('');
    const picker = openId === m.id ? REACTIONS.filter(r => !m.reactions[r]).map(r => `<button class="react add" data-do="react" data-id="${m.id}" data-value="${r}">${r}</button>`).join('') : '';
    return `<article class="msg ${joined ? 'joined' : ''}">${joined ? '<span></span>' : avatar(u)}<div>
      ${joined ? '' : `<header><b style="color:color-mix(in srgb, ${u.color} 65%, #fff)">${esc(u.name)}</b><time>${time(m.at)}</time></header>`}
      <button class="text" data-do="open" data-id="${m.id}" aria-label="${esc(m.text)}（押すとリアクション）">${esc(m.text)}</button>
      ${chips || picker ? `<div class="reacts">${chips}${picker}</div>` : ''}</div></article>`;
  })}</div>`;
}

export const chatDock = (name: string, draft: string) => `<form class="composer" data-form="message">
  <button type="button" class="round hot" data-do="room" aria-label="じぶんの部屋で記録する">${icon.pen}</button>
  <label class="sr" for="message">メッセージ</label>
  <input id="message" data-draft="message" value="${esc(draft)}" placeholder="# ${name} へ" autocomplete="off" maxlength="${CONFIG.limits.message}" enterkeyhint="send">
  <button class="round" aria-label="送る">${icon.send}</button></form>`;
