import type { AppView } from '../../app/view.js';
import { ENEMIES } from '../../config.js';
import { dayLabel, esc } from '../html.js';
import { spriteSvg } from '../sprites.js';

export function statsBody(v: AppView): string {
  const c = v.career, tile = (n: number, name: string) => `<div><b>${n}</b><small>${name}</small></div>`;
  return `<div class="me stats"><section class="total"><small>これまでに与えたダメージ</small><b>${c.damage.toLocaleString('ja-JP')}</b>
      <div class="tiles">${tile(c.kills, '倒した敵')}${tile(c.mvp, 'MVP')}${tile(c.best, '最大の一撃')}${tile(c.hits, '攻撃した回数')}${tile(c.guilty, '戦犯')}${tile(c.slept, 'サボった日')}</div></section>
    <section><h2>チームの成績</h2>${c.groups.map(g => `<div class="team"><div class="row"><b>${esc(g.name)}</b><span class="left">${g.won}勝 ${g.lost}敗</span></div>
      <div class="hp"><i style="width:${g.total ? (100 * g.mine) / g.total : 0}%"></i></div><small>みんなで ${g.total.toLocaleString('ja-JP')}、うち自分が ${g.mine.toLocaleString('ja-JP')}</small>${g.worst ? `<small class="guilty">戦犯最多は${esc(g.worst)}</small>` : ''}</div>`).join('')}</section>
    <section><h2>倒した敵</h2><div class="dex">${ENEMIES.map(e => { const n = c.killsBy[e.id] ?? 0, met = c.met.includes(e.id);
      return `<div class="${n ? '' : met ? 'met' : 'unknown'}"><span>${spriteSvg(e.id, 4)}${v.wallet.seals[e.id] ? `<i class="seal-n">シール${v.wallet.seals[e.id]! > 1 ? `×${v.wallet.seals[e.id]}` : ''}</i>` : ''}</span><b>${met ? e.name : '？？？'}</b><small>${n ? `${n}回討伐` : met ? 'まだ倒していない' : 'まだ会っていない'}</small></div>`; }).join('')}</div></section>
    <section><h2>これまでの戦い</h2>${c.results.length ? c.results.map(r => `<div class="result is-${r.kind}">${spriteSvg(r.enemyId, 2)}<span><b>${esc(r.enemyName)}</b><small>${esc(r.groupName)}・${dayLabel(r.day, v.today)}</small></span>${r.mvp.includes(v.me.id) ? '<em>MVP</em>' : ''}${r.culprit.includes(v.me.id) ? '<em class="guilty">戦犯</em>' : ''}<strong>${r.kind === 'won' ? '勝ち' : '負け'}</strong></div>`).join('') : '<p class="hint">決着がつくと、ここに残ります</p>'}</section></div>`;
}
