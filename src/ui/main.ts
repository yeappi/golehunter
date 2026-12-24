import { CONFIG } from '../config.js';
import { addRecord, advance, createState, doAttack, nextQuest, todayOf, type State } from '../app/game.js';
import { clear, load, save } from '../data/store.js';
import { diffDays } from '../domain/day.js';
import { actChance, daysLeft, enemyOf, type DayEvent } from '../domain/quest.js';
import type { ActionKind } from '../domain/records.js';
import { Stage } from './battle.js';

const rng = Math.random;
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

const ACTIVITY = ['ほぼ寝てた', '座りが多め', '外出・家事', '立ち仕事・移動多め', '一日中動いた'];
const EXERCISE = ['なし', '軽め', 'ふつう', 'きつめ'];
const EVENT_TEXT = { heal10: '敵のHPが10回復した', heal20: '敵のHPが20回復した', guard: '敵が守りを固めた（2日間）', cutDay: '残り日数が1日減った' };

let now = Date.now();
const saved = load();
let state: State = advance(saved ?? createState(now, rng), now, rng);
let tab: 'log' | 'fight' | 'me' = 'log';
let busy = false;
let skip = false;
let storageOk = save(state);
let exerciseLevel = 0;

function commit(s: State) { state = s; storageOk = save(s); }
function refresh() { now = Date.now(); commit(advance(state, now, rng)); }

const stage = new Stage($<HTMLCanvasElement>('stage'));

function toast(text: string) {
  const el = $('toast'); el.textContent = text; el.classList.add('show');
  setTimeout(() => el.classList.remove('show'), 1800);
}

function record(kind: ActionKind, text: string, kg?: number) {
  if (busy) return;
  refresh();
  const r = addRecord(state, now, kind, text, kg);
  commit(r.state);
  toast(r.gained ? `🗡 +${r.gained}` : '記録した（今日の🗡は獲得済み）');
  render();
}

const eventLine = (e: DayEvent) => `${e.day.slice(5).replace('-', '/')}　${e.action ? EVENT_TEXT[e.action] : '敵は動かなかった'}`;

function renderHud() {
  const q = state.quest, today = todayOf(state, now);
  $('enemy-name').textContent = enemyOf(q).name;
  $('days').textContent = q.status === 'active' ? `あと${daysLeft(q, today)}日` : q.status === 'won' ? '討伐成功' : '討伐失敗';
  $('hp-text').textContent = `${q.hp} / ${q.maxHp}`;
  $('hp-bar').style.width = `${(100 * q.hp) / q.maxHp}%`;
  $('ap').textContent = `🗡 ${state.ap}`;
  stage.enemy = q.enemyId;
  stage.defeated = q.status === 'won';
  stage.menace = q.status === 'active' && actChance(q.usedByDay[today] ?? 0) >= 0.5;
  stage.guarded = q.status === 'active' && diffDays(q.startDay, today) < q.guardUntil;
}

function render() {
  renderHud();
  const today = todayOf(state, now);
  const done = (k: ActionKind) => state.granted.includes(`${today}:${k}`);
  const badge = (k: ActionKind) => `<span class="badge ${done(k) ? 'done' : ''}">${done(k) ? '獲得済' : `🗡${CONFIG.apPerAction[k]}`}</span>`;
  const last = (k: ActionKind) => [...state.records].reverse().find(r => r.kind === k);

  document.querySelectorAll<HTMLButtonElement>('nav button').forEach(b => b.setAttribute('aria-current', String(b.dataset.tab === tab)));
  for (const t of ['log', 'fight', 'me']) $(`tab-${t}`).hidden = t !== tab;

  $('tab-log').innerHTML = `
    <section><h2>たべたもの ${badge('meal')}</h2>
      <form id="meal-form"><input id="meal" placeholder="朝パン、昼は牛丼…" autocomplete="off"><button>記録</button></form></section>
    <section><h2>きょうの動き ${badge('activity')}</h2><div class="chips">
      ${ACTIVITY.map(a => `<button data-act="${a}" class="${last('activity')?.text === a ? 'prev' : ''}">${a}</button>`).join('')}</div></section>
    <section><h2>追加の運動 ${badge('exercise')}</h2><div class="chips">
      ${EXERCISE.map((a, i) => `<button data-level="${i}" aria-pressed="${exerciseLevel === i}">${a}</button>`).join('')}</div>
      <form id="ex-form"><input id="minutes" inputmode="numeric" placeholder="合計の分数（任意）" ${exerciseLevel === 0 ? 'disabled' : ''}><button>記録</button></form></section>
    <section><h2>体重 ${badge('weight')}</h2>
      <form id="kg-form"><input id="kg" inputmode="decimal" placeholder="kg（測った日だけ）"><button>記録</button></form></section>`;

  const active = state.quest.status === 'active';
  if (!busy) {
    const btn = $<HTMLButtonElement>('main-btn');
    btn.textContent = active ? 'ATTACK' : '次の敵へ';
    btn.disabled = active && state.ap < CONFIG.attackCost;
    btn.className = '';
    $('fight-note').textContent = active && state.ap === 0 ? '「きろく」で🗡をためよう' : '';
    $('skip').hidden = true;
  }

  const weights = state.records.filter(r => r.kind === 'weight').slice(-2);
  const delta = weights.length === 2 ? (weights[1]!.kg! - weights[0]!.kg!) : null;
  $('tab-me').innerHTML = `
    <section><h2>戦績</h2><p>討伐 ${state.wins}　失敗 ${state.losses}</p>
      <p class="sub">前回との体重差：${delta === null ? '2回測ると出ます' : `${delta > 0 ? '+' : ''}${delta.toFixed(1)}kg`}</p></section>
    <section><h2>敵のうごき</h2>${state.history.length ? `<ul>${[...state.history].reverse().slice(0, 7).map(e => `<li>${eventLine(e)}</li>`).join('')}</ul>` : '<p class="sub">日付が変わると出ます</p>'}</section>
    <section><h2>記録</h2>${state.records.length ? `<ul>${[...state.records].reverse().slice(0, 10).map(r => `<li>${r.day.slice(5).replace('-', '/')}　${esc(r.text)}</li>`).join('')}</ul>` : '<p class="sub">まだありません</p>'}</section>
    <section class="test"><h2>テスト用</h2><p class="sub">数日分の流れをすぐ試せます</p>
      <button id="next-day">日付を1日進める</button><button id="reset">最初からやり直す</button></section>
    <p class="sub">記録はこのブラウザ内だけに保存します。${storageOk ? '' : '<b>この環境では保存できず、閉じると消えます。</b>'}</p>`;

  if (state.unseen.length) {
    $('events').innerHTML = state.unseen.slice(-5).map(e => `<li>${eventLine(e)}</li>`).join('');
    $('overlay').hidden = false;
  }
}

let resolvePush: (() => void) | null = null;
async function onMain() {
  const btn = $<HTMLButtonElement>('main-btn');
  if (busy) { resolvePush?.(); return; }
  refresh();
  if (state.quest.status !== 'active') { commit(nextQuest(state, now, rng)); render(); return; }
  const before = state.quest.hp;
  const r = doAttack(state, now, rng);
  if (!r) { render(); return; }
  commit(r.state);            // 演出の前に確定して保存
  busy = true; skip = false;
  btn.disabled = true; btn.textContent = '…'; $('skip').hidden = false;
  $('ap').textContent = `🗡 ${r.state.ap}`;
  stage.defeated = false;
  const showHp = (hp: number) => { $('hp-text').textContent = `${hp} / ${state.quest.maxHp}`; $('hp-bar').style.width = `${(100 * hp) / state.quest.maxHp}%`; };
  showHp(before);
  await stage.play(r.result, () => new Promise<void>(done => {
    btn.disabled = false; btn.textContent = 'PUSH'; btn.className = 'push';
    const finish = () => { clearTimeout(timer); resolvePush = null; btn.disabled = true; btn.textContent = '…'; btn.className = ''; done(); };
    const timer = setTimeout(finish, 2500);
    resolvePush = finish;
  }), () => skip, dealt => showHp(Math.max(0, before - dealt)));
  busy = false;
  render();
}

$('main-btn').addEventListener('click', onMain);
$('skip').addEventListener('click', () => { skip = true; resolvePush?.(); });
$('close-events').addEventListener('click', () => { commit({ ...state, unseen: [] }); $('overlay').hidden = true; });
$('start').addEventListener('click', () => { $('intro').hidden = true; });
$('intro').hidden = saved !== null;

document.querySelectorAll<HTMLButtonElement>('nav button').forEach(b => b.addEventListener('click', () => {
  if (busy) return;
  tab = b.dataset.tab as typeof tab; refresh(); render();
}));

document.addEventListener('submit', e => {
  e.preventDefault();
  const id = (e.target as HTMLFormElement).id;
  if (id === 'meal-form') { const v = $<HTMLInputElement>('meal').value.trim(); if (v) record('meal', v); }
  if (id === 'ex-form') {
    const m = Number($<HTMLInputElement>('minutes').value);
    record('exercise', `運動：${EXERCISE[exerciseLevel]}${exerciseLevel && m > 0 ? ` ${m}分` : ''}`);
  }
  if (id === 'kg-form') {
    const v = Number($<HTMLInputElement>('kg').value);
    if (v >= 20 && v <= 300) record('weight', `体重 ${v}kg`, v); else toast('体重は20〜300で入力してね');
  }
});

document.addEventListener('click', e => {
  const el = (e.target as HTMLElement).closest('button'); if (!el) return;
  if (el.dataset.act) record('activity', el.dataset.act);
  if (el.dataset.level) { exerciseLevel = Number(el.dataset.level); render(); }
  if (el.id === 'next-day') { commit({ ...state, dayOffset: state.dayOffset + 1 }); refresh(); tab = 'fight'; render(); }
  if (el.id === 'reset') {
    if (el.textContent !== 'もう一度押すと消えます') { el.textContent = 'もう一度押すと消えます'; return; }
    clear(); now = Date.now(); commit(createState(now, rng)); tab = 'log'; render(); $('intro').hidden = false; $('overlay').hidden = true;
  }
});
document.addEventListener('visibilitychange', () => { if (!document.hidden && !busy) { refresh(); render(); } });

render();
