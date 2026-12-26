// 本物のサーバーで1回の通信を処理する所。通信と保存は api/ がやり、ここは状態を受け取って返すだけ
import { COLORS, CONFIG } from '../config.js';
import type { Rng } from '../domain/rng.js';
import { Rejected, type Command, type Result } from './commands.js';
import { viewFor, type AppView } from './view.js';
import { advance, apply, emptyWorld, joinGroup, startQuest, upgrade, type World } from './world.js';
import { dayKey } from '../domain/day.js';
import { newId } from './find.js';
import { addSub, dropSubs, pushOf, validSub, type PushKind, type PushSub } from './push.js';

export type Request = { type: 'view' } | { type: 'command'; cmd: Command } | { type: 'signup'; name: string; code?: string } | { type: 'code' } | { type: 'transfer'; code: string }
  | { type: 'push.on'; sub: PushSub } | { type: 'push.off'; endpoint: string } | { type: 'push.kind'; kind: PushKind; on: boolean };
export type Answer = { needSignup: true } | { code: string } | { ok: true; result: Result; view: AppView } | { ok: false; reason: string; view?: AppView };
/** 画面から送ってよい操作。これ以外は受け付けない */
const KNOWN: Record<Command['type'], true> = { 'profile.rename': true, 'goal.set': true, 'body.set': true, 'plan.set': true, 'plan.done': true, 'group.create': true, 'group.invite': true, 'group.join': true, 'group.leave': true, 'vote.start': true, 'vote.agree': true,
  'record.add': true, 'record.share': true, 'record.delete': true, 'message.send': true, 'message.react': true, 'like.toggle': true, 'member.poke': true,
  'quest.attack': true, 'quest.bet': true, 'strong.approve': true, 'quest.next': true, 'gacha.draw': true, 'item.merge': true, 'item.use': true, 'tab.read': true, 'notice.read': true, 'test.ap': true };
const BROKEN = 'うまく送れませんでした';
/** 数で来るはずの欄に、ほかの型が混ざっていないか。画面を通さず直接送られた時に備える */
function wellFormed(c: Record<string, unknown>): boolean {
  const num = (v: unknown) => v === undefined || v === null || Number.isFinite(v);
  const texts = ['name', 'text', 'groupId', 'recordId', 'messageId', 'reaction', 'to', 're', 'code', 'itemId', 'strongId', 'voteId', 'kind', 'tab'];
  if (!num(c['by']) || !num(c['line']) || !num(c['grade']) || !num(c['kg']) || texts.some(k => c[k] !== undefined && typeof c[k] !== 'string')) return false;
  if (c['type'] === 'body.set') return ['cm', 'age', 'kg'].every(k => Number.isFinite(c[k])) && typeof c['sex'] === 'string';
  if (c['type'] === 'plan.set') return Number.isInteger(c['kcal']) && typeof c['sure'] === 'boolean';
  if (c['type'] === 'plan.done') return typeof c['done'] === 'boolean';
  if (c['type'] === 'member.poke' && !Number.isInteger(c['line'])) return false;
  if (c['type'] !== 'record.add') return true;
  const i = c['input'] as Record<string, unknown> | null;
  return !!i && typeof i === 'object' && ['meal', 'activity', 'exercise', 'weight'].includes(i['kind'] as string)
    && ['size', 'level', 'minutes', 'kg'].every(k => num(i[k])) && (i['text'] === undefined || typeof i['text'] === 'string') && (i['kind'] !== 'meal' || typeof i['text'] === 'string');
}
/** 打ち間違えやすい文字を除いた32文字を16個。総当たりでは当たらない長さ */
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const plain = (code: unknown) => typeof code === 'string' ? code.toUpperCase().replace(/[^A-Z0-9]/g, '') : '';
const spaced = (code: string) => code.match(/.{4}/g)!.join('-');
/** 中身が同じか。データベースは項目の順番を並べ替えるので、順番の違いは無視する */
export function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b || Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) return a.length === (b as unknown[]).length && a.every((x, i) => same(x, (b as unknown[])[i]));
  const x = a as Record<string, unknown>, y = b as Record<string, unknown>;
  return [...new Set([...Object.keys(x), ...Object.keys(y)])].every(k => same(x[k], y[k]));
}
/** 日時だけが進んだのなら、保存し直さない */
const sameBut = (a: World, b: World) => same({ ...a, advancedAt: 0 }, { ...b, advancedAt: 0 });
/** 自分にしか関係しない操作。仲間の画面には知らせない */
const QUIET = new Set<string>(['tab.read', 'notice.read', 'goal.set', 'body.set', 'gacha.draw', 'item.merge']);

/** tell は、変わったことを知らせるチームの合言葉。loginId はログインの番号。引き継いだ端末では、利用者の番号と違う */
export function serve(saved: World | null, loginId: string, req: Request, now: number, rng: Rng): { world: World; changed: boolean; answer: Answer; tell: string[] } {
  const world = saved ? upgrade(structuredClone(saved)) : emptyWorld(now);
  const at = Math.max(now, world.advancedAt);
  const userId = Object.hasOwn(world.links ?? {}, loginId) ? world.links![loginId]! : loginId;
  advance(world, at, rng);
  const quiet = ['code', 'transfer', 'push.on', 'push.off', 'push.kind'].includes(req?.type) || req?.type === 'command' && QUIET.has(req.cmd?.type);
  const teams = (w: World) => w.members.filter(m => m.userId === userId).map(m => m.groupId);
  const done = (w: World, answer: Answer) => {
    const changed = !saved || !sameBut(saved, w), ids = new Set([...teams(world), ...teams(w)]);   // 抜けた後のチームにも知らせる
    return { world: w, changed, answer, tell: changed && !quiet ? w.groups.filter(g => ids.has(g.id)).flatMap(g => g.live ?? []) : [] };
  };
  const secretOf = (n: number) => Array.from({ length: n }, () => LETTERS[Math.floor(rng() * LETTERS.length)]).join('');
  const see = (w: World, user: string) => { for (const g of w.groups) g.live ??= secretOf(20); return viewFor(w, user, at); };
  const known = () => world.users.some(u => u.id === userId);
  if (req?.type === 'signup') {
    if (known()) return done(world, { ok: true, result: { type: 'done' }, view: see(world, userId) });
    const draft = structuredClone(world), name = typeof req.name === 'string' ? req.name.trim() : '';
    if (!name || name.length > CONFIG.limits.name) return done(world, { ok: false, reason: `なまえは1〜${CONFIG.limits.name}文字で` });
    draft.users.push({ id: userId, name, color: COLORS[draft.users.length % COLORS.length]! });
    try {
      if (req.code) joinGroup(draft, userId, String(req.code), at);
      else {                                           // 招待がなければ、自分のチームから始める
        const groupId = newId(draft, 'g'), day = dayKey(at);
        draft.groups.push({ id: groupId, name: `${name}の隊`, createdDay: day });
        draft.members.push({ groupId, userId, ap: 0, joinedAt: at });
        startQuest(draft, groupId, day, rng);
      }
    } catch (e) { if (!(e instanceof Rejected)) throw e; return done(world, { ok: false, reason: e.message }); }
    advance(draft, at, rng);
    return done(draft, { ok: true, result: { type: 'done' }, view: see(draft, userId) });
  }
  if (req?.type === 'transfer') {
    if (known()) return done(world, { ok: false, reason: 'この端末はもう登録されています' });
    const code = plain(req.code), owner = code.length === 16 ? Object.keys(world.codes ?? {}).find(u => world.codes![u] === code) : undefined;
    if (!owner) return done(world, { ok: false, reason: 'コードが違います' });
    const draft = structuredClone(world); draft.links = { ...draft.links, [loginId]: owner };
    return done(draft, { ok: true, result: { type: 'done' }, view: see(draft, owner) });
  }
  if (!known()) return done(world, { needSignup: true });
  if (req?.type === 'code') {
    const code = world.codes?.[userId] ?? secretOf(16);
    const draft = structuredClone(world); draft.codes = { ...draft.codes, [userId]: code };
    return done(draft, { code: spaced(code) });
  }
  if (req?.type === 'push.on' || req?.type === 'push.off' || req?.type === 'push.kind') {
    const draft = structuredClone(world), ok = () => done(draft, { ok: true, result: { type: 'done' }, view: see(draft, userId) });
    if (req.type === 'push.on') { if (!validSub(req.sub)) return done(world, { ok: false, reason: 'この端末には送れません', view: see(world, userId) }); addSub(draft, userId, req.sub, at); return ok(); }
    if (req.type === 'push.off') { dropSubs(draft, x => x.userId === userId && x.sub.endpoint === req.endpoint); return ok(); }
    if (!Object.hasOwn(CONFIG.push.kinds, req.kind)) return done(world, { ok: false, reason: BROKEN, view: see(world, userId) });
    const p = pushOf(draft), off = (p.off[userId] ?? []).filter(k => k !== req.kind); p.off[userId] = req.on === true ? off : [...off, req.kind];
    return ok();
  }
  if (req?.type !== 'command') return done(world, { ok: true, result: { type: 'done' }, view: see(world, userId) });
  const cmd = req.cmd, refuse = (reason: string) => done(world, { ok: false, reason, view: see(world, userId) });
  if (!cmd || typeof cmd.id !== 'string' || cmd.id.length > 80 || !Object.hasOwn(KNOWN, cmd.type) || !wellFormed(cmd as unknown as Record<string, unknown>)) return refuse(BROKEN);
  const draft = structuredClone(world);
  try {
    // 二重送信の見分けは人ごと。ほかの人の id と重なっても、結果が混ざらない
    const result = apply(draft, userId, { ...cmd, id: `${userId}:${cmd.id}` }, at, rng);
    return done(draft, { ok: true, result, view: see(draft, userId) });
  } catch (e) {
    return refuse(e instanceof Rejected ? e.message : BROKEN);   // 形のおかしな操作も、状態を変えずに断る
  }
}
