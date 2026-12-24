import type { GroupView } from '../../app/view.js';
import type { Report } from '../../app/world.js';
import { avatar, dayLabel, esc, sword, time } from '../html.js';

const turnText = (r: Report) => {
  const t = r.turn;
  switch (t?.action) {
    case 'heal10': case 'heal20': return `敵のHPが${t.amount}回復した`;
    case 'guard': return `敵が守りを固めた（${t.amount}日間）`;
    case 'cutDay': return '残り日数が1日減った';
    default: return '敵は動かなかった';
  }
};

/** 画面の枠。canvas を使い回すため、枠は1回だけ作り、中身は battleParts で更新する */
export const battleFrame = `<div class="battle"><div class="stage"><canvas id="stage" aria-label="戦闘画面"></canvas><div id="allies"></div></div>
  <div class="foe" id="foe"></div><div class="act"><button id="attack" data-do="attack"></button><button id="skip" data-do="skip" hidden>スキップ</button></div><div id="log"></div></div>`;

export const alliesHtml = (g: GroupView, open: boolean) => {
  const shown = open ? g.members : g.members.slice(0, 4), rest = g.members.length - shown.length;
  return shown.map(m => `<div data-user="${m.id}">${avatar(m)}<b>${esc(m.name)}</b>${sword(m.ap)}<span class="dmg">${m.damageToday}</span></div>`).join('')
    + (rest > 0 || open && g.members.length > 4 ? `<button data-do="allies">${open ? 'たたむ' : `ほか${rest}人`}</button>` : '');
};

export const foeHtml = (g: GroupView, hp: number) => {
  const q = g.quest; if (!q) return '';
  return `<div class="row"><b>${esc(q.enemyName)}</b><span class="left">${q.status === 'active' ? `あと${q.daysLeft}日` : q.status === 'won' ? '討伐成功' : '討伐失敗'}</span></div>
    <div class="hp" role="progressbar" aria-label="敵のHP" aria-valuemin="0" aria-valuemax="${q.maxHp}" aria-valuenow="${hp}"><i style="width:${(100 * hp) / q.maxHp}%"></i></div><div class="row"><small>HP ${hp} / ${q.maxHp}</small></div>`;
};

export function reportHtml(g: GroupView, r: Report, today: string): string {
  const name = (id: string) => esc(g.members.find(m => m.id === id)?.name ?? '？');
  const rows = g.members.map(m => ({ m, d: r.damage[m.id] ?? 0 })).sort((a, b) => b.d - a.d);
  const title = r.kind === 'day' ? `${dayLabel(r.day, today)}の戦い` : r.kind === 'won' ? '討伐成功' : '討伐失敗';
  return `<section class="report is-${r.kind}"><h3>${title}</h3>${r.kind === 'day' ? `<p>${turnText(r)}</p>` : r.kind === 'lost' ? '<p>時間切れ。溜めた力は消えました。</p>' : ''}
    <ol>${rows.map(({ m, d }) => `<li class="${r.mvp.includes(m.id) ? 'mvp' : ''}">${avatar(m)}<span>${name(m.id)}</span>${r.mvp.includes(m.id) ? '<em>MVP</em>' : ''}<b>${d || '—'}</b></li>`).join('')}</ol></section>`;
}

export const logHtml = (g: GroupView, today: string) => {
  const attacks = [...g.attacks].reverse().slice(0, 12);
  return `<h3>攻撃の記録</h3>${attacks.length ? `<ul>${attacks.map(a => { const m = g.members.find(x => x.id === a.userId);
    return `<li>${m ? avatar(m) : ''}<span>${esc(m?.name ?? '？')}</span><b class="t${a.tier}">${a.total}</b><time>${a.day === today ? '' : dayLabel(a.day, today) + ' '}${time(a.at)}</time></li>`; }).join('')}</ul>` : '<p class="hint">まだ誰も攻撃していません</p>'}
    ${g.reports.length ? `<h3>これまでの戦い</h3>${[...g.reports].reverse().slice(0, 4).map(r => reportHtml(g, r, today)).join('')}` : ''}`;
};
