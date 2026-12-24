import type { Command, Result } from '../app/commands.js';
import type { AppView, GroupView, SubView } from '../app/view.js';
import { CONFIG, HUNGER_FOODS, LINES, NO_MEAL, POKES, TABS, type ItemKind, type PageId, type TabId } from '../config.js';
import type { RecordInput } from '../domain/records.js';
import { LocalBackend } from '../data/local/backend.js';
import type { Backend, TestTools } from '../data/backend.js';
import { risesOf } from '../domain/cards.js';
import { DAY_MS, addDays, dayStart } from '../domain/day.js';
import { itemName } from '../domain/items.js';
import { stepsOf } from '../domain/quest.js';
import { Stage } from './battle.js';
import { playReveal } from './reveal.js';
import { sfx, toggleSound, wake } from './sound.js';
import { startSparks, stopSparks } from './sparks.js';
import { playUse } from './use.js';
import { coin, esc, icon, sword } from './html.js';
import { alliesHtml, battleFrame, hitPad, reportHtml, setFoe, setPad, strongHtml } from './screens/battle.js';
import { chatBody, chatDock } from './screens/chat.js';
import { meBody } from './screens/me.js';
import { levelHtml, levelName, questHeadHtml, rankOf, recordedLevel, slideInput, slotHtml, slotOf, SLOTS, startLevel, subHtml, tasksFrame, type SlideKind, type SlotId } from './screens/tasks.js';
import { bagHtml, gachaHtml, type PrizeView } from './screens/items.js';
import { coinRange, subName, subsHtml } from './screens/subs.js';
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
let memoOpen: SlideKind | null = null;           // 一言の欄を開いているカード
let redo: SlotId | null = null;                  // 記録ずみの物を直しているカード
const picked = new Map<SlideKind, number>();     // 動かしたけれど、まだ記録していないつまみの位置
let noticeSince = view.noticeReadAt;             // 通知を開いた時点の既読。これより新しいものを光らせる
const drafts = new Map<string, string>();
let bodyKey = '';
/** サブクエストから飛んできた先でやること。画面を離れると消える。got は達成後のコイン */
interface Mission { groupId: string; name: string; id: SubView['id'] | null; re?: string; got: number | null; sent: boolean }
let mission: Mission | null = null;
const gains: { groupId: string; sub: SubView }[] = [];   // 達成したけれど、まだ知らせていない物

const group = () => view.groups.find(g => g.id === room)!;   // 中に入っている時だけ使う
const myAp = () => group().members.find(m => m.id === view.me.id)!.ap;
const draft = (k: string) => drafts.get(k) ?? '';

/** 新しい画面データを受け取る。達成したサブクエストは、前との差から見つける */
function take(next: AppView) {
  if (next.today === view.today) for (const g of next.groups) for (const sub of g.subs)
    if (sub.got !== null && view.groups.find(x => x.id === g.id)?.subs.find(x => x.id === sub.id)?.got == null) gains.push({ groupId: g.id, sub });
  view = next;
}
function tellGains() {
  const own = gains.findIndex(x => mission && x.groupId === mission.groupId && x.sub.id === mission.id);
  if (own >= 0) { mission!.got = gains.splice(own, 1)[0]!.sub.got; sfx.tick(6); put($('tip'), tipHtml()); if (page === 'talk') $('page-body').scrollTop = 1e6; }
  const rest = gains.splice(0), coins = rest.reduce((n, x) => n + (x.sub.team ? 0 : x.sub.got!), 0), team = rest.filter(x => x.sub.team).length;
  if (coins) toast(`${coin} +${coins}　サブクエスト達成`);
  if (team) toast(`${icon.ticket} +${team}　みんなで達成！`);
}

// ---- 送信 ----
async function send(cmd: Command extends infer C ? C extends { id: string } ? Omit<C, 'id'> : never : never): Promise<Result | null> {
  const id = globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`;
  const r = await backend.send({ ...cmd, id } as Command);
  take(r.view);
  if (r.ok) return r.result;
  toast(esc(r.reason));
  return null;
}
const toasts: string[] = [];
let toasting = false;
/** 続けて出た知らせは、順番に見せる */
function toast(html: string) { toasts.push(html); if (!toasting) nextToast(); }
function nextToast() {
  const el = $('toast'), html = toasts.shift();
  toasting = html !== undefined;
  el.classList.toggle('show', toasting);
  if (html !== undefined) { el.innerHTML = html; setTimeout(nextToast, toasts.length ? 1200 : 1900); }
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
  if (listing && sub === 'quest') startSparks(); else stopSparks();
  if (!busy) tellGains();
}
/** 討伐の一覧。クエスト（今日のタスク）とモンスターを切り替える */
function renderBoard(body: HTMLElement) {
  if (!body.querySelector('#board')) { painted.delete(body); body.innerHTML = '<div id="board"></div>'; }
  const board = $('board');
  if (sub === 'monster') { put(board, questList(view)); return; }
  if (!board.querySelector('.tasks')) { painted.delete(board); board.innerHTML = tasksFrame; }
  put($('q-head'), questHeadHtml(view));
  board.querySelector<HTMLElement>('.tasks')!.style.setProperty('--left', `${Math.max(0, 100 * (dayStart(addDays(view.today, 1)) - view.now) / DAY_MS)}%`);
  for (const id of SLOTS) {
    put($(`task-${id}`), slotHtml(view, id, memoOpen === id, redo === id));
    if (id !== 'weight' && document.getElementById(`slide-${id}`)) syncSlide(id);
  }
  put($('subs'), subsHtml(view));
  board.querySelectorAll<HTMLInputElement>('[data-draft]').forEach(el => { const v = draft(el.dataset.draft!); if (el.value !== v) el.value = v; });
}
const levelOf = (kind: SlideKind) => picked.get(kind) ?? startLevel(view, kind);
/** つまみは描き替えずに値だけ合わせる（動かしている指が外れないように） */
function syncSlide(kind: SlideKind) {
  const input = $<HTMLInputElement>(`slide-${kind}`), level = levelOf(kind);
  if (input.value !== String(level)) input.value = String(level);
  input.setAttribute('aria-valuetext', levelName(kind, level));
  $(`v-${kind}`).innerHTML = levelHtml(kind, level);
}
/** 飛んできた先の、入力欄の上に出す案内 */
function tipHtml(): string {
  const m = mission; if (!m) return '';
  const back = '<button class="hot" data-do="to-quests">クエストに戻る</button>';
  if (m.got !== null) return `<div class="tip done">${coin}<b>+${m.got}</b>コイン 達成！${back}</div>`;
  if (!m.id) return `<div class="tip">${m.sent ? '届いた' : `${esc(m.name)}：通知が届く`}${m.sent ? back : ''}</div>`;
  const s = view.groups.find(g => g.id === m.groupId)?.subs.find(x => x.id === m.id);
  return `<div class="tip">${m.id === 'like' && s ? `いいね あと${s.need - s.now}回で達成` : `${esc(m.name)}：送ると達成`}<span>${coin}${coinRange}</span></div>`;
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
  put($('tip'), tipHtml());
  put(body, page === 'talk' ? chatBody(g, view.me.id, view.today, openId) : page === 'log' ? chatBody(g, view.me.id, view.today, null, false)
    : page === 'members' ? membersBody(view, g) : historyBody(view, g));
  if (page === 'talk' && (moved || atEnd || toEnd)) body.scrollTop = body.scrollHeight;
  else if (moved) body.scrollTop = 0;
}

let leaving = false;                             // 自分で履歴を戻している最中。その popstate では画面を動かさない
async function show(to: Omit<Place, 'depth'>) {
  if (to.tab !== tab) { memoOpen = null; redo = null; picked.clear(); }
  if (!to.page || to.room !== mission?.groupId) mission = null;
  if (to.tab === 'chat' && !to.room) noticeSince = view.noticeReadAt;
  ({ tab, room, page } = to); openId = null;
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

let allies = { key: '', seen: new Set<string>() };   // 一覧にもう出ている人。新しい人だけ滑り込ませる
function renderBattle(fresh: boolean) {
  const g = group(), q = g.quest; if (!q) return;
  if (fresh || !stage) {
    stage?.stop(); stage = new Stage($<HTMLCanvasElement>('stage')); stage.start(); allies = { key: '', seen: new Set() };
    stage.onHush = on => document.querySelector('.battle')?.classList.toggle('hush', on);
    stage.onFit = y => document.querySelector<HTMLElement>('.battle')?.style.setProperty('--ey', `${y}px`);
  }
  if (busy) return;
  const mine = g.members.find(m => m.id === view.me.id)!, s = g.strong;
  put($('strong'), strongHtml(g, mine));
  stage.setPlace(q.place); stage.refit();
  // 自分、今日攻撃した人、まだの人の順。画面に立つのは4人まで
  stage.fighters = [mine, ...g.members.filter(m => m !== mine).sort((a, b) => b.damageToday - a.damageToday || Number(a.active) - Number(b.active))].map(m => ({ id: m.id, color: m.color, awake: m.active }));
  stage.enemy = q.enemyId; stage.defeated = q.status === 'won'; stage.menace = q.menace; stage.guarded = q.guarded; stage.asleep = q.asleep; stage.hp = q.hp / q.maxHp;
  stage.charge = s ? { id: s.userId, level: 0.85 * s.ok.length / s.need } : null; if (s) stage.stand(s.userId);
  renderAllies(); setFoe(q, q.hp, () => {});
  setPad(q.status !== 'active' ? 'next' : mine.ap < CONFIG.attackCost ? 'empty' : 'ready', mine.ap);
  $('skip').hidden = true; $('bag').hidden = q.status !== 'active';
  const n = view.wallet.items.length; $('bag-n').textContent = String(n); $('bag-n').hidden = !n; $('bag').classList.toggle('tonight', view.wallet.items.some(i => i.left === 1));
}
function renderAllies() {
  const g = group(), key = `${g.id}:${view.today}`, list = g.members.filter(m => m.damageToday).map(m => m.id), el = $('allies'), top = el.scrollTop;
  if (allies.key !== key) allies = { key, seen: new Set(list) };
  put(el, alliesHtml(g, view.me.id, allies.seen)); el.scrollTop = top; allies.seen = new Set(list);
  $('allies-more').hidden = list.length <= 4; $('allies-more').textContent = `ほか${list.length - 4}人`;
}
function lock() { busy = true; skip = false; setPad('run', myAp()); $('skip').hidden = false; $('bag').hidden = true; }
function showHp(hp: number) { const q = group().quest!; setFoe(q, hp, () => stage?.stagger()); if (stage) stage.hp = hp / q.maxHp; }

/** 開いた時に、留守中の仲間の攻撃を流してから結果を見せる */
async function openBattle() {
  const g = group(), since = g.battleReadAt;
  const missed = g.attacks.filter(a => a.at > since && (a.userId !== view.me.id || a.auto || a.strong));
  const reports = g.reports.filter(r => r.at > since);
  if (!missed.length && !reports.length) return;
  await send({ type: 'tab.read', groupId: g.id, tab: 'battle' });
  const shown = missed.slice(-6);
  if (shown.length && g.quest && stage) {
    let hp = Math.min(g.quest.maxHp, g.quest.hp + shown.reduce((s, a) => s + a.total, 0));
    const actor = stage;
    actor.defeated = false; showHp(hp); lock();
    const list = $('allies'); list.style.visibility = shown.some(a => a.strong) ? 'hidden' : '';   // 当たる前に数字を見せない
    for (const a of shown) { const hit = () => showHp(hp = Math.max(g.quest!.hp, hp - a.total)); if (a.strong) { put($('strong'), ''); await actor.fire(a.userId, a, () => skip, () => { list.style.visibility = ''; hit(); }); } else await actor.replay(a.userId, a, () => skip, hit); }
    busy = false;
  }
  render();
  if (reports.length) modal(`<h2>留守のあいだに</h2>${reports.slice(-3).reverse().map(r => reportHtml(g, r, view.today)).join('')}<button data-do="close" class="hot">OK</button>`);
}

let held = false, ignoreClick = false;             // ignoreClick: 長押しを離した時の click を、もう1回の攻撃にしない
document.addEventListener('pointerdown', e => {
  if (e.button || !(e.target as HTMLElement).closest('#attack[data-do=attack]') || busy) return;
  held = true; ignoreClick = false;
  setTimeout(() => { if (held && !busy && tab === 'battle' && room && myAp() > 1) void rush(); }, CONFIG.rush.holdMs);
});
for (const type of ['pointerup', 'pointercancel', 'blur']) window.addEventListener(type, () => { held = false; });
document.addEventListener('contextmenu', e => { if ((e.target as HTMLElement).closest('#attack')) e.preventDefault(); });

/** 押している間、続けて攻撃する。最後の1回だけは、いつもの PUSH つきで締める */
async function rush() {
  if (!stage) return;
  const g = group(), questId = g.quest?.id, actor = stage, before = g.strong?.id;
  busy = true; ignoreClick = true; wake();
  const fighting = () => group().quest?.id === questId && group().quest?.status === 'active';
  setPad('rush', myAp()); $('bag').hidden = true;
  for (let n = 0; held && fighting() && myAp() > 1; n++) {
    const r = await send({ type: 'quest.attack', groupId: g.id });
    if (r?.type !== 'attack') break;
    setPad('rush', myAp()); hitPad(r.attack.tier >= 2);
    const [slow, fast] = CONFIG.rush.speed;
    await actor.replay(view.me.id, r.attack, () => false, () => { showHp(group().quest!.hp); renderAllies(); }, Math.max(fast, slow - n * 0.05));
    if (group().strong && group().strong!.id !== before) break;   // 強攻撃が出たら、そこで止めて見せる
  }
  busy = false;
  if (held && fighting() && myAp() === 1 && group().strong?.id === before) { await strike(); return; }
  busy = true;
  await endStrike(g.id, questId!, before);
}
async function endStrike(groupId: string, questId: string, before?: string) {
  const won = group().reports.find(x => x.kind === 'won' && x.questId === questId);
  await send({ type: 'tab.read', groupId, tab: 'battle' });
  busy = false;
  render();
  const s = group().strong;
  if (s?.mine && s.id !== before) { stage?.appear(view.me.id); $('strong').animate([{ transform: 'translateY(-24px) scale(.9)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 320, easing: 'cubic-bezier(.2,1.5,.4,1)' }); try { navigator.vibrate?.([30, 40, 60]); } catch { /* 振動できない端末 */ } }
  if (won) modal(`${reportHtml(group(), won, view.today)}<button data-do="close" class="hot">OK</button>`);
}

async function strike() {
  if (busy || !stage) return;
  const g = group(), before = g.strong?.id;
  busy = true; wake();                           // 連打で2回送らない
  hitPad(false);
  const r = await send({ type: 'quest.attack', groupId: g.id });
  if (r?.type !== 'attack') { busy = false; render(); return; }
  const actor = stage, { attack, hpBefore } = r; // 結果はもう確定して保存済み。以下は見せ方だけ
  lock();
  await actor.play(view.me.id, attack, stepsOf(attack.tier, Math.random), steps => new Promise<void>(done => {
    setPad('push', myAp()); $('base').dataset.aura = steps === 4 ? '3' : '1';
    const finish = () => { clearTimeout(timer); resolvePush = null; setPad('run', myAp()); done(); };
    const timer = window.setTimeout(finish, 2300);
    resolvePush = finish;
  }), () => skip, dealt => showHp(Math.max(0, hpBefore - dealt)));
  await endStrike(g.id, attack.questId, before);
}
/** 承認する。最後の1人なら、その場で発動を見る */
async function approve(strongId: string) {
  if (busy) return;
  const g = view.groups.find(x => x.strong?.id === strongId); if (!g) return render();
  const here = tab === 'battle' && room === g.id && stage; busy = !!here; wake();
  const s = g.strong!, r = await send({ type: 'strong.approve', strongId });
  if (r?.type !== 'approve') { busy = false; render(); return; }
  sfx.approve();
  if (!r.attack) { busy = false; render(); if (here) stage?.cheer(s.userId); toast(`承認した　あと${s.left - 1}人`); return; }
  if (!here) { await enter('battle', g.id); return; }   // 開くと、留守中の攻撃と同じ仕組みで発動が流れる
  lock(); put($('strong'), '');
  await stage!.fire(s.userId, r.attack, () => skip, () => showHp(group().quest!.hp));
  await endStrike(g.id, s.questId);
}

// ---- 重ねて出す画面 ----
let lastFocus: HTMLElement | null = null;
function modal(html: string) { lastFocus = document.activeElement as HTMLElement; $('sheet').innerHTML = html; $<HTMLDialogElement>('modal').showModal(); }
/** 下から出す画面。開いている時は中身だけ替える */
function sheet(html: string) { const d = $<HTMLDialogElement>('modal'); if (d.open) $('sheet').innerHTML = html; else modal(html); d.classList.add('low'); }
$('modal').addEventListener('click', e => { if (e.target === $('modal') && $('modal').classList.contains('low')) closeModal(); });   // 外側を押すと閉じる
$('modal').addEventListener('close', () => $('modal').classList.remove('low'));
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
    const slot: SlotId = input.kind;
    if (memoOpen === slot) memoOpen = null;
    const fixing = redo === slot;
    if (fixing) redo = null;
    if (slot !== 'weight') picked.delete(slot);
    if (!r.drawn) { toast(fixing ? '直した' : '記録した'); return; }
    // 今回引いたカードを、前の画面データとの差から見つける
    const card = view.cards.find(c => c.got !== null && was.cards.find(x => x.id === c.id)?.got === null), el = card && document.querySelector<HTMLElement>(`#task-${slotOf(card.id)} .q`);
    if (!card || !el) return;
    app.inert = true; $('body').scrollTop = 0;   // 剣の行き先を画面に出しておく
    const rank = rankOf(card.expect), counts = [...document.querySelectorAll<HTMLElement>('.foes .sword')], now = counts.map(c => Number(c.textContent));
    await playReveal({ card: el, name: el.querySelector('.n b')!.textContent!, expect: card.expect, rank, gained: r.gained, steps: risesOf(rank, r.gained, Math.random), targets: counts,
      onLand: (t, n) => { counts[t]!.lastChild!.textContent = String(now[t]! += n); counts[t]!.animate([{ scale: 1.7, color: '#fff' }, { scale: 1 }], { duration: 170 }); } });
  } finally { app.inert = false; busy = false; painted.delete($('q-head')); render(); }
}
/** 「記録する」から来た時は、クエストを開く */
async function toTasks() { sub = 'quest'; await go('battle'); $('body').scrollTop = 0; }
/** スライダーの物を記録する。一言が書いてあれば添える */
const recordSlide = (kind: SlideKind) => once('task', () => { const key = `memo-${kind}`; return record(slideInput(kind, levelOf(kind), draft(key).trim()), key); });
/** 送信中の二度押しを無視 */
async function once(key: string, run: () => unknown) { if (sending.has(key)) return; sending.add(key); try { await run(); } finally { sending.delete(key); } }

/** サブクエストの行を押した時。あと1回押せば終わる所まで運ぶ */
async function toMission(g: GroupView, id: SubView['id']) {
  const open = async (page: PageId, m: Partial<Mission>, text = '') => {
    if (busy) return;
    const key = `message:${g.id}`;
    if (text && !draft(key).includes(text.split(' ')[0]!)) drafts.set(key, text);
    await enter('chat', g.id);
    mission = { groupId: g.id, name: '', id, got: null, sent: false, ...m };
    await enter('chat', g.id, page);
  };
  const cheer = (own: boolean) => open('talk', { id: own ? id : null, name: `${g.sleeper!.name}を応援する` }, `@${g.sleeper!.name} ${LINES.cheer}`);
  const mine = g.members.find(m => m.id === view.me.id)!;
  switch (id) {
    case 'cheer': return g.sleeper && cheer(true);
    case 'poke': return g.sleeper && openPoke(g.id, g.sleeper.id);
    case 'like': await open('log', { name: 'いいね' }); return document.querySelector('#page .like:not(.on,.still)')?.scrollIntoView({ block: 'center' });   // 自分の記録ばかり並んでいる時のため
    case 'reply': return g.reply && open('talk', { name: `${g.reply.from.name}の「${g.reply.text}」に返す`, re: g.reply.recordId }, `@${g.reply.from.name} ${LINES.reply}`);
    case 'say': return open('talk', { name: '意気込みを書く' }, LINES.say[Number(view.today.slice(8)) % LINES.say.length]!);
    case 'memo': return openMemo('meal');
    case 'attack': case 'useup': case 'hits': return mine.ap ? enter('battle', g.id) : needAp();
    case 'all': return mine.active && g.sleeper ? cheer(false) : $('body').scrollTo({ top: 0, behavior: 'smooth' });
    case 'meals': return $('body').scrollTo({ top: 0, behavior: 'smooth' });
  }
}
function needAp() { toast('力が足りない。先に記録しよう'); $('body').scrollTo({ top: 0, behavior: 'smooth' }); }
function openMemo(kind: SlideKind) { memoOpen = kind; render(); const el = document.getElementById(`memo-${kind}`); el?.focus({ preventScroll: true }); el?.scrollIntoView({ block: 'nearest' }); }
let pokeRoom = '';
function openPoke(groupId: string, to: string) {
  const g = view.groups.find(x => x.id === groupId)!, said = g.pokes.filter(p => p.today && p.from === view.me.id && p.to === to).map(p => p.line);
  pokeRoom = groupId;
  modal(`<h2>${esc(g.members.find(m => m.id === to)!.name)}を煽る</h2><div class="pokes">${POKES.map((t, i) => `<button data-do="poke-send" data-id="${to}" data-value="${i}" ${said.includes(i) ? 'disabled' : ''}>${t}</button>`).join('')}</div><p class="hint">相手の通知に届いて、会話にも流れます。</p><button data-do="close">やめる</button>`);
}

const pause = (ms: number) => new Promise<void>(done => setTimeout(done, ms));
async function drawGacha() {
  wake();
  const r = await send({ type: 'gacha.draw' });
  if (r?.type !== 'prize') { sheet(gachaHtml(view, null)); return; }
  const prize: PrizeView = r.kind === 'seal' ? { kind: 'seal', enemyId: r.enemyId } : r.item, rare = r.kind === 'seal' || r.kind === 'swap' || r.item.grade === 2;
  sheet(gachaHtml(view, prize, true));            // 結果はもう決まっている。以下は見せ方だけ
  for (let i = 0; i < 4; i++) { sfx.beat(i); await pause(260 - i * 25); }
  if (rare) sfx.jackpot(); else sfx.open(3);
  if ($<HTMLDialogElement>('modal').open) sheet(gachaHtml(view, prize)); else if (prize.kind !== 'seal') toast(`${itemName(prize)}が出た`);
  render();
}
async function useItem(itemId: string) {
  const item = view.wallet.items.find(i => i.id === itemId);
  if (busy || !item || !room) return;
  busy = true; wake(); closeModal();
  const app = $('app'); let ok = false;
  try {
    const r = await send({ type: 'item.use', groupId: room, itemId });
    if (r?.type !== 'use') return;
    app.inert = true; ok = r.ok;
    await playUse(item, ok);
  } finally { app.inert = false; busy = false; render(); }
  if (ok && item.kind === 'stop') document.querySelector('#head .left')?.animate([{ scale: 1 }, { scale: 1.4, color: '#ffd768' }, { scale: 1 }], { duration: 480, iterations: 2 });
}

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
  task: v => recordSlide(v as SlideKind),
  'meal-skip': () => once('task', () => record({ kind: 'meal', size: null, text: NO_MEAL })),
  memo: v => { if (memoOpen === v) { memoOpen = null; render(); } else openMemo(v as SlideKind); },
  redo: v => { redo = v as SlotId; if (v !== 'weight') { const l = recordedLevel(view, v as SlideKind); if (l !== null) picked.set(v as SlideKind, l); } render(); },
  'sub-go': (v, id) => { const g = view.groups.find(x => x.id === id); if (g) return toMission(g, v as SubView['id']); },
  'to-quests': async () => { sub = 'quest'; await go('battle'); document.getElementById('subs')?.scrollIntoView({ block: 'end' }); },
  gacha: () => sheet(gachaHtml(view, null)),
  'gacha-draw': () => once('gacha', drawGacha),
  bag: () => { if (!busy && room) sheet(bagHtml(view, group(), null)); },
  'merge-open': v => sheet(bagHtml(view, group(), Number(v))),
  merge: (kind, grade) => once('merge', async () => { const r = await send({ type: 'item.merge', grade: Number(grade), kind: kind as ItemKind }); if (r) { wake(); sfx.up(Number(grade) + 1); } render(); sheet(bagHtml(view, group(), null)); if (r?.type === 'prize' && r.kind !== 'seal') document.querySelector('#sheet h2 small')!.textContent = `${itemName(r.item)}ができた`; }),
  use: (_, id) => useItem(id),
  open: (_, id) => { openId = openId === id ? null : id; render(); },
  react: async (reaction, messageId) => { await send({ type: 'message.react', messageId, reaction }); openId = null; render(); },
  like: async (_, recordId) => { const r = await send({ type: 'like.toggle', recordId }); render(); if (r?.type === 'ap' && r.gained) toast(`${sword(r.gained, '+')} いいねの分`); },
  poke: (_, to) => { if (room) openPoke(room, to); },
  'poke-send': async (line, to) => { closeModal(); if (await send({ type: 'member.poke', groupId: pokeRoom, to, line: Number(line) })) { render(true); if (page !== 'talk') toast(`${esc(view.groups.find(g => g.id === pokeRoom)!.members.find(m => m.id === to)!.name)}に「${POKES[Number(line)]}」を送った`); } },
  report: (groupId, id) => {
    const g = view.groups.find(x => x.id === groupId), r = g?.reports.find(x => x.id === id);
    if (g && r) modal(`<h2>${esc(r.enemyName)}</h2>${reportHtml(g, r, view.today)}<button data-do="close" class="hot">閉じる</button>`);
  },
  share: async (v, recordId) => { await send({ type: 'record.share', recordId, shared: v === '1' }); openId = null; render(); },
  delete: async (_, recordId, el) => {
    if (el.dataset.sure !== '1') { el.dataset.sure = '1'; el.textContent = 'もう一度押すと消えます'; return; }
    await send({ type: 'record.delete', recordId }); openId = null; render();
  },
  attack: () => { if (ignoreClick) { ignoreClick = false; return; } return strike(); },
  push: () => { if (resolvePush) { hitPad(true); resolvePush(); } },
  skip: () => { skip = true; resolvePush?.(); },
  next: async () => { await send({ type: 'quest.next', groupId: room! }); render(); },
  approve: (_, id) => once('approve', () => approve(id)),
  'strong-call': () => { const g = group(), s = g.strong; if (s) void enter('chat', g.id).then(() => { drafts.set(`message:${g.id}`, `強攻撃の承認あと${s.left}人！`); return enter('chat', g.id, 'talk'); }); },
  goal: () => { const g = view.goal; modal(`<h2>目標</h2><form data-form="goal" class="stack"><label for="goal-kg">目標の体重</label><input id="goal-kg" inputmode="decimal" placeholder="kg（なくてもOK）" value="${g?.kg ?? ''}"><label for="goal-text">ひとこと目標</label><input id="goal-text" placeholder="例: 夏の服をかっこよく着る" maxlength="${CONFIG.limits.goal}" value="${esc(g?.text ?? '')}"><button class="hot">決める</button></form><p class="hint">見えるのはじぶんだけです。</p><button data-do="close">やめる</button>`); },
  rename: () => modal(`<h2>なまえを変える</h2>${nameForm(view.me.name, '変える')}<button data-do="close">やめる</button>`),
  hunger: () => {                                // 遊びの自己確認。記録も評価もしない
    const foods = [...HUNGER_FOODS].sort(() => Math.random() - 0.5).slice(0, 4);
    modal(`<h2>今、こういう食べ物でも食べたい？</h2><div class="foods">${foods.map(f => `<span>${f}</span>`).join('')}</div><div class="two"><button data-do="hungry" data-value="1">食べたい</button><button data-do="hungry">そうでもない</button></div>`);
  },
  hungry: v => { $('sheet').innerHTML = `<h2>${v ? 'じゃあ、おなかすいてるね。食べよう' : '別のものが食べたいのかも'}</h2><p class="hint">${v ? '好きなものでOK。' : '食べても、あとにしても大丈夫。'}ここで答えたことは記録に残りません。</p><button data-do="close" class="hot">OK</button>`; },
  'new-group': () => modal(`<h2>グループを作る</h2><form data-form="group" class="line"><label class="sr" for="gname">グループの名前</label><input id="gname" placeholder="グループの名前" maxlength="${CONFIG.limits.groupName}"><button class="hot">作る</button></form><p class="hint">いまは1人で始まります。友だちの招待は、サーバーにつないだ後に使えます。</p><button data-do="close">やめる</button>`),
  close: closeModal,
  'skip-day': async () => { gains.length = 0; view = await backend.skipDay(); closeModal(); bodyKey = ''; await go('battle'); },
  reset: async (_, __, el) => {
    if (el.dataset.sure !== '1') { el.dataset.sure = '1'; el.textContent = 'もう一度押すと全部消えます'; return; }
    gains.length = 0; view = await backend.reset(); drafts.clear(); bodyKey = ''; await go('battle');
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
  'memo-meal': () => recordSlide('meal'),
  'memo-exercise': () => recordSlide('exercise'),
  weight: () => { const t = draft('kg').trim().replace('．', '.'); if (!t) { document.getElementById('kg')?.focus(); return; } return record({ kind: 'weight', kg: Number(t) }, 'kg'); },
  message: async () => {
    const groupId = room!, text = $<HTMLInputElement>('message').value.trim(); if (!text) return;
    drafts.delete(`message:${groupId}`); $<HTMLInputElement>('message').value = '';
    // @なまえ が入っていれば、その人に通知が届く
    const to = [...group().members].filter(m => m.id !== view.me.id && text.includes(`@${m.name}`)).sort((a, b) => b.name.length - a.name.length)[0]?.id;
    const re = mission?.id === 'reply' && mission.got === null ? mission.re : undefined;
    if (await send({ type: 'message.send', groupId, text, ...(to ? { to } : {}), ...(re ? { re } : {}) })) { if (mission) mission.sent = true; render(true); }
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

async function refresh(v: AppView) { if (busy) return; take(v); render(); if (!$<HTMLDialogElement>('modal').open) await markRead(); }
backend.subscribe(v => { if (!document.hidden) void refresh(v); });
document.addEventListener('visibilitychange', async () => { if (!document.hidden) await refresh(await backend.view()); });

render();
if (backend.isNew) modal(`<h2>みんなで倒す</h2><p>食事や今日の動きを記録すると、攻撃の力がたまります。力はチームのもの。<b>休む人がいると、敵が動きやすくなります。</b></p>${nameForm('', 'はじめる')}<p class="hint">${testNote()}</p>`);
else void markRead();
