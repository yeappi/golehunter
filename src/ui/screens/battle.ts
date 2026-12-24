import type { GroupView, ReportView } from '../../app/view.js';
import { avatar, dayLabel, esc, icon, sword, time } from '../html.js';

export const turnText = (r: ReportView) => {
  if (r.turn?.drugged) return '眠り薬が効いて、敵は動かなかった';
  const t = r.turn, who = esc(r.sleepers), during = who ? `${who}が寝てる間に、` : '';
  switch (t?.action) {
    case 'heal10': case 'heal20': return `${during}敵のHPが${t.amount}回復した`;
    case 'guard': return `${during}敵が守りを固めた（${t.amount}日間）`;
    case 'cutDay': return `${during}残り日数が1日減った`;
    default: return `${who ? `${who}が寝てたけど、` : ''}敵は動かなかった`;
  }
};

/** 画面の枠。canvas を使い回すため、枠は1回だけ作り、中身は battleParts で更新する */
const LAMPS = 12;
export const battleFrame = `<div class="battle"><div class="stage"><canvas id="stage" aria-label="戦闘画面"></canvas><div id="allies"></div></div>
  <div class="foe" id="foe"></div>
  <div class="pad"><div class="stock" id="stock"></div>
    <div class="base" id="base">${Array.from({ length: LAMPS }, (_, i) => `<i class="lamp" style="--a:${i * (360 / LAMPS)}deg;--n:${i / LAMPS}"></i>`).join('')}<span class="wave"></span>
      <button id="attack" data-do="attack"><span class="cap"><span id="face"></span></span></button></div>
    <div class="side"><button id="bag" data-do="bag"><span class="pk">${icon.bag}<em id="bag-n"></em></span>アイテム</button><button id="skip" data-do="skip" hidden>スキップ</button></div></div>
  <p class="hint pad-hint">長押しで連続攻撃。残りは3:50に自動で使う（威力は半分）</p>
  <div id="team"></div><div id="log"></div></div>`;

export type PadState = 'ready' | 'empty' | 'run' | 'rush' | 'push' | 'next';
const FACE: Record<PadState, string> = { ready: 'ATTACK', empty: '記録する', run: '', rush: '連撃', push: 'PUSH', next: '次の敵へ' };
const ACTION: Record<PadState, string> = { ready: 'attack', empty: 'record', run: '', rush: '', push: 'push', next: 'next' };

/** ボタンの状態はここだけで決める。ランプの数が残りの力 */
export function setPad(state: PadState, ap: number) {
  const base = document.getElementById('base')!, btn = document.getElementById('attack') as HTMLButtonElement;
  base.className = `base is-${state}`;
  btn.disabled = state === 'run'; btn.dataset.do = ACTION[state];
  btn.setAttribute('aria-label', state === 'run' ? '攻撃中' : FACE[state]);
  document.getElementById('face')!.textContent = FACE[state];
  base.querySelectorAll('.lamp').forEach((l, i) => l.classList.toggle('on', i < ap));
  document.getElementById('stock')!.innerHTML = `<b>${ap}</b><small>のこりの力</small>`;
}
/** 押した瞬間の手ごたえ */
export function hitPad(strong: boolean) {
  const base = document.getElementById('base')!;
  base.classList.remove('hit'); void base.offsetWidth; base.classList.add('hit');
  try { navigator.vibrate?.(strong ? [18, 30, 40] : 22); } catch { /* 振動できない端末 */ }
}

export const alliesHtml = (g: GroupView, open: boolean) => {
  const shown = open ? g.members : g.members.slice(0, 4), rest = g.members.length - shown.length;
  return shown.map(m => `<div data-user="${m.id}" class="${m.active ? '' : 'asleep'}">${avatar(m, m.active ? '' : 'zzz')}<b>${esc(m.name)}</b>${sword(m.ap)}<span class="dmg">${m.damageToday}</span></div>`).join('')
    + (rest > 0 || open && g.members.length > 4 ? `<button data-do="allies">${open ? 'たたむ' : `ほか${rest}人`}</button>` : '');
};

export const foeHtml = (g: GroupView, hp: number) => {
  const q = g.quest; if (!q) return '';
  const tags = q.status === 'active' ? [q.guarded && '防御アップ中', q.asleep && '今夜は動かない', q.whetted && '次の一撃が会心'].filter(Boolean) : [];
  return `${tags.length ? `<div class="tags">${tags.map(t => `<span>${t}</span>`).join('')}</div>` : ''}<div class="row"><b>${esc(q.enemyName)}</b><span class="left">${q.status === 'active' ? `あと${q.daysLeft}日` : q.status === 'won' ? '討伐成功' : '討伐失敗'}</span></div>
    <div class="hp" role="progressbar" aria-label="敵のHP" aria-valuemin="0" aria-valuemax="${q.maxHp}" aria-valuenow="${hp}"><i style="width:${(100 * hp) / q.maxHp}%"></i></div><div class="row"><small>HP ${hp} / ${q.maxHp}</small></div>`;
};

export function reportHtml(g: GroupView, r: ReportView, today: string): string {
  const name = (id: string) => esc(g.members.find(m => m.id === id)?.name ?? '？');
  const rows = g.members.map(m => ({ m, d: r.damage[m.id] ?? 0 })).sort((a, b) => b.d - a.d);
  const title = r.kind === 'day' ? `${dayLabel(r.day, today)}の戦い` : r.kind === 'won' ? '討伐成功' : '討伐失敗';
  return `<section class="report is-${r.kind}"><h3>${title}</h3>${r.kind === 'day' ? `<p>${turnText(r)}</p>` : r.kind === 'lost' ? `<p>時間切れ。溜めた力は消えました。${r.slept && !r.culprit.length ? '戦犯なし。全員よくやった。' : ''}</p>` : ''}
    <ol>${rows.map(({ m, d }) => `<li class="${r.mvp.includes(m.id) ? 'mvp' : ''}">${avatar(m)}<span>${name(m.id)}</span>${r.mvp.includes(m.id) ? '<em>MVP</em>' : ''}${r.culprit.includes(m.id) ? `<small>${r.slept?.[m.id]}日サボり</small><em class="guilty">戦犯</em>` : ''}<b>${d || '—'}</b></li>`).join('')}</ol></section>`;
}

export const logHtml = (g: GroupView, today: string) => {
  const attacks = [...g.attacks].reverse().slice(0, 12);
  return `<h3>攻撃の記録</h3>${attacks.length ? `<ul>${attacks.map(a => { const m = g.members.find(x => x.id === a.userId);
    return `<li>${m ? avatar(m) : ''}<span>${esc(m?.name ?? '？')}${a.auto ? '<small>自動</small>' : ''}</span><b class="t${a.tier}">${a.total}</b><time>${a.day === today ? '' : dayLabel(a.day, today) + ' '}${time(a.at)}</time></li>`; }).join('')}</ul>` : '<p class="hint">まだ誰も攻撃していません</p>'}
    ${g.reports.length ? `<h3>これまでの戦い</h3>${[...g.reports].reverse().slice(0, 4).map(r => reportHtml(g, r, today)).join('')}` : ''}`;
};
