import type { FeedItem, GroupView } from '../../app/view.js';
import type { Attack } from '../../app/world.js';
import { KIND_LABEL } from '../../domain/records.js';
import { avatar, byDay, esc, icon, lineup, time } from '../html.js';

interface Raid { userId: string; at: number; day: string; count: number; total: number }

/** 続けて行った攻撃は1件にまとめ、記録が埋もれないようにする */
function raidsOf(attacks: Attack[]): Raid[] {
  const raids: Raid[] = [];
  for (const a of attacks) {
    const last = raids.filter(r => r.userId === a.userId).at(-1);
    if (last && last.day === a.day && a.at - last.at < 10 * 60_000) { last.count++; last.total += a.total; last.at = a.at; }
    else raids.push({ userId: a.userId, at: a.at, day: a.day, count: 1, total: a.total });
  }
  return raids;
}

export function feedBody(g: GroupView, today: string): string {
  const items: (FeedItem | Raid)[] = [...g.feed, ...raidsOf(g.attacks)].sort((a, b) => b.at - a.at);
  return `${lineup(g.members)}${items.length ? `<div class="feed">${byDay(items, f => f.day, today, f => {
    const u = g.members.find(m => m.id === f.userId); if (!u) return '';
    const card = (label: string, text: string, end: string, cls = '') => `<article class="card ${cls}">${avatar(u)}<div><header><b>${esc(u.name)}</b><span class="tag">${label}</span><time>${time(f.at)}</time></header><p>${text}</p></div>${end}</article>`;
    if ('count' in f) return card('攻撃', `${f.count}回で${f.total}ダメージ`, `<span class="like still">${icon.sword}</span>`, 'raid');
    const label = KIND_LABEL[f.kind];
    return card(label, esc(f.text), f.mine ? `<span class="like still" aria-label="いいね ${f.likes}">${icon.heart}${f.likes || ''}</span>`
      : `<button class="like ${f.liked ? 'on' : ''}" data-do="like" data-id="${f.id}" aria-pressed="${f.liked}" aria-label="${esc(u.name)}の${label}にいいね ${f.likes}">${icon.heart}${f.likes || ''}</button>`);
  })}</div>` : '<div class="empty"><p>まだ記録がありません。最初の1つはあなたかも。</p></div>'}`;
}
