import { CONFIG, MEAL_SIZES, TASKS, PLACES, POKES, SOLO_SUBS, type PlaceId, type ReadId, type SlotId, type SubId } from '../config.js';
import { addDays, dayKey, dayStart } from '../domain/day.js';
import { handOf } from '../domain/dice.js';
import { planName, riskOf, type Body, type Lines } from '../domain/goal.js';
import { grantKey, isAwake } from '../domain/points.js';
import { actChance, daysLeft, enemyOf, gaugeParts, isGuarded } from '../domain/quest.js';
import { KIND_LABEL, publicText, type RecordKind } from '../domain/records.js';
import { itemDays, itemName, type Item } from '../domain/items.js';
import { walletOf } from './find.js';
import { bodyOf, doneFrom, linesFor, nextHigh, offerOf, planOn, settled } from './offers.js';
import { progress, replyTo, sleeperOf, soloSubs, teamKey, teamSub } from './subs.js';
import { groupsOf, missedOf, questOf, reaches, type Attack, type Goal, type Message, type Report, type StoredRecord, type Strong, type Use, type Exit, type User, type Vote, type World, isOwner, votesFor } from './world.js';
import type { PushKind } from './push.js';

export interface FeedItem { id: string; userId: string; at: number; kind: RecordKind; text: string; likes: number; liked: boolean; mine: boolean; woke: boolean }   // woke: その日の1件目
export interface PokeView { id: string; from: string; to: string; at: number; line: number; text: string; today: boolean }
/** サブクエスト。got は達成した時のコイン（みんな用は0）で、まだなら null */
export interface SubView { id: SubId; team: boolean; now: number; need: number; got: number | null }
/** 承認攻撃。todo: じぶんの承認を待っている */
export interface StrongView extends Strong { left: number; mine: boolean; todo: boolean }
/** 追放投票。だれが賛成したかは出さず、数だけ渡す。todo: じぶんがまだ賛成していない */
export interface VoteView extends Omit<Vote, 'ok'> { target: User; yes: number; need: number; todo: boolean; onMe: boolean }
export interface ExitView extends Exit { user: User }
/** 会話の1件。about は返事をした記録の、見せてよい文章 */
export interface MessageView extends Message { about: string | null }
/** 続けて行った攻撃をまとめたもの */
export interface Raid { questId: string; enemyName: string; userId: string; at: number; day: string; count: number; total: number; auto: boolean; feats: string[] }   // feats: 自慢できる出来事
export interface MemberView extends User { ap: number; active: boolean; damageToday: number; damageQuest: number;
  damageAll: number; mvp: number; guilty: number; pillow: number; gifted: boolean;
  plan: { name: string; done: boolean | null } | null }   // このグループでの通算。plan は今日の食べる量。数字は渡さず、危ない量の日は出さない
/** 倍プッシュの途中。hint は次の出目の信頼度（0なし 1緑 2赤）。目そのものは渡さない */
export interface BetView { now: number; won: number; hint: number }
export interface QuestView {
  id: string; enemyId: string; enemyName: string; hp: number; maxHp: number; status: 'active' | 'won' | 'lost';
  daysLeft: number; guarded: boolean; menace: boolean; stars: number;
  place: PlaceId; parts: number;   // 戦場とゲージの本数
  asleep: boolean; whetted: boolean; spirit: boolean; bet: BetView | null;   // 今夜は動かない／じぶんの次の攻撃が会心
}
export interface ReportView extends Report { enemyId: string; enemyName: string; sleepers: string; culprits: string[]; mvps: string[] }   // 名前にしたもの
export interface GroupView {
  id: string; name: string; members: MemberView[]; messages: MessageView[]; feed: FeedItem[]; raids: Raid[]; pokes: PokeView[]; uses: Use[]; strongs: StrongView[]; strong: StrongView | null;   // strong: いま承認を待っているもの
  subs: SubView[]; sleeper: User | null; reply: { recordId: string; from: User; text: string } | null;   // 応援と返事の相手
  quest: QuestView | null; attacks: Attack[]; reports: ReportView[];
  unread: Record<'battle' | 'chat', number> & { moved: boolean };   // moved: 会話以外に、新しい記録がある
  battleReadAt: number;
  votes: VoteView[]; exits: ExitView[];
}
export type NoticeView = { id: string; at: number; groupId: string; groupName: string } & (
  | { kind: 'like' | 'react' | 'poke'; from: User; text: string; reaction: string }
  | { kind: 'mention'; from: User; text: string; reply: boolean }
  | { kind: 'strong'; from: User; strong: StrongView; waited: string }
  | { kind: 'heal'; from: User; n: number; later: boolean } | { kind: 'gift'; from: User }
  | { kind: 'vote'; from: User; vote: VoteView } | { kind: 'kicked' }
  | { kind: 'expire'; text: string } | { kind: 'team' }
  | { kind: 'report'; report: ReportView });
export interface CareerView {
  damage: number; hits: number; best: number; kills: number; mvp: number; guilty: number; slept: number;
  groups: { id: string; name: string; won: number; lost: number; mine: number; total: number; worst: string }[];   // worst: 戦犯が最多の人
  killsBy: Record<string, number>; met: string[]; results: (ReportView & { groupName: string })[];
}
/** 自分の今日のカード。expect は今記録した時の期待度で、報酬がもうなければ null。nextAt は高い報酬に戻る時刻。got は1日1回の物の結果 */
export interface CardView { id: SlotId; expect: number | null; high: boolean; mark: string; nextAt: number | null; got: number | null }
/** 今日の目標。eaten は量を選んで記録した食事の合計、streak は昨日までに少なすぎる量が続いた日数。over は直近で多かった日数と、続けた時に1年で増える体重 */
export interface GoalCardView { lines: Lines; kcal: number | null; done: boolean | null; add: number; last: number | null; eaten: number; meals: number; streak: number; doneFrom: number; over: { days: number; yearKg: number } }
export interface AppView {
  live: string[];                    // 自分のチームの知らせを受け取る合言葉。仮サーバーでは空
  push: { key: string | null; off: PushKind[] };   // key は、送る側（LIFEBOOK）がつながるまで null
  owner: boolean;                    // 動作確認の道具を出すか
  me: User; now: number; today: string; groups: GroupView[]; records: (StoredRecord & { reach: number })[]; cards: CardView[];
  notices: NoticeView[]; noticeUnread: number; noticeReadAt: number; goal: Goal | null; body: Body | null; plan: GoalCardView | null; career: CareerView;
  wallet: { coins: number; tickets: number; items: (Item & { left: number })[]; seals: Record<string, number> };   // 期限が近い順。じぶんの分だけ
}

/** 攻撃を1回ずつ流すと会話が埋もれるので、10分以内に続いた分は1件にする */
function raidsOf(attacks: Attack[], nameOf: (questId: string) => string, userName: (id: string) => string): Raid[] {
  const chain = new Map<string, number>();
  for (const a of attacks) if (a.from) chain.set(a.from, (chain.get(a.from) ?? 0) + 1);
  const featsOf = (a: Attack): string[] => [
    ...(a.dice?.length === 3 && !a.auto && handOf(a.dice).hand === 'pin' ? ['ピンゾロ'] : []), ...(a.kind === 'slay' ? ['一撃必殺'] : []), ...(a.foeHeal ? [`ヒフミで敵が${a.foeHeal}回復`] : []),
    ...(a.extra === 'rush' && (chain.get(a.id) ?? 0) > 1 ? [`${chain.get(a.id)}連チャン`] : []), ...((a.bet ?? 0) > 1 ? [`倍プッシュ×${2 ** a.bet!}`] : []),
    ...(a.gift ? [`${userName(a.gift)}へ置き土産`] : []), ...(a.heal?.to === 'all' ? ['みんなの力+1'] : a.heal?.user ? [`${userName(a.heal.user)}に力+${a.heal.n}`] : []),
    ...(typeof a.end === 'string' ? [`${userName(a.end)}が寝ててリレー中断`] : [])];
  const raids: Raid[] = [], latest = new Map<string, Raid>();
  for (const a of attacks) {
    if (a.strong) continue;                     // 承認攻撃は、引いた時の行に結果を出す
    const auto = !!a.auto, last = latest.get(a.userId);
    if (last && last.auto === auto && last.questId === a.questId && last.day === a.day && a.at - last.at < 10 * 60_000) { if (!a.from) last.count++; last.total += a.total; last.at = a.at; last.feats.push(...featsOf(a)); continue; }
    const raid = { questId: a.questId, enemyName: nameOf(a.questId), userId: a.userId, at: a.at, day: a.day, count: 1, total: a.total, auto, feats: featsOf(a) };
    raids.push(raid); latest.set(a.userId, raid);
  }
  return raids;
}

function sharedPlan(w: World, userId: string, today: string): MemberView['plan'] {
  const p = planOn(w, userId, today), l = linesFor(w, userId);
  return p && l && riskOf(p.kcal, l) < 1 ? { name: planName(p.kcal, l), done: p.done } : null;
}
function goalCard(w: World, userId: string, today: string): GoalCardView | null {
  const lines = linesFor(w, userId); if (!lines) return null;
  const sizesOn = (day: string) => w.records.flatMap(r => r.userId === userId && r.day === day && r.input.kind === 'meal' && r.input.size != null ? [MEAL_SIZES[r.input.size]![2] as number] : []);
  const sum = (list: number[]) => list.reduce((a, b) => a + b, 0), p = planOn(w, userId, today), sizes = sizesOn(today), O = CONFIG.over;
  // 決めた量と食べた記録の、多い方で数える。どちらもない日は標準どおりとみなす
  const extras = Array.from({ length: O.days }, (_, i) => { const d = addDays(today, -i), n = Math.max(planOn(w, userId, d)?.kcal ?? 0, sum(sizesOn(d))); return n ? n - lines.mid : 0; });
  const goal = w.goals[userId]?.kg ?? null, gaining = goal !== null && goal > bodyOf(w, userId)!.kg;     // 増やしたい人には出さない
  const over = { days: gaining ? 0 : extras.filter(n => n >= O.extra).length, yearKg: Math.round(sum(extras) / O.days / 100 * O.yearKg) };
  let streak = 0; for (let d = addDays(today, -1); ; d = addDays(d, -1)) { const x = planOn(w, userId, d); if (!x || riskOf(x.kcal, lines) < 1) break; streak++; }
  return { lines, kcal: p?.kcal ?? null, done: p?.done ?? null, add: p?.add ?? 0, last: w.plans[userId]?.filter(x => x.day < today).at(-1)?.kcal ?? null, eaten: sum(sizes), meals: sizes.length, streak, doneFrom: doneFrom(today), over };
}
/** 画面に渡してよい情報だけを取り出す。他人の実体重・目標・お知らせ・非共有の記録・参加していないグループはここで落とす */
export function viewFor(w: World, userId: string, now: number): AppView {
  const today = dayKey(now);
  const mine = groupsOf(w, userId);
  const userOf = (id: string) => w.users.find(u => u.id === id)!;
  const enemyName = (questId: string) => { const q = w.quests.find(x => x.id === questId); return q ? enemyOf(q).name : '敵'; };
  const nameOf = (id: string) => w.users.find(u => u.id === id)?.name ?? '？';
  const firsts = new Map<string, string>();
  for (const r of w.records) if (!firsts.has(r.userId + r.day)) firsts.set(r.userId + r.day, r.id);
  const groups = w.groups.filter(g => mine.includes(g.id)).map((g): GroupView => {
    const ids = w.members.filter(m => m.groupId === g.id), joinedAt = ids.find(m => m.userId === userId)!.joinedAt;
    const q = questOf(w, g.id);
    const all = w.attacks.filter(a => a.groupId === g.id), attacks = all.filter(a => a.questId === q?.id);
    const sum = (u: string, day?: string) => attacks.reduce((s, a) => s + (a.userId === u && (!day || a.day === day) ? a.total : 0), 0);
    const messages = w.messages.filter(m => m.groupId === g.id).map((m): MessageView => {
      const r = m.re === undefined ? null : w.records.find(x => x.id === m.re && reaches(w, x, g.id));
      return { ...m, about: m.re === undefined ? null : r ? `${nameOf(r.userId)}の${KIND_LABEL[r.input.kind]} ${publicText(r.input, r.deltaKg)}` : '見られない記録' }; });
    const solo = soloSubs(w, userId, g.id, today), team = teamSub(w, g.id, today), asleep = sleeperOf(w, userId, g.id, today), said = replyTo(w, userId, g.id, today);
    const subs = [...solo.ids, ...(team ? [team] : [])].map((id): SubView => { const p = progress(w, id, userId, g.id, today), mine = SOLO_SUBS.some(s => s.id === id);
      const got = mine ? solo.got[id] ?? null : w.teamDone[teamKey(g.id, today)] ? 0 : null;
      return { id, team: !mine, now: got === null ? Math.min(p.now, p.need) : p.need, need: p.need, got }; });
    const reports = w.reports.filter(r => r.groupId === g.id && r.at >= joinedAt)
      .map((r): ReportView => ({ ...r, enemyId: w.quests.find(x => x.id === r.questId)?.enemyId ?? 'moth', enemyName: enemyName(r.questId), culprits: r.culprit.map(nameOf), mvps: r.mvp.map(nameOf),
        sleepers: r.asleep.length > 1 && r.asleep.length >= ids.length ? '全員' : r.asleep.length > 2 ? `${nameOf(r.asleep[0]!)}たち${r.asleep.length}人` : r.asleep.map(nameOf).join('と') }));
    const feed = w.records.filter(r => reaches(w, r, g.id)).slice(-120).map((r): FeedItem => {
      const likes = w.likes.filter(l => l.groupId === g.id && l.recordId === r.id);
      return { id: r.id, userId: r.userId, at: r.at, kind: r.input.kind, text: publicText(r.input, r.deltaKg),
        likes: likes.length, liked: likes.some(l => l.userId === userId), mine: r.userId === userId, woke: firsts.get(r.userId + r.day) === r.id };
    });
    const readAt = (c: ReadId) => w.reads[`${userId}:${g.id}:${c}`] ?? 0;
    const fresh = (list: { at: number; userId?: string }[], c: ReadId) => list.filter(x => x.at > readAt(c) && x.userId !== userId).length;
    const strongs = w.strongs.filter(s => s.groupId === g.id && s.status !== 'gone' && s.at >= joinedAt).map((s): StrongView => ({ ...s, left: Math.max(0, s.need - s.ok.length), mine: s.userId === userId, todo: s.status === 'wait' && s.userId !== userId && !s.ok.includes(userId) }));
    const strong = strongs.find(s => s.status === 'wait') ?? null;
    const votes = (w.votes ?? []).filter(v => v.groupId === g.id && v.at >= joinedAt).map(({ ok, ...v }): VoteView => ({ ...v, target: userOf(v.to), yes: ok.length, need: votesFor(w, g.id), todo: v.status === 'open' && v.to !== userId && !ok.includes(userId), onMe: v.to === userId }));
    return {
      votes, exits: (w.exits ?? []).filter(e => e.groupId === g.id && e.at >= joinedAt).map(e => ({ ...e, user: userOf(e.userId) })),
      strongs, strong, id: g.id, name: g.name, messages, feed, raids: raidsOf(all, enemyName, nameOf), uses: w.uses.filter(u => u.groupId === g.id && u.at >= joinedAt),
      subs, sleeper: asleep ? userOf(asleep) : null, reply: said && { recordId: said.id, from: userOf(said.userId), text: publicText(said.input, said.deltaKg) },
      pokes: w.pokes.filter(p => p.groupId === g.id).map(p => ({ id: p.id, from: p.from, to: p.to, at: p.at, line: p.line, text: POKES[p.line]!, today: p.day === today })), attacks, reports, battleReadAt: readAt('battle'),
      members: ids.map(m => { const t = w.tallies.find(x => x.groupId === g.id && x.userId === m.userId);
        return { ...userOf(m.userId), ap: m.ap, damageAll: t?.damage ?? 0, mvp: t?.mvp ?? 0, guilty: t?.guilty ?? 0, pillow: m.pillow?.day === today ? m.pillow.n : 0, gifted: !!q?.gifts?.some(x => x.to === m.userId), plan: sharedPlan(w, m.userId, today),
        active: isAwake(w.grants, m.userId, today), damageToday: sum(m.userId, today), damageQuest: sum(m.userId) }; }),
      quest: q && { id: q.id, enemyId: q.enemyId, enemyName: enemyOf(q).name, hp: q.hp, maxHp: q.maxHp, status: q.status, stars: enemyOf(q).stars,
        daysLeft: daysLeft(q, today), guarded: q.status === 'active' && isGuarded(q, today),
        place: q.place ?? PLACES[[...q.id].reduce((n, c) => n + c.charCodeAt(0), 0) % PLACES.length]!, parts: gaugeParts(enemyOf(q)),
        asleep: q.sleepDay === today, whetted: !!q.whet?.includes(userId), spirit: !!ids.find(m => m.userId === userId)!.spirit,
        bet: (b => b ? { now: b.now, won: b.won, hint: b.next.hint } : null)(w.bets.find(b => b.groupId === g.id && b.userId === userId)),
        menace: q.status === 'active' && q.sleepDay !== today && actChance(missedOf(w, g.id, today)) >= 0.5 },
      unread: { chat: fresh(messages, 'chat'), moved: Math.min(fresh(feed, 'chat'), fresh(feed, 'log')) > 0, battle: fresh(attacks, 'battle') + fresh(reports, 'battle') + (strong?.todo ? 1 : 0) },
    };
  });

  const bag = walletOf(w, userId), items = bag.items.map(i => ({ ...i, left: itemDays(i, today) })).filter(i => i.left > 0).sort((a, b) => a.left - b.left);
  const dying = items.filter(i => i.left === 1);
  const notices = [
    ...w.notices.filter(n => n.to === userId && mine.includes(n.groupId)).flatMap((n): NoticeView[] => {
      const base = { id: n.id, at: n.at, groupId: n.groupId, groupName: w.groups.find(g => g.id === n.groupId)!.name, from: userOf(n.from) };
      if ('recordId' in n.about) {
        const id = n.about.recordId, r = w.records.find(x => x.id === id);
        return r ? [{ ...base, kind: 'like', text: publicText(r.input, r.deltaKg), reaction: '' }] : [];
      }
      const id = n.about.messageId, m = w.messages.find(x => x.id === id);
      return m ? [{ ...base, kind: 'react', text: m.text, reaction: n.about.reaction }] : [];
    }),
    ...groups.flatMap(g => g.pokes.filter(p => p.to === userId).map((p): NoticeView => ({ id: p.id, at: p.at, groupId: g.id, groupName: g.name, kind: 'poke', from: userOf(p.from), text: p.text, reaction: '' }))),
    ...groups.flatMap(g => g.messages.filter(m => m.to === userId).map((m): NoticeView => ({ id: m.id, at: m.at, groupId: g.id, groupName: g.name, kind: 'mention', from: userOf(m.userId), text: m.text, reply: m.re !== undefined }))),
    ...groups.flatMap((g): NoticeView[] => { const at = w.teamDone[teamKey(g.id, today)]; return at ? [{ id: `team:${g.id}:${today}`, at, groupId: g.id, groupName: g.name, kind: 'team' }] : []; }),
    ...groups.flatMap(g => g.strongs.filter(s => !s.mine || s.status !== 'wait').map((s): NoticeView => ({ id: s.id, at: s.mine ? s.endAt! : s.at, groupId: g.id, groupName: g.name, kind: 'strong', from: userOf(s.userId), strong: s, waited: s.waited.map(nameOf).join('と') }))),
    ...groups.flatMap(g => g.attacks.filter(a => a.heal && a.userId !== userId && (a.heal.user === userId || a.heal.got?.includes(userId))).map((a): NoticeView => ({ id: `heal:${a.id}`, at: a.at, groupId: g.id, groupName: g.name, kind: 'heal', from: userOf(a.userId), n: a.heal!.n, later: !!a.heal!.later && a.day === today && !!g.members.find(m => m.id === userId)?.pillow }))),
    ...groups.flatMap(g => g.attacks.filter(a => a.gift === userId).map((a): NoticeView => ({ id: `gift:${a.id}`, at: a.at, groupId: g.id, groupName: g.name, kind: 'gift', from: userOf(a.userId) }))),
    ...groups.flatMap(g => g.votes.filter(v => v.status === 'open' && v.from !== userId).map((v): NoticeView => ({ id: v.id, at: v.at, groupId: g.id, groupName: g.name, kind: 'vote', from: userOf(v.from), vote: v }))),
    ...(w.exits ?? []).filter(e => e.kicked && e.userId === userId).map((e): NoticeView => ({ id: e.id, at: e.at, groupId: '', groupName: e.groupName, kind: 'kicked' })),
    ...(dying.length ? [{ id: `expire:${today}`, at: dayStart(today), groupId: '', groupName: 'アイテム', kind: 'expire', text: dying.map(itemName).join('、') } satisfies NoticeView] : []),
    ...groups.flatMap(g => g.reports.map((r): NoticeView => ({ id: r.id, at: r.at, groupId: g.id, groupName: g.name, kind: 'report', report: r }))),
  ].sort((a, b) => b.at - a.at).slice(0, 80);
  const noticeReadAt = w.reads[`${userId}::notice`] ?? 0;

  const own = w.tallies.filter(t => t.userId === userId && mine.includes(t.groupId));
  const add = (f: (t: (typeof own)[number]) => number) => own.reduce((s, t) => s + f(t), 0);
  const count = (k: Record<string, number>) => Object.values(k).reduce((a, b) => a + b, 0);
  const killsBy: Record<string, number> = {};
  for (const t of own) for (const [id, n] of Object.entries(t.kills)) killsBy[id] = (killsBy[id] ?? 0) + n;
  const career: CareerView = {
    damage: add(t => t.damage), hits: add(t => t.hits), best: Math.max(0, ...own.map(t => t.best)), kills: count(killsBy), mvp: add(t => t.mvp), guilty: add(t => t.guilty), slept: add(t => t.slept), killsBy,
    met: [...new Set([...Object.keys(killsBy), ...groups.flatMap(g => [...g.reports.map(r => r.enemyId), ...(g.quest ? [g.quest.enemyId] : [])])])],
    groups: groups.map(g => { const worst = w.tallies.filter(x => x.groupId === g.id && x.guilty).sort((a, b) => b.guilty - a.guilty)[0], t = own.find(x => x.groupId === g.id);
      return { id: g.id, name: g.name, won: t ? count(t.kills) : 0, lost: t?.lost ?? 0, mine: t?.damage ?? 0,
        total: w.tallies.filter(x => x.groupId === g.id).reduce((s, x) => s + x.damage, 0), worst: worst ? `${nameOf(worst.userId)} ${worst.guilty}回` : '' }; }),
    results: groups.flatMap(g => g.reports.filter(r => r.kind !== 'day').map(r => ({ ...r, groupName: g.name }))).sort((a, b) => b.at - a.at).slice(0, 12),
  };

  return {
    live: w.groups.filter(g => mine.includes(g.id)).flatMap(g => g.live ?? []),
    push: { key: w.push?.key ?? null, off: w.push?.off[userId] ?? [] },
    owner: isOwner(w, userId), me: userOf(userId), now, today, groups, notices, noticeReadAt, noticeUnread: notices.filter(n => n.at > noticeReadAt).length,
    goal: w.goals[userId] ?? null, body: bodyOf(w, userId), plan: goalCard(w, userId, today), career, wallet: { coins: bag.coins, tickets: bag.tickets, items, seals: bag.seals },
    records: w.records.filter(r => r.userId === userId).map(r => ({ ...r, reach: mine.filter(g => reaches(w, r, g)).length })),
    cards: TASKS.map((t): CardView => {
      const o = settled(w, userId, today) ? null : offerOf(w, userId, today, now, t.id), spaced = t.id === 'meal' || t.id === 'exercise';
      return { id: t.id, expect: o?.kind.expect ?? null, high: !!o?.high, mark: (spaced ? CONFIG.work.spaced : CONFIG.work.once) > 2 ? '？？' : '？', nextAt: !o && settled(w, userId, today) || o?.high ? null : spaced ? nextHigh(w, userId, today, t.id as 'meal' | 'exercise') : null, got: spaced ? null : w.draws[grantKey(userId, today, t.id)] ?? null }; }),
  };
}
