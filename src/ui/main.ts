import type { Command, Result } from '../app/commands.js';
import type { AppView, GroupView } from '../app/view.js';
import { CONFIG, HUNGER_FOODS, POKES, TABS, TASKS, type PageId, type TabId } from '../config.js';
import type { RecordInput } from '../domain/records.js';
import { LocalBackend } from '../data/local/backend.js';
import type { Backend, TestTools } from '../data/backend.js';
import { risesOf } from '../domain/cards.js';
import { Stage } from './battle.js';
import { playReveal } from './reveal.js';
import { toggleSound, wake } from './sound.js';
import { esc, lineup, sword } from './html.js';
import { alliesHtml, battleFrame, foeHtml, hitPad, logHtml, reportHtml, setPad } from './screens/battle.js';
import { chatBody, chatDock } from './screens/chat.js';
import { meBody } from './screens/me.js';
import { levelName, mealFormHtml, mealHtml, questHeadHtml, rankOf, recordedLevel, slideHtml, slideInput, startLevel, subHtml, tasksFrame, weightHtml, type SlideKind } from './screens/tasks.js';
import { questList } from './screens/lists.js';
import { noticeBody } from './screens/notice.js';
import { statsBody } from './screens/stats.js';
import { historyBody, membersBody, teamBody } from './screens/team.js';
import { headHtml, navHtml, pageHeadHtml, railHtml, stripHtml } from './screens/shell.js';

const storage = (() => { try { return window.localStorage; } catch { return null; } })();
const backend: Backend & TestTools = new LocalBackend(storage);

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

let view: AppView = await backend.view();
// ---- いる場所 ----
// 端末の「戻る」とそろえるため、履歴に場所を積む。depth はいまの深さ（0 が下タブの画面）
interface Place { tab: TabId; room: string | null; page: PageId | null; depth: number }
const placeInHistory = (): Place => {
  const p = history.state as Place | null, root: Place = { tab: 'battle', room: null, page: null, depth: 0 };
  if (!p || !TABS.some(t => t.id === p.tab)) return root;
  return p.room && !view.groups.some(g => g.id === p.room) ? { ...root, tab: p.tab, depth: p.depth } : p;
};
let { tab, room, page, depth } = placeInHistory();   // room: 中に入っているグループ。null は討伐なら一覧、チャットなら通知
const here = (): Place => ({ tab, room, page, depth });
history.replaceState(here(), '');
let openId: string | null = null;
let sub: 'quest' | 'monster' = 'quest';           // 討伐の中の切り替え
let mealOpen = false;
const picked = new Map<SlideKind, number>();     // 動かしたけれど、まだ記録していないつまみの位置
let allOpen = false;
let noticeSince = view.noticeReadAt;             // 通知を開いた時点の既読。これより新しいものを光らせる
const drafts = new Map<string, string>();
let bodyKey = '';

const group = () => view.groups.find(g => g.id === room)!;   // 中に入っている時だけ使う
const myAp = () => group().members.find(m => m.id === view.me.id)!.ap;
const draft = (k: string) => drafts.get(k) ?? '';

// ---- 送信 ----
async function send(cmd: Command extends infer C ? C extends { id: string } ? Omit<C, 'id'> : never : never): Promise<Result | null> {
  const id = globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`;
  const r = await backend.send({ ...cmd, id } as Command);
  view = r.view;
  if (r.ok) return r.result;
  toast(esc(r.reason));
  return null;
}
let toastTimer = 0;
function toast(html: string) {
  const el = $('toast'); el.innerHTML = html; el.classList.add('show');
  clearTimeout(toastTimer); toastTimer = window.setTimeout(() => el.classList.remove('show'), 1900);
}

// ---- 描画 ----
/** 変わった時だけ書き換える（選択中の文字やフォーカスを保つ） */
const painted = new WeakMap<HTMLElement, string>();
function put(el: HTMLElement, html: string) { if (painted.get(el) !== html) { painted.set(el, html); el.innerHTML = html; } }
function render(toEnd = false) {
  const g = room ? group() : null, body = $('body');
  const key = `${tab}:${room ?? ''}`, moved = key !== bodyKey;
  const fighting = tab === 'battle' && g;
  bodyKey = key;
  const listing = tab === 'battle' && !g;
  $('head').classList.toggle('is-subs', listing); put($('head'), listing ? subHtml(view, sub) : headHtml(tab, g));
  put($('nav'), navHtml(view, tab));
  $('rail').hidden = tab !== 'chat'; if (tab === 'chat') put($('rail'), railHtml(view, room));
  if (!fighting) { stage?.stop(); stage = null; }

  if (fighting) { if (moved) { painted.delete(body); put(body, battleFrame); } renderBattle(moved); }
  else if (tab === 'battle') renderBoard(body);
  else if (tab === 'chat') put(body, g ? teamBody(view, g) : noticeBody(view, noticeSince));
  else if (tab === 'stats') put(body, statsBody(view));
  else put(body, meBody(view, openId, testNote()));
  if (moved) body.scrollTop = 0;
  renderPage(tab === 'chat' ? g : null, toEnd);
}
/** 討伐の一覧。クエスト（今日のタスク）とモンスターを切り替える */
function renderBoard(body: HTMLElement) {
  if (!body.querySelector('#board')) { painted.delete(body); body.innerHTML = '<div id="board"></div>'; }
  const board = $('board');
  if (sub === 'monster') { put(board, questList(view)); return; }
  if (!board.querySelector('.tasks')) { painted.delete(board); board.innerHTML = tasksFrame; }
  put($('q-head'), questHeadHtml(view));
  for (const t of TASKS) {
    const el = $(`task-${t.id}`);
    if (t.id === 'activity' || t.id === 'exercise') { put(el, slideHtml(view, t.id, t.name)); syncSlide(t.id); }
    else put(el, t.id === 'weight' ? weightHtml(view) : mealHtml(view, t.id, t.id === 'meal' ? 0 : t.id === 'meal2' ? 1 : 2, t.name, mealOpen));
  }
  put($('meal-form'), mealFormHtml(view, mealOpen));
  board.querySelectorAll<HTMLInputElement>('[data-draft]').forEach(el => { const v = draft(el.dataset.draft!); if (el.value !== v) el.value = v; });
}
const levelOf = (kind: SlideKind) => picked.get(kind) ?? startLevel(view, kind);
/** つまみは描き替えずに値だけ合わせる（動かしている指が外れないように） */
function syncSlide(kind: SlideKind) {
  const input = $<HTMLInputElement>(`slide-${kind}`), level = levelOf(kind), done = recordedLevel(view, kind);
  if (input.value !== String(level)) input.value = String(level);
  input.setAttribute('aria-valuetext', levelName(kind, level));
  $(`v-${kind}`).textContent = done !== null && done !== level ? `${levelName(kind, level)}に直す` : levelName(kind, level);
  input.parentElement!.querySelector<HTMLButtonElement>('.tap')!.disabled = done === level;
}
/** チームの入口に重ねて出す全画面 */
let pageKey = '';
function renderPage(g: GroupView | null, toEnd: boolean) {
  const layer = $('page'), body = $('page-body'), key = g && page ? `${g.id}:${page}` : '', moved = key !== pageKey;
  pageKey = key;
  $('mid').inert = $('nav').inert = !!key;
  if (moved) { layer.hidden = !key; layer.style.transform = ''; layer.className = key ? 'enter' : ''; }
  if (!g || !page) return;
  const atEnd = body.scrollHeight - body.scrollTop - body.clientHeight < 60;
  put($('page-head'), pageHeadHtml(page, g));
  put($('strip'), page === 'talk' ? stripHtml(g) : '');
  if (moved) { painted.delete($('dock')); put($('dock'), page === 'talk' ? chatDock(draft(`message:${room}`)) : ''); }
  put(body, page === 'talk' ? chatBody(g, view.me.id, view.today, openId) : page === 'log' ? chatBody(g, view.me.id, view.today, null, false)
    : page === 'members' ? membersBody(view, g) : historyBody(view, g));
  if (page === 'talk' && (moved || atEnd || toEnd)) body.scrollTop = body.scrollHeight;
  else if (moved) body.scrollTop = 0;
}

let leaving = false;                             // 自分で履歴を戻している最中。その popstate では画面を動かさない
async function show(to: Omit<Place, 'depth'>) {
  if (to.tab !== tab) { mealOpen = false; picked.clear(); }
  if (to.tab === 'chat' && !to.room) noticeSince = view.noticeReadAt;
  ({ tab, room, page } = to); openId = null; allOpen = false;
  render();
  await markRead();
}
/** 下タブの画面へ。積んだ履歴はたたむ */
async function go(next: TabId) {
  if (busy) return;
  const back = depth; depth = 0;
  const done = show({ tab: next, room: null, page: null });
  if (back) { leaving = true; history.go(-back); } else history.replaceState(here(), '');
  await done;
}
/** 1つ奥へ入る。swap なら、いまの場所と入れ替える */
async function enter(next: TabId, id: string, into: PageId | null = null, swap = false) {
  if (busy) return;
  if (!swap) depth++;
  const done = show({ tab: next, room: id, page: into });
  history[swap ? 'replaceState' : 'pushState'](here(), '');
  await done;
}
window.addEventListener('popstate', () => {
  if (leaving) { leaving = false; history.replaceState(here(), ''); return; }
  if (busy) { history.pushState(here(), ''); return; }
  const to = placeInHistory(); depth = to.depth;
  void show(to);
});

/** 全画面を右へ流してから戻る */
let closing = false;
function closePage() {
  if (closing) return;
  closing = true;
  (document.activeElement as HTMLElement | null)?.blur?.();
  const layer = $('page'); layer.className = 'glide'; layer.style.transform = 'translateX(100%)';
  setTimeout(() => { closing = false; history.back(); }, 190);
}
/** 右へスワイプすると、指についてきて戻る。縦のスクロールはブラウザに任せる（touch-action: pan-y） */
{
  const layer = $('page');
  let from: { id: number; x: number; y: number; at: number } | null = null, pulling = false;
  const drop = (close: boolean) => { from = null; if (!pulling) return; pulling = false; if (close) closePage(); else { layer.className = 'glide'; layer.style.transform = ''; } };
  layer.addEventListener('pointerdown', e => { if (e.pointerType === 'touch' && e.isPrimary && !closing && (e.target as HTMLElement).tagName !== 'INPUT') from = { id: e.pointerId, x: e.clientX, y: e.clientY, at: e.timeStamp }; });
  layer.addEventListener('pointermove', e => {
    if (!from || e.pointerId !== from.id) return;
    const dx = e.clientX - from.x, dy = Math.abs(e.clientY - from.y);
    if (!pulling) { if (dx < -12 || dy > 14 && dy > dx) { from = null; return; } if (dx < 12) return; pulling = true; layer.className = ''; layer.setPointerCapture(e.pointerId); }
    layer.style.transform = `translateX(${Math.max(0, dx)}px)`;
  });
  layer.addEventListener('pointerup', e => { if (!from) return; const dx = e.clientX - from.x; drop(dx > layer.clientWidth * 0.35 || dx > 50 && dx / (e.timeStamp - from.at) > 0.5); });
  layer.addEventListener('pointercancel', () => drop(false));
}
async function markRead() {
  if (document.hidden) return;
  if (room && tab === 'battle') return openBattle();
  if (tab !== 'chat') return;
  if (room) {
    const u = group().unread;
    if (page === 'talk' ? !u.chat && !u.moved : page !== 'log' || !u.moved) return;
    await send({ type: 'tab.read', groupId: room, tab: page === 'talk' ? 'chat' : 'log' });
  } else { if (!view.noticeUnread) return; await send({ type: 'notice.read' }); }
  render();
}

// ---- 討伐 ----
let stage: Stage | null = null;
let busy = false, skip = false;
let resolvePush: (() => void) | null = null;

function renderBattle(fresh: boolean) {
  const g = group(), q = g.quest; if (!q) return;
  if (fresh || !stage) {
    stage?.stop(); stage = new Stage($<HTMLCanvasElement>('stage')); stage.start();
    stage.onAura = a => { const base = document.getElementById('base'); if (base) base.dataset.aura = a === null ? '' : String(a); };
  }
  $('allies').innerHTML = alliesHtml(g, allOpen);
  if (busy) return;
  const mine = g.members.find(m => m.id === view.me.id)!;
  stage.fighters = [mine, ...g.members.filter(m => m !== mine)];
  stage.enemy = q.enemyId; stage.defeated = q.status === 'won'; stage.menace = q.menace; stage.guarded = q.guarded;
  $('foe').innerHTML = foeHtml(g, q.hp);
  put($('team'), lineup(g.members)); put($('log'), logHtml(g, view.today));
  setPad(q.status !== 'active' ? 'next' : mine.ap < CONFIG.attackCost ? 'empty' : 'ready', mine.ap);
  $('skip').hidden = true;
}
function lock() { busy = true; skip = false; setPad('run', myAp()); $('skip').hidden = false; }
function showHp(hp: number) { $('foe').innerHTML = foeHtml(group(), hp); }

/** 開いた時に、留守中の仲間の攻撃を流してから結果を見せる */
async function openBattle() {
  const g = group(), since = g.battleReadAt;
  const missed = g.attacks.filter(a => a.at > since && a.userId !== view.me.id);
  const reports = g.reports.filter(r => r.at > since);
  if (!missed.length && !reports.length) return;
  await send({ type: 'tab.read', groupId: g.id, tab: 'battle' });
  const shown = missed.slice(-6);
  if (shown.length && g.quest && stage) {
    let hp = Math.min(g.quest.maxHp, g.quest.hp + shown.reduce((s, a) => s + a.total, 0));
    const actor = stage;
    actor.defeated = false; showHp(hp); lock();
    for (const a of shown) { await actor.replay(a.userId, a, () => skip); showHp(hp = Math.max(g.quest.hp, hp - a.total)); }
    busy = false;
  }
  render();
  if (reports.length) modal(`<h2>留守のあいだに</h2>${reports.slice(-3).reverse().map(r => reportHtml(g, r, view.today)).join('')}<button data-do="close" class="hot">OK</button>`);
}

async function strike() {
  if (busy || !stage) return;
  const g = group();
  busy = true;                                   // 連打で2回送らない
  hitPad(false);
  const r = await send({ type: 'quest.attack', groupId: g.id });
  if (r?.type !== 'attack') { busy = false; render(); return; }
  const actor = stage, { attack, hpBefore } = r; // 結果はもう確定して保存済み。以下は見せ方だけ
  lock(); showHp(hpBefore); $('allies').innerHTML = alliesHtml(group(), allOpen);
  await actor.play(view.me.id, attack, () => new Promise<void>(done => {
    setPad('push', myAp());
    const finish = () => { clearTimeout(timer); resolvePush = null; setPad('run', myAp()); done(); };
    const timer = window.setTimeout(finish, 2500);
    resolvePush = finish;
  }), () => skip, dealt => showHp(Math.max(0, hpBefore - dealt)));
  const won = group().reports.find(x => x.kind === 'won' && x.questId === attack.questId);
  await send({ type: 'tab.read', groupId: g.id, tab: 'battle' });
  busy = false;
  render();
  if (won) modal(`${reportHtml(g, won, view.today)}<button data-do="close" class="hot">OK</button>`);
}

// ---- 重ねて出す画面 ----
let lastFocus: HTMLElement | null = null;
function modal(html: string) { lastFocus = document.activeElement as HTMLElement; $('sheet').innerHTML = html; $<HTMLDialogElement>('modal').showModal(); }
function closeModal() { $<HTMLDialogElement>('modal').close(); lastFocus?.focus?.(); }
const testNote = () => `仲間は仮のキャラで、記録と会話はこのブラウザの中だけにあります。${backend.persistent ? '' : '<b>この環境では保存できず、閉じると消えます。</b>'}`;
const nameForm = (value: string, label: string) => `<form data-form="name" class="line"><label class="sr" for="name">なまえ</label><input id="name" value="${esc(value)}" placeholder="なまえ" maxlength="${CONFIG.limits.name}"><button class="hot">${label}</button></form>`;

// ---- 操作 ----
async function record(input: RecordInput, clear?: string) {
  if (busy) return;
  busy = true; wake();                           // 開封が終わるまで、画面の描き替えと移動を止める
  const app = $('app'), was = view;
  try {
    const r = await send({ type: 'record.add', input });
    if (r?.type !== 'ap') return;
    if (clear) { drafts.delete(clear); (document.activeElement as HTMLElement | null)?.blur?.(); }
    if (input.kind === 'meal') mealOpen = false;
    if (input.kind === 'activity' || input.kind === 'exercise') picked.delete(input.kind);
    if (!r.drawn) { toast('記録した'); return; }
    // 今回引いたカードを、前の画面データとの差から見つける
    const card = view.cards.find(c => c.got !== null && was.cards.find(x => x.id === c.id)?.got === null), el = card && document.querySelector<HTMLElement>(`#task-${card.id} .card`);
    if (!card || !el) return;
    app.inert = true; put($('meal-form'), mealFormHtml(view, mealOpen)); $('body').scrollTop = 0;   // 剣の行き先を画面に出しておく
    const rank = rankOf(card.expect), counts = [...document.querySelectorAll<HTMLElement>('.foes .sword')], now = counts.map(c => Number(c.textContent));
    await playReveal({ card: el, name: TASKS.find(t => t.id === card.id)!.name, expect: card.expect, rank, gained: r.gained, steps: risesOf(rank, r.gained, Math.random), targets: counts,
      onLand: (t, n) => { counts[t]!.lastChild!.textContent = String(now[t]! += n); counts[t]!.animate([{ scale: 1.7, color: '#fff' }, { scale: 1 }], { duration: 170 }); } });
  } finally { app.inert = false; busy = false; painted.delete($('q-head')); render(); }
}
/** 「記録する」から来た時は、クエストを開く */
async function toTasks() { sub = 'quest'; await go('battle'); }

const actions: Record<string, (value: string, id: string, el: HTMLElement) => unknown> = {
  tab: v => go(v as TabId),
  // チャットの左端は、チーム同士なら入れ替えるだけ。履歴を積み上げない
  enter: (v, id) => id ? enter(v as TabId, id, null, v === 'chat' && tab === 'chat' && !!room) : go(v as TabId),
  page: v => room && enter('chat', room, v as PageId),
  talk: async (_, id) => { await enter('chat', id); await enter('chat', id, 'talk'); },
  back: () => { if (!busy) history.back(); },
  'close-page': closePage,
  record: toTasks,
  sound: () => { toggleSound(); render(); },
  sub: v => { sub = v as typeof sub; render(); $('body').scrollTop = 0; },
  task: async v => { if (!sending.has('task')) { sending.add('task'); try { await record(slideInput(v as SlideKind, levelOf(v as SlideKind))); } finally { sending.delete('task'); } } },
  'meal-skip': async () => { if (!sending.has('meal')) { sending.add('meal'); try { await record({ kind: 'meal', text: '食べてない' }); } finally { sending.delete('meal'); } } },
  'meal-open': () => { mealOpen = !mealOpen; render(); document.getElementById('meal')?.focus({ preventScroll: true }); $('meal-form').scrollIntoView({ block: 'nearest' }); },
  open: (_, id) => { openId = openId === id ? null : id; render(); },
  react: async (reaction, messageId) => { await send({ type: 'message.react', messageId, reaction }); openId = null; render(); },
  like: async (_, recordId) => { const r = await send({ type: 'like.toggle', recordId }); render(); if (r?.type === 'ap' && r.gained) toast(`${sword(r.gained, '+')} いいねの分`); },
  poke: (_, to) => {
    const g = group(), said = g.pokes.filter(p => p.today && p.from === view.me.id && p.to === to).map(p => p.line);
    modal(`<h2>${esc(g.members.find(m => m.id === to)!.name)}を煽る</h2><div class="pokes">${POKES.map((t, i) => `<button data-do="poke-send" data-id="${to}" data-value="${i}" ${said.includes(i) ? 'disabled' : ''}>${t}</button>`).join('')}</div><p class="hint">相手の通知に届いて、会話にも流れます。</p><button data-do="close">やめる</button>`);
  },
  'poke-send': async (line, to) => { closeModal(); if (room && await send({ type: 'member.poke', groupId: room, to, line: Number(line) })) { render(true); if (page !== 'talk') toast(`${esc(group().members.find(m => m.id === to)!.name)}に「${POKES[Number(line)]}」を送った`); } },
  report: (groupId, id) => {
    const g = view.groups.find(x => x.id === groupId), r = g?.reports.find(x => x.id === id);
    if (g && r) modal(`<h2>${esc(r.enemyName)}</h2>${reportHtml(g, r, view.today)}<button data-do="close" class="hot">閉じる</button>`);
  },
  share: async (v, recordId) => { await send({ type: 'record.share', recordId, shared: v === '1' }); openId = null; render(); },
  delete: async (_, recordId, el) => {
    if (el.dataset.sure !== '1') { el.dataset.sure = '1'; el.textContent = 'もう一度押すと消えます'; return; }
    await send({ type: 'record.delete', recordId }); openId = null; render();
  },
  attack: strike,
  push: () => { if (resolvePush) { hitPad(true); resolvePush(); } },
  skip: () => { skip = true; resolvePush?.(); },
  next: async () => { await send({ type: 'quest.next', groupId: room! }); render(); },
  allies: () => { allOpen = !allOpen; $('allies').innerHTML = alliesHtml(group(), allOpen); },
  goal: () => { const g = view.goal; modal(`<h2>目標</h2><form data-form="goal" class="stack"><label for="goal-kg">目標の体重</label><input id="goal-kg" inputmode="decimal" placeholder="kg（なくてもOK）" value="${g?.kg ?? ''}"><label for="goal-text">ひとこと目標</label><input id="goal-text" placeholder="例: 夏の服をかっこよく着る" maxlength="${CONFIG.limits.goal}" value="${esc(g?.text ?? '')}"><button class="hot">決める</button></form><p class="hint">見えるのはじぶんだけです。</p><button data-do="close">やめる</button>`); },
  rename: () => modal(`<h2>なまえを変える</h2>${nameForm(view.me.name, '変える')}<button data-do="close">やめる</button>`),
  hunger: () => {                                // 遊びの自己確認。記録も評価もしない
    const foods = [...HUNGER_FOODS].sort(() => Math.random() - 0.5).slice(0, 4);
    modal(`<h2>今、こういう食べ物でも食べたい？</h2><div class="foods">${foods.map(f => `<span>${f}</span>`).join('')}</div><div class="two"><button data-do="hungry" data-value="1">食べたい</button><button data-do="hungry">そうでもない</button></div>`);
  },
  hungry: v => { $('sheet').innerHTML = `<h2>${v ? 'じゃあ、おなかすいてるね。食べよう' : '別のものが食べたいのかも'}</h2><p class="hint">${v ? '好きなものでOK。' : '食べても、あとにしても大丈夫。'}ここで答えたことは記録に残りません。</p><button data-do="close" class="hot">OK</button>`; },
  'new-group': () => modal(`<h2>グループを作る</h2><form data-form="group" class="line"><label class="sr" for="gname">グループの名前</label><input id="gname" placeholder="グループの名前" maxlength="${CONFIG.limits.groupName}"><button class="hot">作る</button></form><p class="hint">いまは1人で始まります。友だちの招待は、サーバーにつないだ後に使えます。</p><button data-do="close">やめる</button>`),
  close: closeModal,
  'skip-day': async () => { view = await backend.skipDay(); closeModal(); bodyKey = ''; await go('battle'); },
  reset: async (_, __, el) => {
    if (el.dataset.sure !== '1') { el.dataset.sure = '1'; el.textContent = 'もう一度押すと全部消えます'; return; }
    view = await backend.reset(); drafts.clear(); bodyKey = ''; await go('battle');
  },
};
document.addEventListener('click', e => {
  const el = (e.target as HTMLElement).closest<HTMLElement>('[data-do]');
  if (el) void actions[el.dataset.do!]?.(el.dataset.value ?? '', el.dataset.id ?? '', el);
});
document.addEventListener('input', e => {
  const el = e.target as HTMLInputElement;
  if (el.dataset.slide) { picked.set(el.dataset.slide as SlideKind, Number(el.value)); syncSlide(el.dataset.slide as SlideKind); }
  if (el.dataset.draft) drafts.set(el.dataset.draft === 'message' ? `message:${room}` : el.dataset.draft, el.value);
});

const forms: Record<string, () => unknown> = {
  meal: () => { const text = draft('meal').trim(); if (text) return record({ kind: 'meal', text }, 'meal'); },
  weight: () => { const t = draft('kg').trim().replace('．', '.'); if (!t) { document.getElementById('kg')?.focus(); return; } return record({ kind: 'weight', kg: Number(t) }, 'kg'); },
  message: async () => {
    const groupId = room!, text = $<HTMLInputElement>('message').value.trim(); if (!text) return;
    drafts.delete(`message:${groupId}`); $<HTMLInputElement>('message').value = '';
    if (await send({ type: 'message.send', groupId, text })) render(true);
  },
  name: async () => { if (await send({ type: 'profile.rename', name: $<HTMLInputElement>('name').value })) { closeModal(); render(); await markRead(); } },
  goal: async () => {
    const kg = $<HTMLInputElement>('goal-kg').value.trim().replace('．', '.');
    if (await send({ type: 'goal.set', kg: kg ? Number(kg) : null, text: $<HTMLInputElement>('goal-text').value })) { closeModal(); render(); }
  },
  group: async () => { const r = await send({ type: 'group.create', name: $<HTMLInputElement>('gname').value }); if (r?.type === 'group') { closeModal(); await enter('battle', r.groupId); } },
};
const sending = new Set<string>();
document.addEventListener('submit', async e => {
  e.preventDefault();
  const name = (e.target as HTMLElement).dataset.form;
  if (!name || sending.has(name)) return;        // 送信中の二度押しを無視
  sending.add(name);
  try { await forms[name]?.(); } finally { sending.delete(name); }
});

// 文字を打っている途中でボタンを押しても、キーボードを閉じない（閉じると配置が動いて押し損ねる）
for (const type of ['pointerdown', 'mousedown']) document.addEventListener(type, e => {
  const el = e.target as HTMLElement;
  if (el.closest('.keep') || document.activeElement?.id === 'message' && el.closest('.messages button')) e.preventDefault();
});

async function refresh(v: AppView) { if (busy) return; view = v; render(); if (!$<HTMLDialogElement>('modal').open) await markRead(); }
backend.subscribe(v => { if (!document.hidden) void refresh(v); });
document.addEventListener('visibilitychange', async () => { if (!document.hidden) await refresh(await backend.view()); });

render();
if (backend.isNew) modal(`<h2>みんなで倒す</h2><p>食べたものや今日の動きを書くと、攻撃の力がたまります。力はチームのもの。<b>休む人がいると、敵が動きやすくなります。</b></p>${nameForm('', 'はじめる')}<p class="hint">${testNote()}</p>`);
else void markRead();
