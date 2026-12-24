import type { MemberView } from '../app/view.js';
import type { User } from '../app/world.js';

export const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const svg = (body: string) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
export const icon = {
  menu: svg('<path d="M4 7h16M4 12h12M4 17h16"/>'), plus: svg('<path d="M12 5v14M5 12h14"/>'), check: svg('<path d="M5 13l4 4L19 7"/>'),
  send: svg('<path d="M5 12h13M12 5l7 7-7 7"/>'), sword: svg('<path d="M14.5 14.5L5 5V3h2l9.500 9.500M11 17l6-6M15 15l5 5"/>'),
  heart: svg('<path d="M12 20s-7-4.500-7-10a4 4 0 0 1 7-2.500A4 4 0 0 1 19 10c0 5.500-7 10-7 10z"/>'), pen: svg('<path d="M4 20l1-4L16 5l3 3L8 19l-4 1z"/>'),
};
export const avatar = (u: User, cls = '') => `<span class="avatar ${cls}" style="--c:${u.color}" aria-hidden="true">${esc([...u.name][0] ?? '?')}</span>`;
export const sword = (n: number, sign = '') => `<span class="sword" aria-label="AP ${sign}${n}">${icon.sword}${sign}${n}</span>`;
export const time = (at: number) => new Date(at).toLocaleTimeString('ja-JP', { timeZone: 'Asia/Tokyo', hour: 'numeric', minute: '2-digit' });
export const dayLabel = (key: string, today: string) => key === today ? 'きょう' : `${Number(key.slice(5, 7))}月${Number(key.slice(8))}日`;

/** 今日だれが動いたか。チームで見るための顔ぶれ */
export const lineup = (members: MemberView[]) => `<div class="lineup" aria-label="今日記録した人 ${members.filter(m => m.active).length}/${members.length}">
  ${members.map(m => `<span class="${m.active ? 'on' : 'off'}">${avatar(m)}<small>${esc(m.name)}</small></span>`).join('')}</div>`;

/** 日付の区切りを挟みながら並べる */
export function byDay<T>(items: T[], dayOf: (t: T) => string, today: string, render: (t: T, prev: T | undefined) => string): string {
  return items.map((item, i) => {
    const prev = items[i - 1], split = !prev || dayOf(prev) !== dayOf(item);
    return (split ? `<div class="day">${dayLabel(dayOf(item), today)}</div>` : '') + render(item, split ? undefined : prev);
  }).join('');
}
