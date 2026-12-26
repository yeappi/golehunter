// サブクエスト: 今日どれが出るか、どこまで進んだか、達成した時の報酬
import { CONFIG, SOLO_SUBS, TASKS, TEAM_SUBS, type SubId } from '../config.js';
import { addDays, dayStart } from '../domain/day.js';
import { isAwake } from '../domain/points.js';
import { hasMemo } from '../domain/records.js';
import { between, seeded, type Rng } from '../domain/rng.js';
import { groupsOf, questOf, reaches, walletOf } from './find.js';
import { offerOf } from './offers.js';
import type { World } from './world.js';

export interface SubState { ids: SubId[]; got: Partial<Record<SubId, number>> }   // got: もらったコイン
export interface Progress { now: number; need: number; possible: boolean }
const keyOf = (userId: string, groupId: string, day: string) => `${userId}:${groupId}:${day}`;

const matesOf = (w: World, groupId: string, day: string) => w.members.filter(m => m.groupId === groupId && m.joinedAt < dayStart(addDays(day, 1))).map(m => m.userId);
/** 応援や煽りの相手。その日まだ何も記録していない仲間 */
export const sleeperOf = (w: World, userId: string, groupId: string, day: string) =>
  matesOf(w, groupId, day).find(u => u !== userId && !isAwake(w.grants, u, day)) ?? null;
/** ひと言返す相手の記録。いちばん新しい仲間の記録 */
export const replyTo = (w: World, userId: string, groupId: string, day: string) =>
  w.records.filter(r => r.userId !== userId && r.day === day && reaches(w, r, groupId)).at(-1) ?? null;

export function progress(w: World, id: SubId, userId: string, groupId: string, day: string): Progress {
  const S = CONFIG.subs, once = (done: boolean, possible: boolean): Progress => ({ now: done ? 1 : 0, need: 1, possible });
  const said = () => w.messages.filter(m => m.groupId === groupId && m.userId === userId && m.at >= dayStart(day) && m.at < dayStart(addDays(day, 1)));
  const hits = (who?: string) => w.attacks.filter(a => a.groupId === groupId && a.day === day && !a.auto && !a.from && !a.strong && (!who || a.userId === who)).length;
  const fighting = questOf(w, groupId)?.status === 'active', ap = () => w.members.find(m => m.groupId === groupId && m.userId === userId)?.ap ?? 0;
  const cardsLeft = () => TASKS.some(t => offerOf(w, userId, day, Math.max(w.advancedAt, dayStart(day)), t.id));
  const idled = () => w.attacks.some(a => a.groupId === groupId && a.day === day && a.auto && a.userId === userId);   // 自動で使われた分は「使い切った」に数えない
  const users = () => matesOf(w, groupId, day);
  switch (id) {
    case 'cheer': return once(said().some(m => m.to && !m.re), !!sleeperOf(w, userId, groupId, day));
    case 'poke': return once(w.pokes.some(p => p.groupId === groupId && p.from === userId && p.day === day), !!sleeperOf(w, userId, groupId, day));
    case 'reply': return once(said().some(m => m.re), !!replyTo(w, userId, groupId, day));
    case 'say': return once(said().some(m => !m.to && !m.re), true);
    case 'memo': return once(w.records.some(r => r.userId === userId && r.day === day && hasMemo(r.input)), true);
    case 'like': {
      const mine = w.likes.filter(l => l.groupId === groupId && l.userId === userId), now = mine.filter(l => l.day === day).length;
      const left = w.records.filter(r => r.userId !== userId && reaches(w, r, groupId)).slice(-30).filter(r => !mine.some(l => l.recordId === r.id)).length;
      return { now, need: S.likes, possible: now + left >= S.likes };
    }
    case 'attack': { const now = hits(userId); return { now, need: S.attacks, possible: fighting && (now + ap() >= S.attacks || cardsLeft()) }; }
    case 'useup': return once(hits(userId) > 0 && ap() === 0 && !idled(), fighting && (ap() > 0 || cardsLeft()));
    case 'all': { const u = users(); return { now: u.filter(x => isAwake(w.grants, x, day)).length, need: u.length, possible: true }; }
    case 'hits': return { now: hits(), need: Math.ceil(S.hitsPerMember * users().length), possible: true };
    case 'meals': { const u = users(); return { now: w.records.filter(r => r.day === day && r.input.kind === 'meal' && u.includes(r.userId)).length, need: S.mealsPerMember * u.length, possible: true }; }
  }
}

/** 今日のひとり用。もう出した物は変えず、できなくなった物だけ差し替える */
export function soloSubs(w: World, userId: string, groupId: string, day: string): SubState {
  const key = keyOf(userId, groupId, day), old = w.subs[key] ?? { ids: [], got: {} };
  const ok = (id: SubId) => old.got[id] !== undefined || progress(w, id, userId, groupId, day).possible;
  const ids = old.ids.map(id => ok(id) ? id : null);
  const family = (id: SubId) => SOLO_SUBS.find(s => s.id === id)!.family;
  const r = seeded(`sub:${key}`), order = SOLO_SUBS.map(s => ({ s, n: r() })).sort((a, b) => a.n - b.n).map(x => x.s);
  for (let i = 0; i < CONFIG.subs.solo; i++) if (!ids[i]) {
    // すでに条件を満たしている物は、見る前に終わってしまうので出さない
    const next = order.find(s => !ids.some(x => x && family(x) === s.family) && !old.ids.includes(s.id) && (p => p.possible && p.now < p.need)(progress(w, s.id, userId, groupId, day)));
    ids[i] = next?.id ?? null;
  }
  return { ids: ids.filter(x => x !== null), got: old.got };
}
/** 今日のみんな用。1人のグループには出さない。作った人の何番目のグループかでずらし、同じ物が並ばないようにする */
export function teamSub(w: World, groupId: string, day: string): SubId | null {
  if (matesOf(w, groupId, day).length < 2) return null;
  const owner = w.members.find(m => m.groupId === groupId)!.userId, turn = groupsOf(w, owner).indexOf(groupId);
  return TEAM_SUBS[(Math.floor(seeded(`team:${day}`)() * TEAM_SUBS.length) + turn) % TEAM_SUBS.length]!;
}
export const teamKey = (groupId: string, day: string) => `${groupId}:${day}`;

/** 出ている物を決めて残す */
export function dealSubs(w: World, userId: string, day: string) {
  for (const g of groupsOf(w, userId)) w.subs[keyOf(userId, g, day)] = soloSubs(w, userId, g, day);
}
/** 達成していれば報酬を渡す。1つにつき1回だけ */
export function claimSubs(w: World, userId: string, now: number, day: string, rng: Rng) {
  for (const g of groupsOf(w, userId)) {
    const s = w.subs[keyOf(userId, g, day)];
    for (const id of s?.ids ?? []) {
      const p = progress(w, id, userId, g, day);
      if (s!.got[id] !== undefined || p.now < p.need) continue;
      const coins = between(rng, ...CONFIG.subs.coins), wallet = w.wallets[userId] = walletOf(w, userId);
      s!.got[id] = coins; wallet.coins += coins;
    }
    const team = teamSub(w, g, day);
    if (!team || w.teamDone[teamKey(g, day)]) continue;
    const p = progress(w, team, userId, g, day);
    if (p.now < p.need) continue;
    w.teamDone[teamKey(g, day)] = now;
    for (const u of matesOf(w, g, day)) (w.wallets[u] = walletOf(w, u)).tickets++;
  }
}
