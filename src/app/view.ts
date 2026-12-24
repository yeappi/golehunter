import type { ReadId } from '../config.js';
import { dayKey } from '../domain/day.js';
import { grantKey, type ApSource } from '../domain/points.js';
import { actChance, daysLeft, enemyOf, isGuarded } from '../domain/quest.js';
import { publicText, type RecordKind } from '../domain/records.js';
import { groupsOf, questOf, reaches, type Attack, type Message, type Report, type StoredRecord, type User, type World } from './world.js';

export interface FeedItem { id: string; userId: string; at: number; day: string; kind: RecordKind; text: string; likes: number; liked: boolean; mine: boolean }
export interface MemberView extends User { ap: number; active: boolean; damageToday: number; damageQuest: number }
export interface QuestView {
  id: string; enemyId: string; enemyName: string; hp: number; maxHp: number; status: 'active' | 'won' | 'lost';
  daysLeft: number; guarded: boolean; menace: boolean;
}
export interface GroupView {
  id: string; name: string; members: MemberView[]; messages: Message[];
  quest: QuestView | null; attacks: Attack[]; reports: Report[];
  unread: Record<ReadId, number>; battleReadAt: number;
}
/** feed は全グループの記録を1本にしたもの。複数のグループに届いた記録も1件 */
export interface AppView { me: User; now: number; today: string; groups: GroupView[]; feed: FeedItem[]; feedUnread: number; records: (StoredRecord & { reach: number })[]; earned: ApSource[] }

/** 画面に渡してよい情報だけを取り出す。他人の実体重・非共有の記録・参加していないグループはここで落とす */
export function viewFor(w: World, userId: string, now: number): AppView {
  const today = dayKey(now);
  const mine = groupsOf(w, userId);
  const readAt = (g: string, c: ReadId) => w.reads[`${userId}:${g}:${c}`] ?? 0;
  const seen = w.records.map(r => ({ r, via: mine.filter(g => reaches(w, r, g)) })).filter(x => x.via.length);
  const isNew = (x: (typeof seen)[number], g: string) => x.r.userId !== userId && x.via.includes(g) && x.r.at > readAt(g, 'feed');
  return {
    feed: seen.sort((a, b) => b.r.at - a.r.at).slice(0, 120).map(({ r, via }): FeedItem => {
      const fans = new Set(w.likes.filter(l => l.recordId === r.id && via.includes(l.groupId)).map(l => l.userId));
      return { id: r.id, userId: r.userId, at: r.at, day: r.day, kind: r.input.kind, text: publicText(r.input, r.deltaKg),
        likes: fans.size, liked: fans.has(userId), mine: r.userId === userId };
    }),
    feedUnread: seen.filter(x => x.via.every(g => isNew(x, g))).length,
    me: w.users.find(u => u.id === userId)!, now, today,
    records: w.records.filter(r => r.userId === userId).map(r => ({ ...r, reach: mine.filter(g => reaches(w, r, g)).length })),
    earned: (['meal', 'activity', 'exercise', 'weight', 'like'] as const).filter(s => w.grants.includes(grantKey(userId, today, s))),
    groups: w.groups.filter(g => mine.includes(g.id)).map((g): GroupView => {
      const ids = w.members.filter(m => m.groupId === g.id);
      const q = questOf(w, g.id);
      const attacks = w.attacks.filter(a => a.groupId === g.id && a.questId === q?.id);
      const sum = (u: string, day?: string) => attacks.reduce((s, a) => s + (a.userId === u && (!day || a.day === day) ? a.total : 0), 0);
      const messages = w.messages.filter(m => m.groupId === g.id);
      const reports = w.reports.filter(r => r.groupId === g.id);
      const fresh = (list: { at: number; userId?: string }[], c: ReadId) => list.filter(x => x.at > readAt(g.id, c) && x.userId !== userId).length;
      return {
        id: g.id, name: g.name, messages, attacks, reports, battleReadAt: readAt(g.id, 'battle'),
        members: ids.map(m => ({ ...w.users.find(u => u.id === m.userId)!, ap: m.ap,
          active: w.grants.some(k => k.startsWith(`${m.userId}:${today}:`)), damageToday: sum(m.userId, today), damageQuest: sum(m.userId) })),
        quest: q && { id: q.id, enemyId: q.enemyId, enemyName: enemyOf(q).name, hp: q.hp, maxHp: q.maxHp, status: q.status,
          daysLeft: daysLeft(q, today), guarded: q.status === 'active' && isGuarded(q, today),
          menace: q.status === 'active' && actChance(q.usedByDay[today] ?? 0, q.members) >= 0.5 },
        unread: { chat: fresh(messages, 'chat'),
          feed: seen.filter(x => isNew(x, g.id)).length, battle: fresh(attacks, 'battle') + fresh(reports, 'battle') },
      };
    }),
  };
}
