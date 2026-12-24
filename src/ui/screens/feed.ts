import type { GroupView } from '../../app/view.js';
import { KIND_LABEL } from '../../domain/records.js';
import { avatar, byDay, esc, icon, lineup, time } from '../html.js';

export function feedBody(g: GroupView, today: string): string {
  return `${lineup(g.members)}${g.feed.length ? `<div class="feed">${byDay(g.feed, f => f.day, today, f => {
    const u = g.members.find(m => m.id === f.userId)!;
    return `<article class="card">${avatar(u)}<div><header><b>${esc(u.name)}</b><span class="tag">${KIND_LABEL[f.kind]}</span><time>${time(f.at)}</time></header>
      <p>${esc(f.text)}</p></div>
      ${f.mine ? `<span class="like still" aria-label="いいね ${f.likes}">${icon.heart}${f.likes || ''}</span>`
        : `<button class="like ${f.liked ? 'on' : ''}" data-do="like" data-id="${f.id}" aria-pressed="${f.liked}" aria-label="${esc(u.name)}の${KIND_LABEL[f.kind]}にいいね ${f.likes}">${icon.heart}${f.likes || ''}</button>`}</article>`;
  })}</div>` : '<div class="empty"><p>まだ記録がありません。最初の1つはあなたかも。</p></div>'}`;
}
