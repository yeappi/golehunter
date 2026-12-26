import type { Command, Result } from '../app/commands.js';
import type { AppView, GroupView, SubView } from '../app/view.js';
import { CONFIG, HUNGER_FOODS, LINES, NO_MEAL, POKES, TABS, type ItemKind, type PageId, type TabId } from '../config.js';
import type { RecordInput } from '../domain/records.js';
import { logout } from '../data/remote/auth.js';
import { pushKeep, pushMode, pushStart, pushStop, type PushMode } from '../data/remote/push.js';
import type { PushKind, PushSub } from '../app/push.js';
import type { PushRequest } from '../data/backend.js';
import { start, versionNow } from './start.js';
import { gradeOf, kindOf, risesOf } from '../domain/cards.js';
import { DAY_MS, addDays, dayStart } from '../domain/day.js';
import { itemName } from '../domain/items.js';
import { Fight } from './fight.js';
import { playReveal } from './reveal.js';
import { sfx, toggleSound, wake } from './sound.js';
import { startSparks, stopSparks } from './sparks.js';
import { playUse } from './use.js';
import { coin, esc, icon, sword } from './html.js';
import { battleFrame, reportHtml } from './screens/battle.js';
import { chatBody, chatDock } from './screens/chat.js';
import { apNow, meBody, pushHtml, settingsHtml } from './screens/me.js';
import { levelHtml, levelName, questHeadHtml, rankOf, recordedLevel, slideInput, slotHtml, SLOTS, subHtml, tasksFrame, UNSET, type SlideKind, type SlotId } from './screens/tasks.js';
import { amountHtml, bodyHtml, dangerHtml, firstKcal, goalHtml, payIn, restOf, warnHtml } from './screens/goal.js';
import { kcalAt, posOf, riskOf } from '../domain/goal.js';
import { bagHtml, gachaHtml, type PrizeView } from './screens/items.js';
import { coinRange, subName, subsHtml } from './screens/subs.js';
import { questList } from './screens/lists.js';
import { noticeBody } from './screens/notice.js';
import { statsBody } from './screens/stats.js';
import { historyBody, membersBody, teamBody } from './screens/team.js';
import { headHtml, navHtml, pageHeadHtml, railHtml, stripHtml } from './screens/shell.js';

const storage = (() => { try { return window.localStorage; } catch { return null; } })();
const { backend, remote, joined, version } = await start(storage);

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
const apAdd = new Map<string, number>();          // テスト用のAPの増減。続けて押した分をまとめて送る
let apTimer = 0;
let pushNow: PushMode = 'none';                   // この端末の通知
const iphone = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || navigator.maxTouchPoints > 1 && /Mac/.test(navigator.userAgent);
const settings = () => settingsHtml(remote, codeSaved(), view.push.key ? pushNow : null);
let sub: 'quest' | 'monster' = 'quest';           // 討伐の中の切り替え
let memoOpen: SlideKind | null = null;           // 一言の欄を開いているカード
let redo: SlotId | null = null;                  // 記録ずみの物を直しているカード
let planKcal: number | null = null, planSure = false, planEdit = false;   // 今日の目標の、決める前のつまみとチェック
let viewAt = Date.now();                         // 画面データを受け取った時刻。待ち時間の表示を進めるのに使う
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
  // 開いているチームから外れた。どの演出の途中でも安全に戻れるよう、読み込み直す
  if (room && !next.groups.some(g => g.id === room)) { location.reload(); return; }
  if (next.today === view.today) for (const g of next.groups) for (const sub of g.subs)
    if (sub.got !== null && view.groups.find(x => x.id === g.id)?.subs.find(x => x.id === sub.id)?.got == null) gains.push({ groupId: g.id, sub });
  if (next.today !== view.today) { planKcal = null; planSure = planEdit = false; }
  view = next; viewAt = Date.now();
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
  $('head').classList.toggle('is-subs', listing); put($('head'), listing ? subHtml(view, sub) : headHtml(tab, g, remote && !codeSaved()));
  put($('nav'), navHtml(view, tab));
  $('rail').hidden = tab !== 'chat'; if (tab === 'chat') put($('rail'), railHtml(view, room));
  if (!fighting) { fight?.stop(); fight = null; }

  if (fighting) { if (moved) { painted.delete(body); put(body, battleFrame); } renderBattle(moved); }
  else if (tab === 'battle') renderBoard(body);
  else if (tab === 'chat') put(body, g ? teamBody(view, g, remote) : noticeBody(view, noticeSince, !!view.push.key && pushNow === 'off'));
  else if (tab === 'stats') put(body, statsBody(view));
  else put(body, meBody(view, openId, remote ? null : testNote(), apAdd));
  if (moved) body.scrollTop = 0;
  renderPage(tab === 'chat' ? g : null, toEnd);
  if (listing && sub === 'quest') startSparks(); else stopSparks();
  if (!busy) tellGains();
}
/** 討伐の一覧。クエスト（今日のタスク）とモンスターを切り替える */
function renderBoard(body: HTMLElement) {
  if (!body.querySelector('#board')) { painted.delete(body); body.innerHTML = '<div id="board"></div>'; }
  const board = $('board');
  if (sub === 'monster') { put(board, questList(view, remote)); return; }
  if (!board.querySelector('.tasks')) { painted.delete(board); board.innerHTML = tasksFrame; }
  put($('q-head'), questHeadHtml(view));
  board.querySelector<HTMLElement>('.tasks')!.style.setProperty('--left', `${Math.max(0, 100 * (dayStart(addDays(view.today, 1)) - view.now) / DAY_MS)}%`);
  put($('task-goal'), goalHtml(view, planEdit)); if (document.getElementById('plan-slide')) syncPlan();
  for (const id of SLOTS) {
    if (id === 'goal') continue;
    put($(`task-${id}`), slotHtml(view, id, memoOpen === id, redo === id));
    if (id !== 'weight' && document.getElementById(`slide-${id}`)) syncSlide(id);
  }
  put($('subs'), subsHtml(view));
  board.querySelectorAll<HTMLInputElement>('[data-draft]').forEach(el => { const v = draft(el.dataset.draft!); if (el.value !== v) el.value = v; });
}
/** 目標のつまみ。チェックを入れるまでは、チェックの線で止まる */
function syncPlan() {
  const l = view.plan!.lines, input = $<HTMLInputElement>('plan-slide'), safe = l.none + CONFIG.goal.step, floor = planSure ? l.low : Math.max(l.low, safe), kcal = Math.max(floor, planKcal ?? firstKcal(view)), risk = riskOf(kcal, l);
  const stuck = planKcal !== null && planKcal < floor || kcal <= safe && l.low < safe;
  if (planKcal !== null) planKcal = kcal;
  const pos = posOf(kcal, l); if (Math.abs(Number(input.value) - pos) > 0.6) input.value = String(pos);
  input.setAttribute('aria-valuetext', `${kcal}キロカロリー`);
  put($('plan-amount'), amountHtml(kcal, l)); put($('plan-warn'), l.low === l.mid && kcal === l.mid ? '<p class="w0">これより減らさなくていい。</p>' : warnHtml(view, kcal));
  const hope = document.querySelector<HTMLElement>('#task-goal .yes em'); if (hope) hope.textContent = `${Math.floor(CONFIG.goal.expect * payIn(view, kcal))}%`;
  $('plan-sure-row').hidden = !stuck && !planSure; $<HTMLInputElement>('plan-sure').checked = planSure;
  input.closest('.q')!.classList.toggle('risk3', risk === 1); input.closest('.q')!.classList.toggle('risk4', risk === 2);
}
const levelOf = (kind: SlideKind) => picked.get(kind) ?? UNSET;
/** つまみは描き替えずに値だけ合わせる（動かしている指が外れないように） */
function syncSlide(kind: SlideKind) {
  const input = $<HTMLInputElement>(`slide-${kind}`), level = levelOf(kind);
  if (input.value !== String(level)) input.value = String(level);
  input.setAttribute('aria-valuetext', levelName(kind, level));
  $(`v-${kind}`).innerHTML = levelHtml(kind, level);
  if (kind === 'meal') { const r = restOf(view, level), el = $('meal-rest'); el.hidden = !r; el.className = r?.over ? 'rest over' : 'rest'; put(el, r?.text ?? ''); }
  input.closest('.q')!.classList.toggle('ready', level >= 0);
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
/** 攻撃の途中なら、残りを一気に進めてから離れる。カードの開封などの途中は離れられない */
async function letFinish() { if (!fight?.running) return false; await fight.finish(); return !busy; }
/** 下タブの画面へ。積んだ履歴はたたむ */
async function go(next: TabId, id: string | null = null) {
  if (busy && !await letFinish()) return;
  const back = depth; depth = 0;
  const done = show({ tab: next, room: id, page: null });
  if (back) { leaving = true; history.go(-back); } else history.replaceState(here(), '');
  await done;
}
/** 1つ奥へ入る。swap なら、いまの場所と入れ替える */
async function enter(next: TabId, id: string, into: PageId | null = null, swap = false) {
  if (busy && !await letFinish()) return;
  if (!swap) depth++;
  const done = show({ tab: next, room: id, page: into });
  history[swap ? 'replaceState' : 'pushState'](here(), '');
  await done;
}
window.addEventListener('popstate', () => {
  if (leaving) { leaving = false; history.replaceState(here(), ''); return; }
  if (busy) { history.pushState(here(), ''); void letFinish().then(ok => { if (ok) history.back(); }); return; }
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
let fight: Fight | null = null;
let busy = false;

function renderBattle(fresh: boolean) {
  const g = group(); if (!g.quest) return;
  if (fresh || !fight) { fight?.stop(); fight = new Fight({ me: view.me.id, group, send, busy: on => { busy = on; if (on) clearTimeout(readTimer); }, news, done: endFight }); }
  if (busy) return;
  fight.sync(view.today); $('bag').hidden = g.quest.status !== 'active';
  const n = view.wallet.items.length; $('bag-n').textContent = String(n); $('bag-n').hidden = !n; $('bag').classList.toggle('tonight', view.wallet.items.some(i => i.left === 1));
}
const shownAt = new Map<string, number>();         // グループごとに、ここまでの攻撃はもう見せた
/** まだ見せていない攻撃。自分で振った分は、その場で見せている */
function news() {
  const g = group(), since = Math.max(g.battleReadAt, shownAt.get(g.id) ?? 0), list = g.attacks.filter(a => a.at > since && (a.userId !== view.me.id && !mineToo(g, a) || a.auto || a.strong));
  shownAt.set(g.id, view.now); return list;
}
/** 自分のリレーで仲間が続けた分 */
const mineToo = (g: GroupView, a: GroupView['attacks'][number]) => !!a.from && g.attacks.find(x => x.id === a.from)?.userId === view.me.id;
/** 開いた時に、留守中の仲間の攻撃を流してから結果を見せる */
async function openBattle() {
  const g = group(), actor = fight; if (!actor || busy) return;
  if (g.quest?.bet) await send({ type: 'quest.bet', groupId: g.id, go: false });   // 倍プッシュの途中で閉じていた。今の威力で当てる
  const reports = g.reports.filter(r => r.at > g.battleReadAt), missed = news();
  if (!missed.length && !reports.length) { if (g.quest?.bet) render(); return; }
  await send({ type: 'tab.read', groupId: g.id, tab: 'battle' });
  if (busy || actor !== fight) return;
  if (missed.length && g.quest?.id === missed.at(-1)!.questId) await actor.replay(missed, view.today); else render();
  if (reports.length) modal(`<h2>留守のあいだに</h2>${reports.slice(-3).reverse().map(r => reportHtml(g, r, view.today)).join('')}<button data-do="close" class="hot">OK</button>`);
}
let readTimer = 0;
/** 1回の攻撃が終わった。倒していたら結果を出す */
async function endFight(questId: string) {
  const g = group(), won = g.reports.find(x => x.kind === 'won' && x.questId === questId && x.at > g.battleReadAt);
  render(); clearTimeout(readTimer);
  // 「ここまで見た」は、次の攻撃を待たせないよう、手が止まってから送る
  readTimer = window.setTimeout(async () => { await send({ type: 'tab.read', groupId: g.id, tab: 'battle' }); if (!busy) render(); }, won ? 0 : 1500);
  if (won) modal(`${reportHtml(group(), won, view.today)}<button data-do="close" class="hot">OK</button>`);
}
/** 承認する。最後の1人なら、その場で発動を見る */
async function approve(strongId: string) {
  const g = view.groups.find(x => x.strong?.id === strongId); if (!g) return render();
  const here = tab === 'battle' && room === g.id && fight, s = g.strong!; wake();
  const r = await send({ type: 'strong.approve', strongId });
  if (r?.type !== 'approve') { render(); return; }
  sfx.approve();
  if (!r.attack) { if (busy) fight?.panel(); else render(); if (here) here.stage.cheer(s.userId); toast(`承認した　あと${s.left - 1}人`); return; }
  if (!here) { await enter('battle', g.id); return; }   // 開くと、留守中の攻撃と同じ仕組みで発動が流れる
  if (busy) return;                              // 振っている途中なら、その攻撃の後に出る
  render(); await openBattle();
}

// ---- 重ねて出す画面 ----
let lastFocus: HTMLElement | null = null;
function modal(html: string) { lastFocus = document.activeElement as HTMLElement; $('sheet').innerHTML = html; $('modal').classList.remove('low', 'alarm'); if (!$<HTMLDialogElement>('modal').open) $<HTMLDialogElement>('modal').showModal(); }
/** 下から出す画面。開いている時は中身だけ替える */
function sheet(html: string) { const d = $<HTMLDialogElement>('modal'); if (d.open) $('sheet').innerHTML = html; else modal(html); d.classList.add('low'); }
$('modal').addEventListener('click', e => { if (e.target === $('modal') && $('modal').classList.contains('low')) closeModal(); });   // 外側を押すと閉じる
$('modal').addEventListener('close', () => $('modal').classList.remove('low', 'alarm'));
function closeModal() { $<HTMLDialogElement>('modal').close(); lastFocus?.focus?.(); }
const SAVED = 'golehunter-code-saved';
const codeSaved = () => storage?.getItem(SAVED) === '1';
const testNote = () => `仲間は仮のキャラで、記録と会話はこのブラウザの中だけにあります。${backend.persistent ? '' : '<b>この環境では保存できず、閉じると消えます。</b>'}`;
const nameForm = (value: string, label: string) => `<form data-form="name" class="line"><label class="sr" for="name">なまえ</label><input id="name" value="${esc(value)}" placeholder="なまえ" maxlength="${CONFIG.limits.name}"><button class="hot">${label}</button></form>`;

// ---- 操作 ----
/** 目標を決める。危険な量なら、先に画面いっぱいで止める */
async function decide(forced = false) {
  const p = view.plan; if (!p) return;
  const kcal = planKcal ?? firstKcal(view);
  if (riskOf(kcal, p.lines) === 2 && !forced) {
    wake(); sfx.dud(); navigator.vibrate?.([200, 80, 200]); modal(dangerHtml(view, kcal)); $('modal').classList.add('alarm');
    setTimeout(() => { const b = document.getElementById('danger-go') as HTMLButtonElement | null; if (b) b.disabled = false; }, CONFIG.goal.waitMs);
    return;
  }
  await earn('goal', { type: 'plan.set', kcal, sure: planSure }, () => { planEdit = false; planKcal = null; planSure = false; });
}
async function record(input: RecordInput, clear?: string) {
  const fixing = redo === input.kind;
  await earn(input.kind, { type: 'record.add', input }, () => {
    if (clear) { drafts.delete(clear); (document.activeElement as HTMLElement | null)?.blur?.(); }
    if (memoOpen === input.kind) memoOpen = null;
    if (fixing) redo = null;
    if (input.kind !== 'weight') picked.delete(input.kind);
  }, fixing ? '直した' : '記録した');
}
/** 送って、カードを引けていたら開封を見せる */
async function earn(slot: SlotId, cmd: Parameters<typeof send>[0], sent: () => void, plain = '決めた') {
  if (busy) return;
  busy = true; wake();                           // 開封が終わるまで、画面の描き替えと移動を止める
  const app = $('app'); let gifts = 0;
  try {
    const r = await send(cmd);
    if (r?.type !== 'ap') return;
    sent();
    if (!r.drawn || r.expect === undefined) { toast(plain); return; }
    if (r.pillow) gifts = r.pillow;
    const el = document.querySelector<HTMLElement>(`#task-${slot} .q`); if (!el) return;
    app.inert = true; $('body').scrollTop = 0;   // 剣の行き先を画面に出しておく
    const rank = rankOf(r.expect), grade = gradeOf(kindOf(r.expect), r.gained), counts = [...document.querySelectorAll<HTMLElement>('.foes .sword')], now = counts.map(c => Number(c.textContent));
    await playReveal({ card: el, name: el.querySelector('.n b, header b')!.textContent!, expect: r.expect, rank, gained: r.gained, under: grade === 'under', steps: risesOf(rank, grade, Math.random), targets: counts,
      onLand: (t, n) => { counts[t]!.lastChild!.textContent = String(now[t]! += n); counts[t]!.animate([{ scale: 1.7, color: '#fff' }, { scale: 1 }], { duration: 170 }); } });
  } finally { app.inert = false; busy = false; painted.delete($('q-head')); render(); if (gifts) { sfx.found(); toast(`${sword(gifts, '+')} 枕元に置いてあった力`); } }
}
/** 「記録する」から来た時は、クエストを開く */
async function toTasks() { sub = 'quest'; await go('battle'); $('body').scrollTop = 0; }
/** スライダーの物を記録する。一言が書いてあれば添える */
const recordSlide = (kind: SlideKind) => once('task', () => {
  const key = `memo-${kind}`;
  if (levelOf(kind) < 0) { toast('つまみを右に動かして選ぶ'); document.getElementById(`slide-${kind}`)?.animate([0, 8, -4, 6, 0].map(x => ({ transform: `translateX(${x}px)` })), { duration: 280 }); return; }
  return record(slideInput(kind, levelOf(kind), draft(key).trim()), key);
});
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
/** 賛成した後。追放が決まっていれば、それを知らせる */
function told(to: string, name: string) { render(); toast(group().members.some(m => m.id === to) ? '賛成した' : `${esc(name)}を追放した`); }
/** 送っている間に押された分は、次にまとめて送る */
async function sendAp() {
  if (sending.has('ap')) { apTimer = window.setTimeout(sendAp, 200); return; }
  await once('ap', async () => { for (const [groupId, by] of [...apAdd]) { if (!by) continue; await send({ type: 'test.ap', groupId, by }); apAdd.set(groupId, (apAdd.get(groupId) ?? 0) - by); } });
  render();
}
async function sendPush(req: PushRequest): Promise<boolean> {
  const r = await backend.push?.(req); if (r) take(r.view);
  if (!r?.ok) toast(r ? esc(r.reason) : 'つながりません。もう一度ためしてね');
  return !!r?.ok;
}
async function endPush() { const endpoint = await pushStop().catch(() => null); if (endpoint) await sendPush({ type: 'push.off', endpoint }); pushNow = await pushMode(); }
/** 通知を押して開いた時の行き先。もういないチームなら何もしない */
async function openFrom(where: string) {
  const [kind = '', id = ''] = where.split(':'), here = view.groups.some(g => g.id === id);
  if ($<HTMLDialogElement>('modal').open) closeModal();
  if (kind === 'quest') await toTasks(); else if (kind === 'notice') await go('chat');
  else if (kind === 'battle' && here) await enter('battle', id); else if (kind === 'talk' && here) await actions.talk!('', id, document.body);
}
let pokeRoom = '';
let inviteLink = '', codeText = '';
/** Android の Chrome などは、追加の画面をこちらから出せる */
let installer: (Event & { prompt(): Promise<unknown> }) | null = null;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installer = e as typeof installer; });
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
  // 通知が1件も届いていなければ、空の通知ではなくチームを開く
  tab: v => go(v as TabId, v === 'chat' && !view.notices.length ? view.groups[0]?.id ?? null : null),
  // チャットの左端は、チーム同士なら入れ替えるだけ。履歴を積み上げない
  enter: (v, id) => id ? enter(v as TabId, id, null, v === 'chat' && tab === 'chat' && !!room) : go(v as TabId),
  page: v => room && enter('chat', room, v as PageId),
  talk: async (_, id) => { await enter('chat', id); await enter('chat', id, 'talk'); },
  back: async () => { if (!busy || await letFinish()) history.back(); },
  'close-page': closePage,
  record: toTasks,
  ap: (v, id) => {
    const now = apNow(view, id, apAdd), next = Math.min(CONFIG.testApMax, Math.max(0, now + Number(v)));
    apAdd.set(id, (apAdd.get(id) ?? 0) + next - now); render();
    clearTimeout(apTimer); apTimer = window.setTimeout(sendAp, 350);
  },
  settings: () => modal(settings()),
  sound: () => { toggleSound(); modal(settings()); },
  sub: v => { sub = v as typeof sub; render(); $('body').scrollTop = 0; },
  task: v => recordSlide(v as SlideKind),
  body: () => modal(bodyHtml(view)),
  plan: () => once('plan', () => decide()),
  'plan-sure-go': () => once('plan', () => { closeModal(); return decide(true); }),
  'plan-back': () => { planKcal = view.plan!.lines.mid; planSure = false; closeModal(); render(); },
  'plan-edit': () => { planKcal = view.plan!.kcal; planSure = riskOf(planKcal!, view.plan!.lines) >= 2; planEdit = true; render(); },
  'plan-done': v => once('plan', async () => { wake(); const r = await send({ type: 'plan.done', done: v === '1' }); render(); if (r?.type === 'ap' && v) { sfx.found(); toast(r.gained ? `${sword(r.gained, '+')} できた！` : 'できた！'); } }),
  weigh: () => once('weight', () => forms.weight!()),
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
  next: async () => { await send({ type: 'quest.next', groupId: room! }); render(); },
  approve: (_, id) => once('approve', () => approve(id)),
  'strong-call': () => { const g = group(), s = g.strong; if (s) void enter('chat', g.id).then(() => { drafts.set(`message:${g.id}`, `承認攻撃、あと${s.left}人！`); return enter('chat', g.id, 'talk'); }); },
  goal: () => { const g = view.goal; modal(`<h2>目標</h2><form data-form="goal" class="stack"><label for="goal-kg">目標の体重</label><input id="goal-kg" inputmode="decimal" placeholder="kg（なくてもOK）" value="${g?.kg ?? ''}"><label for="goal-text">ひとこと目標</label><input id="goal-text" placeholder="例: 夏の服をかっこよく着る" maxlength="${CONFIG.limits.goal}" value="${esc(g?.text ?? '')}"><button class="hot">決める</button></form><p class="hint">見えるのはじぶんだけです。</p><button data-do="close">やめる</button>`); },
  rename: () => modal(`<h2>なまえを変える</h2>${nameForm(view.me.name, '変える')}<button data-do="close">やめる</button>`),
  hunger: () => {                                // 遊びの自己確認。記録も評価もしない
    const foods = [...HUNGER_FOODS].sort(() => Math.random() - 0.5).slice(0, 4);
    modal(`<h2>今、こういう食べ物でも食べたい？</h2><div class="foods">${foods.map(f => `<span>${f}</span>`).join('')}</div><div class="two"><button data-do="hungry" data-value="1">食べたい</button><button data-do="hungry">そうでもない</button></div>`);
  },
  hungry: v => { $('sheet').innerHTML = `<h2>${v ? 'じゃあ、おなかすいてるね。食べよう' : '別のものが食べたいのかも'}</h2><p class="hint">${v ? '好きなものでOK。' : '食べても、あとにしても大丈夫。'}ここで答えたことは記録に残りません。</p><button data-do="close" class="hot">OK</button>`; },
  'new-group': () => modal(`<h2>グループを作る</h2><form data-form="group" class="line"><label class="sr" for="gname">グループの名前</label><input id="gname" placeholder="グループの名前" maxlength="${CONFIG.limits.groupName}"><button class="hot">作る</button></form><p class="hint">${remote ? '作ったら、チームの画面から仲間を呼べます。' : 'いまは1人で始まります。友だちの招待は、サーバーにつないだ後に使えます。'}</p><button data-do="close">やめる</button>`),
  close: closeModal,
  vote: (_, id) => modal(`<h2>${esc(group().members.find(m => m.id === id)!.name)}を追放投票にかける？</h2><p class="hint">本人以外の過半数が賛成すると追放。${CONFIG.voteHours}時間で締め切り。会話に流れて、本人にも見えます。</p><button class="hot" data-do="vote-start" data-id="${id}">投票を始める</button><button data-do="close">やめる</button>`),
  'vote-start': (_, id) => once('vote', async () => { closeModal(); const name = group().members.find(m => m.id === id)!.name; if (await send({ type: 'vote.start', groupId: room!, to: id })) told(id, name); }),
  'vote-agree': (_, id) => once('vote', async () => { const v = group().votes.find(x => x.id === id)!; if (await send({ type: 'vote.agree', voteId: id })) told(v.to, v.target.name); else render(); }),
  leave: () => modal(`<h2>${esc(group().name)}を抜ける？</h2><p class="hint">${group().members.length > 1 ? 'このチームで溜めた力は消えます。戻るには、もう一度招待してもらう必要があります。' : '最後の1人なので、チームごと消えます。元には戻せません。'}</p><button class="hot" data-do="leave-sure">抜ける</button><button data-do="close">やめる</button>`),
  'leave-sure': () => once('leave', () => send({ type: 'group.leave', groupId: room! })),
  code: () => once('code', async () => {
    const code = await backend.code?.(); if (!code) { toast('つながりません。もう一度ためしてね'); return; }
    codeText = code;
    modal(`<h2>引き継ぎコード</h2><p class="code">${esc(code)}</p><p class="hint">別の端末やホーム画面版の最初の画面で入れると、続きから遊べます。知っている人は誰でもあなたになれるので、人に見せないでね。</p><button class="hot" data-do="code-copy">コピーして控える</button><button data-do="close">閉じる</button>`);
  }),
  // stay: 続きの手順を読めるよう、開いたままにする
  'code-copy': async (v, _, el) => {
    try { await navigator.clipboard.writeText(codeText); } catch { el.textContent = 'コピーできない。長押しで選んで'; return; }
    storage?.setItem(SAVED, '1'); render();
    if (v === 'stay') el.textContent = 'コピーした'; else { closeModal(); toast('コピーした。メモなどに貼っておいて'); }
  },
  logout: () => modal(`<h2>ログアウトする？</h2><p>引き継ぎコードを控えていないと、<b>二度と戻れません。</b></p><button class="hot" data-do="close">やめる</button><button data-do="logout-sure">ログアウト</button>`),
  'logout-sure': async () => { await endPush(); storage?.removeItem(SAVED); logout(); },
  push: () => modal(pushHtml(view, pushNow, iphone())),
  'push-on': () => once('push', async () => {
    const sub = await pushStart(view.push.key!).catch(() => null); pushNow = await pushMode();
    if (sub && !await sendPush({ type: 'push.on', sub })) { await pushStop(); pushNow = 'off'; }
    else if (!sub && pushNow === 'off') toast('オンにできなかった。もう一度ためしてね');
    render(); modal(pushHtml(view, pushNow, iphone()));
  }),
  'push-off': () => once('push', async () => { await endPush(); render(); closeModal(); toast('この端末の通知を切った'); }),
  'push-kind': (kind, on) => once('push', async () => { if (await sendPush({ type: 'push.kind', kind: kind as PushKind, on: !!on })) modal(pushHtml(view, pushNow, iphone())); }),
  install: async () => {
    if (installer) { closeModal(); await installer.prompt(); installer = null; return; }
    const ios = iphone();
    if (!ios) { modal('<h2>ホーム画面に追加</h2><p>ブラウザの<b>メニュー</b>を開いて、<b>「ホーム画面に追加」</b>か「アプリをインストール」を選ぶ。</p><button data-do="close" class="hot">OK</button>'); return; }
    // iPhone のホーム画面版は Safari と保存場所が別。引き継ぎコードを先に控えてもらう
    const how = 'Safari の<b>共有ボタン</b>から<b>「ホーム画面に追加」</b>を選ぶ', code = remote ? await backend.code?.() : null;
    if (remote && !code) { toast('つながりません。もう一度ためしてね'); closeModal(); return; }
    codeText = code ?? '';
    modal(`<h2>ホーム画面に追加</h2>${code ? `<ol class="steps"><li>引き継ぎコードをコピー<p class="code">${esc(code)}</p><button class="hot" data-do="code-copy" data-value="stay">コピー</button></li><li>${how}</li><li>開いたら「引き継ぎコードがある」を押して貼る</li></ol><p class="hint">コードを知っている人は誰でもあなたになれるので、人に見せないでね。</p><button data-do="close">閉じる</button>`
      : `<p>${how}。</p><p class="hint">ホーム画面版は Safari と保存場所が別です。今の試作データは引き継がれず、最初からになります。</p><button data-do="close" class="hot">OK</button>`}`);
  },
  invite: (_, id) => once('invite', async () => {
    const r = await send({ type: 'group.invite', groupId: id || room! }); if (r?.type !== 'invite') return;
    // LINE の中のブラウザで登録すると、普段のブラウザと別の人になるので、外のブラウザで開かせる
    inviteLink = `${location.origin}/?join=${r.code}&openExternalBrowser=1`;
    modal(`<h2>仲間を呼ぶ</h2><p class="hint">このリンクを送ると、同じチームに入れます。${CONFIG.inviteDays}日間使えます。</p><input readonly value="${esc(inviteLink)}" aria-label="招待リンク"><button class="hot" data-do="invite-send">送る</button><button data-do="close">閉じる</button>`);
  }),
  'invite-send': async () => {
    try { if (navigator.share) await navigator.share({ text: '一緒に魔物を倒そう', url: inviteLink }); else { await navigator.clipboard.writeText(inviteLink); toast('リンクをコピーした'); } }
    catch { /* 送るのをやめた */ }
  },
  'skip-day': async () => { gains.length = 0; view = await backend.skipDay!(); closeModal(); bodyKey = ''; await go('battle'); },
  reset: async (_, __, el) => {
    if (el.dataset.sure !== '1') { el.dataset.sure = '1'; el.textContent = 'もう一度押すと全部消えます'; return; }
    gains.length = 0; view = await backend.reset!(); drafts.clear(); bodyKey = ''; await go('battle');
  },
};
document.addEventListener('click', e => {
  const el = (e.target as HTMLElement).closest<HTMLElement>('[data-do]');
  if (el) void actions[el.dataset.do!]?.(el.dataset.value ?? '', el.dataset.id ?? '', el);
});
document.addEventListener('input', e => {
  const el = e.target as HTMLInputElement;
  if (el.dataset.slide) { picked.set(el.dataset.slide as SlideKind, Number(el.value)); syncSlide(el.dataset.slide as SlideKind); }
  if (el.id === 'plan-slide') { planKcal = kcalAt(Number(el.value), view.plan!.lines); syncPlan(); }
  if (el.id === 'plan-sure') { planSure = el.checked; syncPlan(); }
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
  name: async () => { if (await send({ type: 'profile.rename', name: $<HTMLInputElement>('name').value })) { closeModal(); render(); await markRead(); if (!view.body) actions.body!('', '', document.body); } },
  goal: async () => {
    const kg = $<HTMLInputElement>('goal-kg').value.trim().replace('．', '.');
    if (await send({ type: 'goal.set', kg: kg ? Number(kg) : null, text: $<HTMLInputElement>('goal-text').value })) { closeModal(); render(); }
  },
  body: async () => {
    const num = (id: string) => Number($<HTMLInputElement>(id).value.trim().replace('．', '.') || NaN), sex = document.querySelector<HTMLInputElement>('[name=sex]:checked')?.value;
    if (!sex || [num('b-cm'), num('b-kg'), num('b-age')].some(Number.isNaN)) { toast('性別、身長、体重、年齢を入れてね'); return; }
    if (!await send({ type: 'body.set', sex: sex as 'm' | 'f', cm: num('b-cm'), age: num('b-age'), kg: num('b-kg') })) return;
    const kg = num('b-goal'); if (!Number.isNaN(kg) && kg !== view.goal?.kg) await send({ type: 'goal.set', kg, text: view.goal?.text ?? '' });
    planKcal = null; closeModal(); render();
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

// 「あと2:10で50%」を進める。時間が来たら取り直す
setInterval(() => {
  if (document.hidden || busy || tab !== 'battle' || room || sub !== 'quest') return;
  const now = Date.now(); view = { ...view, now: view.now + now - viewAt }; viewAt = now;
  if (view.cards.some(c => c.nextAt !== null && c.nextAt <= view.now)) void backend.view().then(refresh, () => {}); else render();
}, 30_000);
let waiting = false;                             // 演出の途中に届いた変化。終わったら取り直す
setInterval(() => { if (waiting && !busy && !document.hidden) { waiting = false; void backend.view().then(refresh, () => {}); } }, 600);
async function refresh(v: AppView) { if (busy) { waiting = true; return; } take(v); render(); if (!$<HTMLDialogElement>('modal').open) await markRead(); }
backend.subscribe(v => { if (!document.hidden) void refresh(v); });
document.addEventListener('visibilitychange', async () => { if (!document.hidden) await refresh(await backend.view()); });

render();
if (backend.isNew) modal(`<h2>みんなで倒す</h2><p>食事や今日の動きを記録すると、攻撃の力がたまります。力はチームのもの。<b>休む人がいると、敵が動きやすくなります。</b></p>${nameForm('', 'はじめる')}<p class="hint">${testNote()}</p>`);
else { void markRead(); if (!view.body && tab === 'battle' && !room) actions.body!('', '', document.body); }

if (joined) toast(esc(joined));
if (remote) void (async () => {
  pushNow = await pushMode(); if (tab === 'chat' && !busy) render();
  const sub: PushSub | null = view.push.key ? await pushKeep(view.push.key).catch(() => null) : null;
  if (sub) await backend.push?.({ type: 'push.on', sub });
})();
navigator.serviceWorker?.addEventListener('message', e => { if (typeof e.data?.open === 'string') void openFrom(e.data.open); });
{ const url = new URL(location.href), where = url.searchParams.get('open');
  if (where) { url.searchParams.delete('open'); history.replaceState(history.state, '', url); void openFrom(where); } }
// 新しい版が出ていたら、手が空いている時に読み込み直す
document.addEventListener('visibilitychange', async () => {
  if (document.hidden) return;
  const next = await versionNow();
  const free = !busy && !fight?.running && !$<HTMLDialogElement>('modal').open && !(document.activeElement instanceof HTMLInputElement) && !drafts.size;
  if (next && version && next !== version && free) location.reload();
});
