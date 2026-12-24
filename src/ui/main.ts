import type { Command, Result } from '../app/commands.js';
import type { AppView } from '../app/view.js';
import { CHANNELS, CONFIG, type ChannelId } from '../config.js';
import type { RecordInput } from '../domain/records.js';
import { LocalBackend } from '../data/local/backend.js';
import type { Backend, TestTools } from '../data/backend.js';
import { Stage } from './battle.js';
import { esc, icon, sword } from './html.js';
import { alliesHtml, battleFrame, foeHtml, logHtml, reportHtml } from './screens/battle.js';
import { chatBody, chatDock } from './screens/chat.js';
import { feedBody } from './screens/feed.js';
import { railHtml, sideHtml } from './screens/menu.js';
import { roomBody, roomDock, type Tray } from './screens/room.js';

const storage = (() => { try { return window.localStorage; } catch { return null; } })();
const backend: Backend & TestTools = new LocalBackend(storage);

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
type Place = { at: 'room' } | { at: 'group'; channel: ChannelId };

let view: AppView = await backend.view();
let groupId = view.groups[0]!.id;
let place: Place = { at: 'group', channel: 'talk' };
let openId: string | null = null;
let tray: Tray = view.earned.includes('activity') ? null : 'activity';
let level: number | null = null;
let allOpen = false;
const drafts = new Map<string, string>();
let dockKey = '', bodyKey = '';

const group = () => view.groups.find(g => g.id === groupId) ?? view.groups[0]!;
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
function render(force = false) {
  const g = group();
  put($('rail'), railHtml(view, place.at === 'room' ? 'room' : g.id));
  put($('side'), sideHtml(view, g, place.at === 'group' ? place.channel : null));
  const channel = place.at === 'group' ? CHANNELS.find(c => c.id === (place as { channel: ChannelId }).channel)! : null;
  $('title').textContent = channel ? `# ${channel.name}` : 'じぶんの部屋';
  $('sub').textContent = channel ? `${g.name}・${g.members.length}人` : `書くと${view.groups.length > 1 ? '全グループ' : 'グループ'}に届く`;
  $('ap').innerHTML = sword(g.members.find(m => m.id === view.me.id)!.ap);
  const others = view.groups.some(x => Object.entries(x.unread).some(([c, n]) => n && !(x.id === g.id && channel?.id === c)));
  $('menu').classList.toggle('fresh', others);

  const body = $('body'), key = channel ? `${g.id}:${channel.id}` : 'room';
  const moved = key !== bodyKey, atEnd = body.scrollHeight - body.scrollTop - body.clientHeight < 60;
  bodyKey = key;
  if (channel?.type === 'battle') { if (moved) put(body, battleFrame); renderBattle(moved); }
  else {
    stage?.stop(); stage = null;
    put(body, !channel ? roomBody(view, openId) : channel.type === 'feed' ? feedBody(g, view.today) : chatBody(g, channel.id as 'talk' | 'plan', view.me.id, view.today, openId));
  }
  if (moved) body.scrollTop = 0;
  if (channel?.type !== 'feed' && channel?.type !== 'battle' && (moved || atEnd || force)) body.scrollTop = body.scrollHeight;

  // 入力欄は、打っている途中で作り直さない
  const nextDock = !channel ? `room:${tray}:${level}:${view.earned.join()}` : channel.type === 'chat' ? key : 'none';
  if (nextDock !== dockKey) {
    dockKey = nextDock;
    $('dock').innerHTML = !channel ? roomDock(view, tray, level, draft) : channel.type === 'chat' ? chatDock(channel.name, draft('message')) : '';
  }
}

async function go(next: Place, nextGroup = groupId) {
  if (busy) return;
  groupId = nextGroup; place = next; openId = null;
  drawer(false);
  render();
  await markRead();
}
async function markRead() {
  if (place.at !== 'group' || document.hidden) return;
  const { channel } = place;
  if (channel === 'battle') { await openBattle(); return; }
  if (group().unread[channel]) { await send({ type: 'channel.read', groupId, channel }); render(); }
}
function drawer(open: boolean) {
  document.body.classList.toggle('drawer', open);
  $('menu').setAttribute('aria-expanded', String(open));
}

// ---- 討伐 ----
let stage: Stage | null = null;
let busy = false, skip = false;
let resolvePush: (() => void) | null = null;

function renderBattle(fresh: boolean, hp = group().quest?.hp ?? 0) {
  const g = group(), q = g.quest; if (!q) return;
  if (fresh || !stage) { stage?.stop(); stage = new Stage($<HTMLCanvasElement>('stage')); stage.start(); }
  $('allies').innerHTML = alliesHtml(g, allOpen);
  if (busy) return;
  const mine = g.members.find(m => m.id === view.me.id)!;
  stage.fighters = [mine, ...g.members.filter(m => m !== mine)];
  stage.enemy = q.enemyId; stage.defeated = q.status === 'won'; stage.menace = q.menace; stage.guarded = q.guarded;
  $('foe').innerHTML = foeHtml(g, hp);
  put($('log'), logHtml(g, view.today));
  const btn = $<HTMLButtonElement>('attack'), active = q.status === 'active', empty = active && mine.ap < CONFIG.attackCost;
  btn.className = empty ? 'quiet' : ''; btn.disabled = false;
  btn.dataset.do = !active ? 'next' : empty ? 'room' : 'attack';
  btn.textContent = !active ? '次の敵へ' : empty ? '記録して力をためる' : 'ATTACK';
  $('skip').hidden = true;
}
function lock() { busy = true; skip = false; const b = $<HTMLButtonElement>('attack'); b.disabled = true; b.textContent = '…'; b.className = 'quiet'; $('skip').hidden = false; }
function showHp(hp: number) { $('foe').innerHTML = foeHtml(group(), hp); }

/** 開いた時に、留守中の仲間の攻撃を流してから結果を見せる */
async function openBattle() {
  const g = group(), since = g.battleReadAt;
  const missed = g.attacks.filter(a => a.at > since && a.userId !== view.me.id);
  const reports = g.reports.filter(r => r.at > since);
  if (!missed.length && !reports.length) return;
  await send({ type: 'channel.read', groupId, channel: 'battle' });
  const shown = missed.slice(-6);
  if (shown.length && g.quest && stage) {
    let hp = Math.min(g.quest.maxHp, g.quest.hp + shown.reduce((s, a) => s + a.total, 0));
    const actor = stage;
    actor.defeated = false; showHp(hp); lock();
    for (const a of shown) { await actor.replay(a.userId, a, () => skip); showHp(hp = Math.max(g.quest.hp, hp - a.total)); }
    busy = false;
  }
  render();
  if (reports.length) modal(`<h2>留守のあいだに</h2>${reports.slice(-3).reverse().map(r => reportHtml(group(), r, view.today)).join('')}<button data-do="close" class="hot">OK</button>`);
}

async function strike() {
  if (busy || !stage) return;
  busy = true;                                   // 連打で2回送らない
  const r = await send({ type: 'quest.attack', groupId });
  if (r?.type !== 'attack') { busy = false; render(); return; }
  const actor = stage, { attack, hpBefore } = r; // 結果はもう確定して保存済み。以下は見せ方だけ
  lock(); showHp(hpBefore); $('allies').innerHTML = alliesHtml(group(), allOpen);
  await actor.play(view.me.id, attack, () => new Promise<void>(done => {
    const btn = $<HTMLButtonElement>('attack');
    btn.disabled = false; btn.textContent = 'PUSH'; btn.className = 'push'; btn.dataset.do = 'push';
    const finish = () => { clearTimeout(timer); resolvePush = null; btn.disabled = true; btn.textContent = '…'; btn.className = 'quiet'; done(); };
    const timer = window.setTimeout(finish, 2500);
    resolvePush = finish;
  }), () => skip, dealt => showHp(Math.max(0, hpBefore - dealt)));
  busy = false;
  const won = group().reports.find(x => x.kind === 'won' && x.questId === attack.questId);
  await send({ type: 'channel.read', groupId, channel: 'battle' });
  render();
  if (won) modal(`${reportHtml(group(), won, view.today)}<button data-do="close" class="hot">OK</button>`);
}

// ---- 重ねて出す画面 ----
let lastFocus: HTMLElement | null = null;
function modal(html: string) { lastFocus = document.activeElement as HTMLElement; $('sheet').innerHTML = html; $<HTMLDialogElement>('modal').showModal(); }
function closeModal() { $<HTMLDialogElement>('modal').close(); lastFocus?.focus?.(); }
const testNote = `仲間は仮のキャラで、記録と会話はこのブラウザの中だけにあります。${backend.persistent ? '' : '<b>この環境では保存できず、閉じると消えます。</b>'}`;
const profileHtml = () => `<h2>じぶん</h2><form data-form="name" class="line"><label class="sr" for="name">なまえ</label><input id="name" value="${esc(view.me.name)}" maxlength="${CONFIG.limits.name}"><button class="hot">変える</button></form>
  <div class="test"><h3>試作版の道具</h3><p class="hint">${testNote}</p><button data-do="skip-day">1日進める</button><button data-do="reset">最初からやり直す</button></div><button data-do="close">閉じる</button>`;

// ---- 操作 ----
async function record(input: RecordInput, clear?: string) {
  const r = await send({ type: 'record.add', input });
  if (r?.type !== 'ap') return;
  if (clear) { drafts.delete(clear); dockKey = ''; }
  if (input.kind !== 'meal') { tray = null; level = null; }
  render(true);
  toast(r.gained ? `${sword(r.gained, '+')} みんなの力になった` : '記録した');
}

const actions: Record<string, (value: string, id: string, el: HTMLElement) => unknown> = {
  menu: () => drawer(!document.body.classList.contains('drawer')),
  room: () => { tray = view.earned.includes('activity') ? null : 'activity'; return go({ at: 'room' }); },
  group: v => { if (busy) return; groupId = v; if (place.at === 'room') place = { at: 'group', channel: 'talk' }; openId = null; render(); if (matchMedia('(min-width:800px)').matches) return markRead(); },
  channel: v => go({ at: 'group', channel: v as ChannelId }),
  open: (_, id) => { openId = openId === id ? null : id; render(); },
  react: async (reaction, messageId) => { await send({ type: 'message.react', messageId, reaction }); openId = null; render(); },
  like: async (_, recordId) => { const r = await send({ type: 'like.toggle', groupId, recordId }); render(); if (r?.type === 'ap' && r.gained) toast(`${sword(r.gained, '+')} いいねの分`); },
  tray: v => { tray = tray === v ? null : v as Tray; render(); },
  activity: v => record({ kind: 'activity', level: Number(v) }),
  level: v => { level = Number(v); render(); },
  share: async (v, recordId) => { await send({ type: 'record.share', recordId, shared: v === '1' }); openId = null; render(); },
  delete: async (_, recordId, el) => {
    if (el.dataset.sure !== '1') { el.dataset.sure = '1'; el.textContent = 'もう一度押すと消えます'; return; }
    await send({ type: 'record.delete', recordId }); openId = null; render();
  },
  attack: strike,
  push: () => resolvePush?.(),
  skip: () => { skip = true; resolvePush?.(); },
  next: async () => { await send({ type: 'quest.next', groupId }); render(); },
  allies: () => { allOpen = !allOpen; $('allies').innerHTML = alliesHtml(group(), allOpen); },
  profile: () => modal(profileHtml()),
  'new-group': () => modal(`<h2>グループを作る</h2><form data-form="group" class="line"><label class="sr" for="gname">グループの名前</label><input id="gname" placeholder="グループの名前" maxlength="${CONFIG.limits.groupName}"><button class="hot">作る</button></form><p class="hint">いまは1人で始まります。友だちの招待は、サーバーにつないだ後に使えます。</p><button data-do="close">やめる</button>`),
  close: closeModal,
  'skip-day': async () => { view = await backend.skipDay(); closeModal(); tray = 'activity'; dockKey = ''; await go({ at: 'group', channel: 'battle' }); },
  reset: async (_, __, el) => {
    if (el.dataset.sure !== '1') { el.dataset.sure = '1'; el.textContent = 'もう一度押すと全部消えます'; return; }
    view = await backend.reset(); drafts.clear(); dockKey = ''; closeModal(); groupId = view.groups[0]!.id; await go({ at: 'group', channel: 'talk' });
  },
};
document.addEventListener('click', e => {
  const el = (e.target as HTMLElement).closest<HTMLElement>('[data-do]');
  if (el) void actions[el.dataset.do!]?.(el.dataset.value ?? '', el.dataset.id ?? '', el);
});
document.addEventListener('input', e => {
  const el = e.target as HTMLInputElement;
  if (el.dataset.draft) drafts.set(el.dataset.draft, el.value);
});

const forms: Record<string, () => unknown> = {
  meal: () => { const text = draft('meal').trim(); if (text) return record({ kind: 'meal', text }, 'meal'); },
  exercise: () => { if (level === null) { toast('きつさを選んでね'); return; } const m = draft('minutes').trim(); return record({ kind: 'exercise', level, minutes: m ? Number(m) : null }, 'minutes'); },
  weight: () => record({ kind: 'weight', kg: Number(draft('kg').replace('．', '.')) }, 'kg'),
  message: async () => {
    const text = draft('message').trim(); if (!text || place.at !== 'group' || (place.channel !== 'talk' && place.channel !== 'plan')) return;
    drafts.delete('message'); $<HTMLInputElement>('message').value = '';
    if (await send({ type: 'message.send', groupId, channel: place.channel, text })) render(true);
  },
  name: async () => { if (await send({ type: 'profile.rename', name: $<HTMLInputElement>('name').value })) { closeModal(); render(); await markRead(); } },
  group: async () => { const r = await send({ type: 'group.create', name: $<HTMLInputElement>('gname').value }); if (r?.type === 'group') { closeModal(); await go({ at: 'group', channel: 'battle' }, r.groupId); } },
};
const sending = new Set<string>();
document.addEventListener('submit', async e => {
  e.preventDefault();
  const name = (e.target as HTMLElement).dataset.form;
  if (!name || sending.has(name)) return;        // 送信中の二度押しを無視
  sending.add(name);
  try { await forms[name]?.(); } finally { sending.delete(name); }
});

// 左右スワイプでメニューを開閉
let touch: { x: number; y: number } | null = null;
document.addEventListener('touchstart', e => { touch = { x: e.touches[0]!.clientX, y: e.touches[0]!.clientY }; }, { passive: true });
document.addEventListener('touchend', e => {
  if (!touch || $<HTMLDialogElement>('modal').open) return;
  const dx = e.changedTouches[0]!.clientX - touch.x, dy = e.changedTouches[0]!.clientY - touch.y;
  if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.8) drawer(dx > 0);
}, { passive: true });
$('scrim').addEventListener('click', () => drawer(false));
document.addEventListener('keydown', e => { if (e.key === 'Escape') drawer(false); });

async function refresh(v: AppView) { if (busy) return; view = v; render(); if (!$<HTMLDialogElement>('modal').open) await markRead(); }
backend.subscribe(v => { if (!document.hidden) void refresh(v); });
document.addEventListener('visibilitychange', async () => { if (!document.hidden) await refresh(await backend.view()); });

$('menu').innerHTML = icon.menu;
render();
if (backend.isNew) modal(`<h2>みんなで倒す</h2><p>食べたものや今日の動きを書くと、攻撃の力がたまります。力はチームのもの。<b>休む人がいると、敵が動きやすくなります。</b></p>
  <form data-form="name" class="line"><label class="sr" for="name">なまえ</label><input id="name" placeholder="なまえ" maxlength="${CONFIG.limits.name}"><button class="hot">はじめる</button></form><p class="hint">${testNote}</p>`);
else void markRead();
