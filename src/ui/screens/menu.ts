import type { AppView, GroupView } from '../../app/view.js';
import { CHANNELS, CONFIG, type ChannelId } from '../../config.js';
import { avatar, esc, icon, lineup, sword } from '../html.js';

const total = (g: GroupView) => Object.values(g.unread).reduce((a, b) => a + b, 0);
const count = (n: number) => n > 99 ? '99+' : String(n);

export const railHtml = (v: AppView, at: string) => `
  <button class="server own" data-do="room" aria-label="じぶんの部屋" ${at === 'room' ? 'aria-current="page"' : ''}>${icon.pen}</button><hr>
  ${v.groups.map(g => `<button class="server" data-do="group" data-value="${g.id}" aria-label="${esc(g.name)}" ${at === g.id ? 'aria-current="page"' : ''}>${esc([...g.name][0]!)}${total(g) ? '<i></i>' : ''}</button>`).join('')}
  ${v.groups.length < CONFIG.groupSlots ? `<button class="server add" data-do="new-group" aria-label="グループを作る">${icon.plus}</button>` : ''}`;

export function sideHtml(v: AppView, g: GroupView, channel: ChannelId | null): string {
  let section = '';
  const mine = g.members.find(m => m.id === v.me.id)!;
  return `<h2>${esc(g.name)}</h2>${lineup(g.members)}<div class="channels">${CHANNELS.map(c => {
    const head = c.section === section ? '' : `<h3>${section = c.section}</h3>`, n = g.unread[c.id];
    return `${head}<button data-do="channel" data-value="${c.id}" ${channel === c.id ? 'aria-current="page"' : ''} class="${n ? 'fresh' : ''}"><span># ${c.name}</span>${n ? `<i>${count(n)}</i>` : ''}</button>`;
  }).join('')}</div>
  <button class="me" data-do="profile">${avatar(v.me)}<span><b>${esc(v.me.name)}</b><small>${mine.active ? '今日は記録ずみ' : '今日はまだ記録なし'}</small></span>${sword(mine.ap)}</button>`;
}
