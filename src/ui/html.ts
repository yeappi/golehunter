import type { MemberView } from '../app/view.js';
import type { User } from '../app/world.js';

export const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const svg = (body: string) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
export const icon = {
  plus: svg('<path d="M12 5v14M5 12h14"/>'), check: svg('<path d="M5 13l4 4L19 7"/>'),
  send: svg('<path d="M5 12h13M12 5l7 7-7 7"/>'), sword: svg('<path d="M14.5 14.5L5 5V3h2l9.500 9.500M11 17l6-6M15 15l5 5"/>'),
  chat: svg('<path d="M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-7l-5 4v-4a2 2 0 0 1-2-2z"/>'), stats: svg('<path d="M7 4h10v6a5 5 0 0 1-10 0zM7 6H4a3 3 0 0 0 3 5M17 6h3a3 3 0 0 1-3 5M12 15v3M8 20h8"/>'), people: svg('<circle cx="9" cy="8" r="3.500"/><path d="M2.500 19c.8-3.500 3.400-5 6.500-5s5.700 1.500 6.500 5M16 5a3.500 3.500 0 0 1 0 6.500M18 14.500c2 .7 3.200 2.200 3.700 4.500"/>'), log: svg('<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>'), bell: svg('<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4"/>'),
  sound: svg('<path d="M4 9.500v5h3.500L12 19V5L7.500 9.500zM16 9a4 4 0 0 1 0 6M18.500 6.500a8 8 0 0 1 0 11"/>'), mute: svg('<path d="M4 9.500v5h3.500L12 19V5L7.500 9.500zM16 9.500l5 5M21 9.500l-5 5"/>'),
  bag: svg('<path d="M8 8V6a4 4 0 0 1 8 0v2M5 8h14l1 11a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zM9 13h6"/>'), ticket: svg('<path d="M3 7h18v3.500a1.500 1.500 0 0 0 0 3V17H3v-3.500a1.500 1.500 0 0 0 0-3zM14 7.500v9"/>'),
  me: svg('<circle cx="12" cy="8" r="4"/><path d="M4 20c1-4 4-6 8-6s7 2 8 6"/>'), next: svg('<path d="M9 5l7 7-7 7"/>'), back: svg('<path d="M15 5l-7 7 7 7"/>'),
  heart: svg('<path d="M12 20s-7-4.500-7-10a4 4 0 0 1 7-2.500A4 4 0 0 1 19 10c0 5.500-7 10-7 10z"/>'), pen: svg('<path d="M4 20l1-4L16 5l3 3L8 19l-4 1z"/>'),
};
export const avatar = (u: User, cls = '') => `<span class="avatar ${cls}" style="--c:${u.color}" aria-hidden="true">${esc([...u.name][0] ?? '?')}</span>`;
export const sword = (n: number, sign = '') => `<span class="sword" aria-label="AP ${sign}${n}">${icon.sword}${sign}${n}</span>`;
export const coin = '<i class="coin"></i>';
export const time = (at: number) => new Date(at).toLocaleTimeString('ja-JP', { timeZone: 'Asia/Tokyo', hour: 'numeric', minute: '2-digit' });
export const dayLabel = (key: string, today: string) => key === today ? 'きょう' : `${Number(key.slice(5, 7))}月${Number(key.slice(8))}日`;

/** 今日だれが動いたか。チームで見るための顔ぶれ */
export const lineup = (members: MemberView[]) => `<div class="lineup" aria-label="今日記録した人 ${members.filter(m => m.active).length}/${members.length}"><p>今日うごいた<small>${members.filter(m => m.active).length} / ${members.length}人</small></p>
  ${members.map(m => `<span class="${m.active ? 'on' : 'off'}">${avatar(m, m.active ? '' : 'zzz')}<small>${esc(m.name)}</small></span>`).join('')}</div>`;

/** 日付の区切りを挟みながら並べる */
export function byDay<T>(items: T[], dayOf: (t: T) => string, today: string, render: (t: T, prev: T | undefined) => string): string {
  return items.map((item, i) => {
    const prev = items[i - 1], split = !prev || dayOf(prev) !== dayOf(item);
    return (split ? `<div class="day">${dayLabel(dayOf(item), today)}</div>` : '') + render(item, split ? undefined : prev);
  }).join('');
}
