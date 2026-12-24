import type { GroupView, MemberView, QuestView, ReportView } from '../../app/view.js';
import { CONFIG } from '../../config.js';
import { avatar, dayLabel, esc, icon } from '../html.js';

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

/** 画面の枠。canvas とゲージの動きを保つため、枠は1回だけ作る */
const LAMPS = 12;
export const battleFrame = `<div class="battle"><div class="stage"><canvas id="stage" aria-label="戦闘画面"></canvas>
    <div class="foe"><div class="row"><b id="foe-name"></b><div id="stockbar"></div></div><div id="foe-hp" role="progressbar" aria-label="敵の体力" aria-valuemin="0"><i class="gh"></i><i class="fl"></i></div><div id="foe-tags"></div></div>
    <div id="allies" aria-label="今日攻撃した人"></div><div id="allies-more" hidden></div></div>
  <div id="strong"></div>
  <div class="pad"><div class="stock" id="stock"></div>
    <div class="base" id="base">${Array.from({ length: LAMPS }, (_, i) => `<i class="lamp" style="--a:${i * (360 / LAMPS)}deg;--n:${i / LAMPS}"></i>`).join('')}<span class="wave"></span>
      <button id="attack" data-do="attack"><span class="cap"><span id="face"></span></span></button></div>
    <div class="side"><button id="bag" data-do="bag"><span class="pk">${icon.bag}<em id="bag-n"></em></span>アイテム</button><button id="skip" data-do="skip" hidden>スキップ</button></div>
    <p class="pad-hint">長押しで連続攻撃。残りは3:50に自動で使う（威力は半分）</p></div></div>`;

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

/** 今日攻撃した人だけ。自分が一番上で、あとは今日のダメージが多い順。seen にいない人は滑り込んで出る */
export function alliesHtml(g: GroupView, me: string, seen: Set<string>): string {
  return g.members.filter(m => m.damageToday).sort((a, b) => Number(b.id === me) - Number(a.id === me) || b.damageToday - a.damageToday)
    .map(m => `<div class="${m.id === me ? 'mine' : ''} ${seen.has(m.id) ? '' : 'come'}" data-user="${m.id}">${avatar(m)}<b>${esc(m.name)}</b><span class="dmg">${m.damageToday}</span></div>`).join('');
}

// ---- 敵の体力。上に色のストック、下に今の色のゲージ1本。最後は必ず赤 ----
const HP_COLORS = [['#e2493a', '#8f1c13'], ['#dfb03f', '#9a6a10'], ['#5fae74', '#22663a'], ['#5590c9', '#1f4f8a'], ['#ece4de', '#a49a94']];
const tint = (n: number) => `--a:${HP_COLORS[n - 1]![0]};--b:${HP_COLORS[n - 1]![1]}${n === 5 ? ';--g:#e2493a' : ''}`;
let gauge = { quest: '', now: 0, turn: 0 };
/** onBreak は、ゲージが1本なくなった時に呼ばれる */
export function setFoe(q: QuestView, hp: number, onBreak: () => void) {
  const bar = document.getElementById('foe-hp')!, stock = document.getElementById('stockbar')!, one = q.maxHp / q.parts;
  const now = Math.min(q.parts, Math.max(1, Math.ceil(hp / one))), part = () => hp <= 0 ? 0 : Math.min(1, (hp - (gauge.now - 1) * one) / one);
  const pips = () => [...stock.children].forEach((e, i) => { e.className = hp <= 0 || i >= gauge.now ? 'gone' : i === gauge.now - 1 ? 'now' : ''; });
  const show = () => { bar.style.cssText = `${tint(gauge.now)};--p:${part()}`; pips(); };
  document.getElementById('foe-name')!.textContent = q.enemyName;
  bar.setAttribute('aria-valuemax', String(q.maxHp)); bar.setAttribute('aria-valuenow', String(hp));
  const tags = q.status === 'active' ? [q.guarded && '防御アップ中', q.asleep && '今夜は動かない', q.whetted && '次の一撃が会心'].filter(Boolean) : [];
  document.getElementById('foe-tags')!.innerHTML = tags.map(t => `<span>${t}</span>`).join('');
  const key = `${q.id}:${q.enemyId}`, my = ++gauge.turn;
  if (gauge.quest !== key || stock.children.length !== q.parts || now > gauge.now) {
    gauge = { quest: key, now, turn: my }; bar.classList.remove('swap');
    stock.innerHTML = Array.from({ length: q.parts }, (_, i) => `<i style="${tint(i + 1)}"></i>`).join(''); show(); return;
  }
  if (now === gauge.now) { bar.classList.remove('swap'); show(); return; }
  bar.style.setProperty('--p', '0');                // 今の色を空にしてから、次の色を満タンで出し、はみ出した分を引く
  const gone = stock.children[gauge.now - 1]; gauge.now = now;
  setTimeout(() => { if (my !== gauge.turn) { return; } bar.classList.add('swap'); bar.style.cssText = `${tint(now)};--p:1`; void bar.offsetWidth; pips(); gone?.classList.add('snap'); onBreak(); setTimeout(() => { if (my === gauge.turn) { bar.classList.remove('swap'); show(); } }, 170); }, 200);
}

/** 承認を待つ強攻撃。戦場のすぐ下に出す */
export function strongHtml(g: GroupView, me: MemberView): string {
  const s = g.strong; if (!s) return '';
  const rank = (m: MemberView) => s.ok.includes(m.id) ? 0 : m.active ? 1 : 2, others = g.members.filter(m => m.id !== s.userId).sort((a, b) => rank(a) - rank(b));
  const button = s.mine ? '<button data-do="strong-call">呼ぶ</button>' : !s.todo ? '<button disabled>承認ずみ</button>' : me.active ? `<button class="hot" data-do="approve" data-id="${s.id}">承認</button>` : '<button class="hot" data-do="record">記録して承認</button>';
  return `<div class="sh"><b>${esc(g.members.find(m => m.id === s.userId)?.name ?? '？')}の強攻撃</b><small>約${(CONFIG.strong.min + CONFIG.strong.max) / 2}ダメージ・3:50まで</small></div>
    <div class="srow"><span class="need">あと<b>${s.left}</b>人</span><div class="faces">${others.map(m => `<span class="${s.ok.includes(m.id) ? 'yes-in' : ''}">${avatar(m, m.active ? '' : 'zzz')}<small>${s.ok.includes(m.id) ? '承認' : m.active ? '待ち' : 'まだ寝てる'}</small></span>`).join('')}</div>${button}</div>`;
}

export function reportHtml(g: GroupView, r: ReportView, today: string): string {
  const name = (id: string) => esc(g.members.find(m => m.id === id)?.name ?? '？');
  const rows = g.members.map(m => ({ m, d: r.damage[m.id] ?? 0 })).sort((a, b) => b.d - a.d);
  const title = r.kind === 'day' ? `${dayLabel(r.day, today)}の戦い` : r.kind === 'won' ? '討伐成功' : '討伐失敗';
  return `<section class="report is-${r.kind}"><h3>${title}</h3>${r.kind === 'day' ? `<p>${turnText(r)}</p>` : r.kind === 'lost' ? `<p>時間切れ。溜めた力は消えました。${r.slept && !r.culprit.length ? '戦犯なし。全員よくやった。' : ''}</p>` : ''}
    <ol>${rows.map(({ m, d }) => `<li class="${r.mvp.includes(m.id) ? 'mvp' : ''}">${avatar(m)}<span>${name(m.id)}</span>${r.mvp.includes(m.id) ? '<em>MVP</em>' : ''}${r.culprit.includes(m.id) ? `<small>${r.slept?.[m.id]}日サボり</small><em class="guilty">戦犯</em>` : ''}<b>${d || '—'}</b></li>`).join('')}</ol></section>`;
}
