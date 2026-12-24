import type { FeedItem, GroupView, MessageView, PokeView, Raid, ReportView } from '../../app/view.js';
import type { Use } from '../../app/world.js';
import { itemName } from '../../domain/items.js';
import { CONFIG, ITEMS, REACTIONS } from '../../config.js';
import { dayKey } from '../../domain/day.js';
import { KIND_LABEL } from '../../domain/records.js';
import { avatar, byDay, esc, icon, time } from '../html.js';
import { spriteSvg } from '../sprites.js';

type Line = { at: number } & ({ msg: MessageView } | { use: Use } | { rec: FeedItem } | { raid: Raid } | { end: ReportView } | { poke: PokeView });
const GONE = { name: '退出した人', color: '#5a4a48' };

/** all が false なら記録と攻撃だけを、新しい順に出す（みんなの記録）。
 *  会話の中に、仲間の記録・攻撃・決着も流す。会話より小さく出して、埋もれさせない */
export function chatBody(g: GroupView, me: string, today: string, openId: string | null, all = true): string {
  const who = (id: string) => g.members.find(x => x.id === id) ?? { id, ...GONE };
  const lines: Line[] = [...g.feed.map(rec => ({ at: rec.at, rec })), ...g.raids.map(raid => ({ at: raid.at, raid }))];
  if (all) lines.push(...g.messages.map(msg => ({ at: msg.at, msg })), ...g.uses.map(use => ({ at: use.at, use })), ...g.pokes.map(poke => ({ at: poke.at, poke })),
    ...g.reports.filter(r => r.kind !== 'day').map(end => ({ at: end.at, end })));
  lines.sort((a, b) => all ? a.at - b.at : b.at - a.at);
  if (!lines.length) return `<div class="empty"><p>まだ何もありません。記録すると、ここに流れます。</p></div>`;

  const act = (userId: string, at: number, tag: string, text: string, end: string, cls = '', does = '') => { const u = who(userId);
    return `<div class="act ${cls}">${avatar(u)}<p><b>${esc(u.name)}${does}</b><span class="tag">${tag}</span><time>${time(at)}</time><span>${text}</span></p>${end}</div>`; };
  const message = (m: MessageView, prev: MessageView | null) => {
    const u = who(m.userId), body = m.to ? esc(m.text).replace(`@${esc(who(m.to).name)}`, s => `<span class="at">${s}</span>`) : esc(m.text), joined = prev && prev.userId === m.userId && !m.about && m.at - prev.at < 5 * 60_000;
    const chips = Object.entries(m.reactions).map(([r, users]) => `<button class="react ${users.includes(me) ? 'on' : ''}" data-do="react" data-id="${m.id}" data-value="${r}">${r} ${users.length}</button>`).join('');
    const picker = openId === m.id ? REACTIONS.filter(r => !m.reactions[r]).map(r => `<button class="react add" data-do="react" data-id="${m.id}" data-value="${r}">${r}</button>`).join('') : '';
    return `<article class="msg ${joined ? 'joined' : ''}">${joined ? '<span></span>' : avatar(u)}<div>
      ${joined ? '' : `<header><b style="color:color-mix(in srgb, ${u.color} 65%, #fff)">${esc(u.name)}</b><time>${time(m.at)}</time></header>`}
      ${m.about ? `<small class="about">${esc(m.about)}</small>` : ''}<button class="text" data-do="open" data-id="${m.id}" aria-label="${esc(m.text)}（押すとリアクション）">${body}</button>
      ${chips || picker ? `<div class="reacts">${chips}${picker}</div>` : ''}</div></article>`;
  };
  return `<div class="messages ${all ? '' : 'log'}">${byDay(lines, l => dayKey(l.at), today, (l, prev) => {
    if ('msg' in l) return message(l.msg, prev && 'msg' in prev ? prev.msg : null);
    if ('raid' in l) return act(l.raid.userId, l.at, '攻撃', `${esc(l.raid.enemyName)}に${l.raid.count > 1 ? `${l.raid.count}回で` : ''}<b>${l.raid.total}</b>ダメージ`, '', 'raid');
    if ('poke' in l) return act(l.poke.from, l.at, '煽り', `${esc(who(l.poke.to).name)}へ「${esc(l.poke.text)}」`, '', 'poke');
    if ('use' in l) return act(l.use.userId, l.at, 'アイテム', `${itemName(l.use)}を使った……${l.use.ok ? `<b>成功！</b>${ITEMS[l.use.kind].done}` : '失敗'}`, '', `use ${l.use.ok ? 'ok-use' : ''}`);
    if ('end' in l) return `<div class="act end is-${l.end.kind}">${spriteSvg(l.end.enemyId, 2)}<p><b>${esc(l.end.enemyName)}${l.end.kind === 'won' ? 'を倒した！' : 'に逃げられた'}</b>${l.end.mvp.length ? `<span>MVP ${l.end.mvp.map(id => esc(who(id).name)).join('・')}</span>` : ''}${l.end.culprits.length ? `<span class="guilty">戦犯 ${l.end.culprits.map(esc).join('・')}</span>` : ''}</p></div>`;
    const f = l.rec, label = KIND_LABEL[f.kind];
    return act(f.userId, f.at, label, esc(f.text), f.mine ? (f.likes ? `<span class="like still" aria-label="いいね ${f.likes}">${icon.heart}${f.likes}</span>` : '')
      : `<button class="like ${f.liked ? 'on' : ''}" data-do="like" data-id="${f.id}" aria-pressed="${f.liked}" aria-label="${esc(who(f.userId).name)}の${label}にいいね ${f.likes}">${icon.heart}${f.likes || ''}</button>`, f.woke ? 'woke' : '', f.woke ? ' 起きた！' : '');
  })}</div>`;
}

export const chatDock = (draft: string) => `<form class="composer" data-form="message">
  <label class="sr" for="message">メッセージ</label>
  <input id="message" data-draft="message" value="${esc(draft)}" placeholder="メッセージ" autocomplete="off" maxlength="${CONFIG.limits.message}" enterkeyhint="send">
  <button class="round keep" aria-label="送る">${icon.send}</button></form>`;
