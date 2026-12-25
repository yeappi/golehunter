// 本物のサーバーで1回の通信を処理する所。通信と保存は api/ がやり、ここは状態を受け取って返すだけ
import { COLORS, CONFIG } from '../config.js';
import type { Rng } from '../domain/rng.js';
import { Rejected, type Command, type Result } from './commands.js';
import { viewFor, type AppView } from './view.js';
import { advance, apply, emptyWorld, joinGroup, startQuest, upgrade, type World } from './world.js';
import { dayKey } from '../domain/day.js';
import { newId } from './find.js';

export type Request = { type: 'view' } | { type: 'command'; cmd: Command } | { type: 'signup'; name: string; code?: string } | { type: 'code' } | { type: 'transfer'; code: string };
export type Answer = { needSignup: true } | { code: string } | { ok: true; result: Result; view: AppView } | { ok: false; reason: string; view?: AppView };
/** 画面から送ってよい操作。これ以外は受け付けない */
const KNOWN: Record<Command['type'], true> = { 'profile.rename': true, 'goal.set': true, 'group.create': true, 'group.invite': true, 'group.join': true, 'group.leave': true, 'vote.start': true, 'vote.agree': true,
  'record.add': true, 'record.share': true, 'record.delete': true, 'message.send': true, 'message.react': true, 'like.toggle': true, 'member.poke': true,
  'quest.attack': true, 'quest.bet': true, 'strong.approve': true, 'quest.next': true, 'gacha.draw': true, 'item.merge': true, 'item.use': true, 'tab.read': true, 'notice.read': true };
const BROKEN = 'うまく送れませんでした';
/** 数で来るはずの欄に、ほかの型が混ざっていないか。画面を通さず直接送られた時に備える */
function wellFormed(c: Record<string, unknown>): boolean {
  const num = (v: unknown) => v === undefined || v === null || Number.isFinite(v);
  const texts = ['name', 'text', 'groupId', 'recordId', 'messageId', 'reaction', 'to', 're', 'code', 'itemId', 'strongId', 'voteId', 'kind', 'tab'];
  if (!num(c['line']) || !num(c['grade']) || !num(c['kg']) || texts.some(k => c[k] !== undefined && typeof c[k] !== 'string')) return false;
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
/** 日時だけが進んだのなら、保存し直さない */
const sameBut = (a: World, b: World) => JSON.stringify({ ...a, advancedAt: 0 }) === JSON.stringify({ ...b, advancedAt: 0 });

/** loginId はログインの番号。引き継いだ端末では、利用者の番号と違う */
export function serve(saved: World | null, loginId: string, req: Request, now: number, rng: Rng): { world: World; changed: boolean; answer: Answer } {
  const world = saved ? upgrade(structuredClone(saved)) : emptyWorld(now);
  const at = Math.max(now, world.advancedAt);
  const userId = Object.hasOwn(world.links ?? {}, loginId) ? world.links![loginId]! : loginId;
  advance(world, at, rng);
  const done = (w: World, answer: Answer) => ({ world: w, changed: !saved || !sameBut(saved, w), answer });
  const known = () => world.users.some(u => u.id === userId);
  if (req?.type === 'signup') {
    if (known()) return done(world, { ok: true, result: { type: 'done' }, view: viewFor(world, userId, at) });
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
    return done(draft, { ok: true, result: { type: 'done' }, view: viewFor(draft, userId, at) });
  }
  if (req?.type === 'transfer') {
    if (known()) return done(world, { ok: false, reason: 'この端末はもう登録されています' });
    const code = plain(req.code), owner = code.length === 16 ? Object.keys(world.codes ?? {}).find(u => world.codes![u] === code) : undefined;
    if (!owner) return done(world, { ok: false, reason: 'コードが違います' });
    const draft = structuredClone(world); draft.links = { ...draft.links, [loginId]: owner };
    return done(draft, { ok: true, result: { type: 'done' }, view: viewFor(draft, owner, at) });
  }
  if (!known()) return done(world, { needSignup: true });
  if (req?.type === 'code') {
    const code = world.codes?.[userId] ?? Array.from({ length: 16 }, () => LETTERS[Math.floor(rng() * LETTERS.length)]).join('');
    const draft = structuredClone(world); draft.codes = { ...draft.codes, [userId]: code };
    return done(draft, { code: spaced(code) });
  }
  if (req?.type !== 'command') return done(world, { ok: true, result: { type: 'done' }, view: viewFor(world, userId, at) });
  const cmd = req.cmd, refuse = (reason: string) => done(world, { ok: false, reason, view: viewFor(world, userId, at) });
  if (!cmd || typeof cmd.id !== 'string' || cmd.id.length > 80 || !Object.hasOwn(KNOWN, cmd.type) || !wellFormed(cmd as unknown as Record<string, unknown>)) return refuse(BROKEN);
  const draft = structuredClone(world);
  try {
    // 二重送信の見分けは人ごと。ほかの人の id と重なっても、結果が混ざらない
    const result = apply(draft, userId, { ...cmd, id: `${userId}:${cmd.id}` }, at, rng);
    return done(draft, { ok: true, result, view: viewFor(draft, userId, at) });
  } catch (e) {
    return refuse(e instanceof Rejected ? e.message : BROKEN);   // 形のおかしな操作も、状態を変えずに断る
  }
}
