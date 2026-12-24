import type { ChannelId } from '../config.js';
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
  id: string; name: string; members: MemberView[]; messages: Message[]; feed: FeedItem[];
  quest: QuestView | null; attacks: Attack[]; reports: Report[];
  unread: Record<ChannelId, number>; battleReadAt: number;
}
export interface AppView { me: User; now: number; today: string; groups: GroupView[]; records: (StoredRecord & { reach: number })[]; earned: ApSource[] }

/** 画面に渡してよい情報だけを取り出す。他人の実体重・非共有の記録・参加していないグループはここで落とす */
export function viewFor(w: World, userId: string, now: number): AppView {
  const today = dayKey(now);
  const mine = groupsOf(w, userId);
  return {
    me: w.users.find(u => u.id === userId)!, now, today,
    records: w.records.filter(r => r.userId === userId).map(r => ({ ...r, reach: mine.filter(g => reaches(w, r, g)).length })),
    earned: (['meal', 'activity', 'exercise', 'weight', 'like'] as const).filter(s => w.grants.includes(grantKey(userId, today, s))),
    groups: w.groups.filter(g => mine.includes(g.id)).map((g): GroupView => {
      const ids = w.members.filter(m => m.groupId === g.id);
      const q = questOf(w, g.id);
      const attacks = w.attacks.filter(a => a.groupId === g.id && a.questId === q?.id);
      const sum = (u: string, day?: string) => attacks.reduce((s, a) => s + (a.userId === u && (!day || a.day === day) ? a.total : 0), 0);
      const messages = w.messages.filter(m => m.groupId === g.id);
      const feed = w.records.filter(r => reaches(w, r, g.id)).sort((a, b) => b.at - a.at).slice(0, 80)
        .map((r): FeedItem => {
          const likes = w.likes.filter(l => l.groupId === g.id && l.recordId === r.id);
          return { id: r.id, userId: r.userId, at: r.at, day: r.day, kind: r.input.kind, text: publicText(r.input, r.deltaKg),
            likes: likes.length, liked: likes.some(l => l.userId === userId), mine: r.userId === userId };
        });
      const reports = w.reports.filter(r => r.groupId === g.id);
      const readAt = (c: ChannelId) => w.reads[`${userId}:${g.id}:${c}`] ?? 0;
      const fresh = (list: { at: number; userId?: string }[], c: ChannelId) => list.filter(x => x.at > readAt(c) && x.userId !== userId).length;
      return {
        id: g.id, name: g.name, messages, feed, attacks, reports, battleReadAt: readAt('battle'),
        members: ids.map(m => ({ ...w.users.find(u => u.id === m.userId)!, ap: m.ap,
          active: w.grants.some(k => k.startsWith(`${m.userId}:${today}:`)), damageToday: sum(m.userId, today), damageQuest: sum(m.userId) })),
        quest: q && { id: q.id, enemyId: q.enemyId, enemyName: enemyOf(q).name, hp: q.hp, maxHp: q.maxHp, status: q.status,
          daysLeft: daysLeft(q, today), guarded: q.status === 'active' && isGuarded(q, today),
          menace: q.status === 'active' && actChance(q.usedByDay[today] ?? 0, q.members) >= 0.5 },
        unread: { talk: fresh(messages.filter(m => m.channel === 'talk'), 'talk'), plan: fresh(messages.filter(m => m.channel === 'plan'), 'plan'),
          feed: fresh(feed, 'feed'), battle: fresh(attacks, 'battle') + fresh(reports, 'battle') },
      };
    }),
  };
}
