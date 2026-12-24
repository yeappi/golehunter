import { CONFIG, POKES, REACTIONS, type ItemKind } from '../config.js';
import { addDays, dayKey, dayStart, diffDays } from '../domain/day.js';
import { cardOf, missedShare, rollAp, type TaskId } from '../domain/cards.js';
import { grantKey, isAwake, type ApSource } from '../domain/points.js';
import { itemDays, isGraded, lastDay, mergeable, rollPrize, succeeds, type Item, type Wallet } from '../domain/items.js';
import { approvalsFor, attack, daysLeft, isGuarded, newQuest, pickPlace, settle, strongAttack, swapEnemy, type AttackResult, type EnemyTurn, type Quest } from '../domain/quest.js';
import { problemOf, type RecordInput } from '../domain/records.js';
import type { Rng } from '../domain/rng.js';
import { Rejected, type Command, type Result } from './commands.js';
import { groupsOf, newId, questOf, reaches, walletOf } from './find.js';
import { claimSubs, dealSubs, type SubState } from './subs.js';

export { groupsOf, questOf, reaches };

export interface User { id: string; name: string; color: string }
export interface Group { id: string; name: string; createdDay: string }
export interface Member { groupId: string; userId: string; ap: number; joinedAt: number }
export interface StoredRecord {
  id: string; userId: string; day: string; at: number;
  input: RecordInput;             // 実体重を含む。本人以外へは view.ts を通して出す
  deltaKg: number | null; gained: number; shared: boolean;
}
export interface Message { id: string; groupId: string; userId: string; at: number; text: string; reactions: Record<string, string[]>;
  to?: string; re?: string }      // to: メンションした相手。re: 返事をした記録（消されたら空）
export interface Like { groupId: string; recordId: string; userId: string; day?: string }
/** 本人だけに届くお知らせ。敵の行動と決着は reports から出すので、ここには入れない */
export interface Notice { id: string; to: string; from: string; at: number; groupId: string; about: { recordId: string } | { messageId: string; reaction: string } }
/** 本人だけが見る目標。from は決めた時の体重 */
export interface Goal { kg: number | null; text: string; from: number | null }
/** 1人×1グループの通算成績。攻撃の明細は古いものから消すので、合計は別に持つ */
export interface Tally { groupId: string; userId: string; damage: number; hits: number; best: number; mvp: number; lost: number; guilty: number; slept: number; kills: Record<string, number> }
export interface Attack extends AttackResult { id: string; questId: string; groupId: string; userId: string; day: string; at: number }
export interface Report {
  id: string; groupId: string; questId: string; at: number; day: string;
  kind: 'day' | 'won' | 'lost';
  turn: EnemyTurn | null;
  damage: Record<string, number>; mvp: string[];
  asleep: string[];                // その日に記録しなかった人
  slept?: Record<string, number>;  // 負けた時だけ。この戦いで記録しなかった日数
  culprit: string[];               // 戦犯。サボった日数が最多の人。全員が毎日記録していれば空
}
/** 煽り。line は config の POKES の番号 */
export interface Poke { id: string; groupId: string; from: string; to: string; line: number; at: number; day: string }
/** 偶然出た強攻撃。ok がそろうと発動する。gone は承認を待つ間に戦いが終わったもの */
export interface Strong { id: string; groupId: string; questId: string; userId: string; day: string; at: number; need: number; ok: string[];
  status: 'wait' | 'fired' | 'missed' | 'gone'; endAt: number | null; total: number; waited: string[] }   // waited: 不発の時、承認していなかった人
/** アイテムを使った記録。会話に流す */
export interface Use { id: string; groupId: string; userId: string; questId: string; at: number; kind: ItemKind; grade: number | null; ok: boolean }
export interface World {
  version: 2; nextId: number; advancedAt: number;
  users: User[]; groups: Group[]; members: Member[];
  records: StoredRecord[]; grants: string[];
  draws: Record<string, number>;  // 付与の鍵 → 抽選で出たAP（0は外れ）
  messages: Message[]; likes: Like[];
  quests: Quest[]; attacks: Attack[]; reports: Report[];
  pokes: Poke[]; notices: Notice[]; goals: Record<string, Goal>; tallies: Tally[];
  reads: Record<string, number>;  // `${userId}:${groupId}:${tab}` → 最後に見た時刻
  wallets: Record<string, Wallet>; uses: Use[]; strongs: Strong[];
  subs: Record<string, SubState>;     // `${userId}:${groupId}:${日}` → 今日のサブクエスト
  teamDone: Record<string, number>;   // `${groupId}:${日}` → みんな用を達成した時刻
  done: { id: string; result: Result }[];
}

export const emptyWorld = (at: number): World => ({ version: 2, nextId: 1, advancedAt: at, users: [], groups: [], members: [],
  records: [], grants: [], draws: {}, messages: [], likes: [], quests: [], attacks: [], reports: [], pokes: [], notices: [], goals: {}, tallies: [], reads: {}, wallets: {}, uses: [], strongs: [], subs: {}, teamDone: {}, done: [] });

const memberOf = (w: World, groupId: string, userId: string) => {
  const m = w.members.find(x => x.groupId === groupId && x.userId === userId);
  if (!m) throw new Rejected('このグループには参加していません');
  return m;
};

/** 1回の行動を、所属する全グループのAPに反映する */
function grant(w: World, userId: string, day: string, source: ApSource, roll: () => number): number {
  const key = grantKey(userId, day, source);
  if (w.grants.includes(key)) return 0;
  w.grants.push(key);
  const ap = roll();
  w.draws[key] = ap;
  for (const m of w.members) if (m.userId === userId) m.ap += ap;
  return ap;
}

/** そのグループで、その日にやらなかったカードの敵ptの割合 */
export const missedOf = (w: World, groupId: string, day: string) => missedShare(
  w.members.filter(m => m.groupId === groupId && m.joinedAt < dayStart(addDays(day, 1))).map(m => m.userId), day,
  (u, task) => w.grants.includes(grantKey(u, day, task)));

export function startQuest(w: World, groupId: string, day: string, rng: Rng) {
  const members = w.members.filter(m => m.groupId === groupId).length;
  const last = questOf(w, groupId)?.place;
  w.quests.push({ ...newQuest({ id: newId(w, 'q'), groupId }, members, day, rng), place: pickPlace(rng, last) });
}

function damageBy(w: World, questId: string, day: string | null) {
  const damage: Record<string, number> = {};
  for (const a of w.attacks) if (a.questId === questId && (day === null || a.day === day)) damage[a.userId] = (damage[a.userId] ?? 0) + a.total;
  const best = Math.max(0, ...Object.values(damage));
  return { damage, mvp: best ? Object.keys(damage).filter(u => damage[u] === best) : [] };
}
function tallyOf(w: World, groupId: string, userId: string): Tally {
  let t = w.tallies.find(x => x.groupId === groupId && x.userId === userId);
  if (!t) w.tallies.push(t = { groupId, userId, damage: 0, hits: 0, best: 0, mvp: 0, lost: 0, guilty: 0, slept: 0, kills: {} });
  return t;
}
function countAttack(w: World, a: Attack) {
  const t = tallyOf(w, a.groupId, a.userId);
  t.damage += a.total; t.hits++; t.best = Math.max(t.best, a.total);
}
function countResult(w: World, r: Report) {
  for (const id of r.asleep) tallyOf(w, r.groupId, id).slept++;
  for (const id of r.culprit) tallyOf(w, r.groupId, id).guilty++;
  const enemy = w.quests.find(q => q.id === r.questId)?.enemyId;
  if (r.kind === 'day' || !enemy) return;
  for (const m of w.members) if (m.groupId === r.groupId) {
    const t = tallyOf(w, r.groupId, m.userId);
    if (r.kind === 'lost') { t.lost++; continue; }
    t.kills[enemy] = (t.kills[enemy] ?? 0) + 1;
    if (r.mvp.includes(m.userId)) t.mvp++;
  }
}
/** 前の版で保存したデータに、後から増えた項目を足す。通算は残っている明細から数える */
export function upgrade(w: World): World {
  w.notices ??= []; w.goals ??= {}; w.pokes ??= []; w.draws ??= {}; w.wallets ??= {}; w.uses ??= []; w.strongs ??= []; w.subs ??= {}; w.teamDone ??= {};
  for (const r of w.reports) { r.asleep ??= []; r.culprit ??= []; }
  if (!w.tallies) { w.tallies = []; w.attacks.forEach(a => countAttack(w, a)); w.reports.forEach(r => countResult(w, r)); }
  for (const t of w.tallies) { t.guilty ??= 0; t.slept ??= 0; }
  return w;
}
function report(w: World, q: Quest, kind: Report['kind'], day: string, at: number, turn: EnemyTurn | null) {
  const r: Report = { id: newId(w, 'r'), groupId: q.groupId, questId: q.id, at, day, kind, turn, ...damageBy(w, q.id, kind === 'day' ? day : null),
    asleep: kind === 'won' ? [] : w.members.filter(m => m.groupId === q.groupId && m.joinedAt < at && !isAwake(w.grants, m.userId, day)).map(m => m.userId), culprit: [] };
  if (kind === 'lost') {             // 運で変わるダメージではなく、記録しなかった日数で決める
    const slept: Record<string, number> = {};
    for (const x of [...w.reports.filter(x => x.questId === q.id && x.kind === 'day'), r]) for (const id of x.asleep) slept[id] = (slept[id] ?? 0) + 1;
    const most = Math.max(0, ...Object.values(slept));
    r.slept = slept; r.culprit = Object.keys(slept).filter(id => slept[id] === most);
  }
  w.reports.push(r); countResult(w, r);
}

/** 承認がそろわなかった強攻撃を消す */
function missStrongs(w: World, at: number) {
  for (const s of w.strongs) if (s.status === 'wait') {
    s.status = questOf(w, s.groupId)?.id === s.questId && questOf(w, s.groupId)!.status === 'active' ? 'missed' : 'gone'; s.endAt = at;
    s.waited = w.members.filter(m => m.groupId === s.groupId && m.userId !== s.userId && m.joinedAt <= at && !s.ok.includes(m.userId)).map(m => m.userId);
  }
}
/** 余ったAPで自動攻撃する。自分で殴るより弱く、研ぎ石は使わない */
function autoStrike(w: World, at: number, rng: Rng) {
  const day = dayKey(at);
  for (const m of w.members) while (m.ap >= CONFIG.attackCost) {
    const q = questOf(w, m.groupId);
    if (q?.status !== 'active') break;             // 倒した後の分は、次の敵へ持ち越す
    strike(w, q, m, day, at, attack(q, day, rng, 'auto'));
  }
}
/** 攻撃の結果を書き込む */
function strike(w: World, q: Quest, m: Member, day: string, at: number, { quest, result }: ReturnType<typeof attack>): Attack {
  if (!result.strong) m.ap -= CONFIG.attackCost;
  w.quests[w.quests.indexOf(q)] = quest;
  const a: Attack = { ...result, id: newId(w, 'a'), questId: q.id, groupId: q.groupId, userId: m.userId, day, at };
  w.attacks.push(a); countAttack(w, a);
  if (quest.status === 'won') { report(w, quest, 'won', day, at, null); for (const s of w.strongs) if (s.questId === q.id && s.status === 'wait') { s.status = 'gone'; s.endAt = at; } }
  return a;
}

/** 日付の切り替わりを処理する。between はその間に起きた他の人の操作（ローカル版では仮の仲間） */
export function advance(w: World, now: number, rng: Rng, between: (w: World, from: number, to: number) => void = () => {}): void {
  for (;;) {
    const today = addDays(dayKey(w.advancedAt), 1), at = dayStart(today), auto = at - CONFIG.auto.minutesBefore * 60_000;
    if (w.advancedAt < auto && now >= auto) { between(w, w.advancedAt, auto); w.advancedAt = auto; missStrongs(w, auto); autoStrike(w, auto, rng); }
    if (now < at) break;
    between(w, w.advancedAt, at);
    for (const g of w.groups) {
      const q = questOf(w, g.id);
      // 決着の翌日になっても誰も始めなければ、次の敵が自動で現れる
      if (!q || (q.status !== 'active' && q.endedDay! < today)) { startQuest(w, g.id, today, rng); continue; }
      if (q.status !== 'active') continue;
      const { quest, turns } = settle(q, today, rng, d => missedOf(w, g.id, d));
      w.quests[w.quests.indexOf(q)] = quest;
      for (const t of turns) report(w, quest, 'day', t.day, at, t);
      if (quest.status === 'lost') {
        report(w, quest, 'lost', addDays(today, -1), at, null);
        for (const m of w.members) if (m.groupId === g.id) m.ap = 0;  // 失敗すると溜めたAPは消える
      }
    }
    w.advancedAt = at;
    trim(w, today);
  }
  if (now > w.advancedAt) { between(w, w.advancedAt, now); w.advancedAt = now; }
  for (const u of w.users) { dealSubs(w, u.id, dayKey(now)); claimSubs(w, u.id, now, dayKey(now), rng); }
}

function trim(w: World, today: string) {
  w.grants = w.grants.filter(k => diffDays(k.split(':')[1]!, today) <= 2);
  for (const k of Object.keys(w.draws)) if (!w.grants.includes(k)) delete w.draws[k];
  const keep = new Set(w.groups.flatMap(g => w.quests.filter(q => q.groupId === g.id).slice(-2).map(q => q.id)));
  w.attacks = w.attacks.filter(a => keep.has(a.questId));
  const live = (k: string) => diffDays(k.slice(k.lastIndexOf(':') + 1), today) <= 2;
  for (const k of Object.keys(w.subs)) if (!live(k)) delete w.subs[k];
  for (const k of Object.keys(w.teamDone)) if (!live(k)) delete w.teamDone[k];
  for (const b of Object.values(w.wallets)) b.items = b.items.filter(i => itemDays(i, today) > 0);
  w.uses = w.uses.slice(-200); w.strongs = w.strongs.slice(-60);
  w.quests = w.quests.slice(-60); w.reports = w.reports.slice(-60); w.messages = w.messages.slice(-600); w.notices = w.notices.slice(-300); w.pokes = w.pokes.slice(-300);
}

/** 1つの操作を実行する。失敗したら例外で、呼び出し側は変更前の状態を使い続ける */
export function apply(w: World, actor: string, cmd: Command, now: number, rng: Rng): Result {
  const before = w.done.find(d => d.id === cmd.id);
  if (before) return before.result;    // 二重送信は同じ結果を返すだけ
  const day = dayKey(now);
  dealSubs(w, actor, day);
  const result = run(w, actor, cmd, now, rng);
  claimSubs(w, actor, now, day, rng);
  dealSubs(w, actor, day);
  w.done = [...w.done, { id: cmd.id, result }].slice(-100);
  return result;
}

function run(w: World, actor: string, cmd: Command, now: number, rng: Rng): Result {
  const day = dayKey(now), done: Result = { type: 'done' };
  const text = (s: string, max: number) => {
    const t = s.trim();
    if (!t) throw new Rejected('文字を入れてね');
    if (t.length > max) throw new Rejected(`${max}文字までで書いてね`);
    return t;
  };
  const ownRecord = (id: string) => {
    const r = w.records.find(x => x.id === id && x.userId === actor);
    if (!r) throw new Rejected('記録が見つかりません');
    return r;
  };
  switch (cmd.type) {
    case 'profile.rename':
      w.users.find(u => u.id === actor)!.name = text(cmd.name, CONFIG.limits.name); return done;
    case 'goal.set': {
      const problem = cmd.kg === null ? null : problemOf({ kind: 'weight', kg: cmd.kg }); if (problem) throw new Rejected(problem);
      const goal = cmd.text.trim(), last = w.records.filter(r => r.userId === actor && r.input.kind === 'weight').at(-1)?.input;
      if (goal.length > CONFIG.limits.goal) throw new Rejected(`${CONFIG.limits.goal}文字までで書いてね`);
      const old = w.goals[actor];
      w.goals[actor] = { kg: cmd.kg, text: goal, from: old && old.kg === cmd.kg ? old.from : last?.kind === 'weight' ? last.kg : null };
      return done;
    }
    case 'group.create': {
      const name = text(cmd.name, CONFIG.limits.groupName);
      if (groupsOf(w, actor).length >= CONFIG.groupSlots) throw new Rejected(`グループは${CONFIG.groupSlots}つまで`);
      const groupId = newId(w, 'g');
      w.groups.push({ id: groupId, name, createdDay: day });
      w.members.push({ groupId, userId: actor, ap: 0, joinedAt: now });
      startQuest(w, groupId, day, rng);
      return { type: 'group', groupId };
    }
    case 'record.add': {
      const problem = problemOf(cmd.input); if (problem) throw new Rejected(problem);
      // 1日1回の物は、同じ日にもう一度送ると、前の記録を直したことになる
      const old = cmd.input.kind === 'weight' || cmd.input.kind === 'activity' ? w.records.find(r => r.userId === actor && r.day === day && r.input.kind === cmd.input.kind) : undefined;
      let deltaKg: number | null = null;
      if (cmd.input.kind === 'weight') {
        const last = w.records.filter(r => r !== old && r.userId === actor && r.input.kind === 'weight').at(-1)?.input;
        if (last?.kind === 'weight') deltaKg = Math.round((cmd.input.kg - last.kg) * 10) / 10;
      }
      if (old) { old.input = cmd.input; old.deltaKg = deltaKg; return { type: 'ap', gained: 0, drawn: false }; }
      // 食事は1日3枠。何回目かで付与の鍵を分けるので、消して書き直しても増えない
      const eaten = cmd.input.kind === 'meal' ? w.records.filter(r => r.userId === actor && r.day === day && r.input.kind === 'meal').length : 0;
      const task: TaskId = cmd.input.kind === 'meal' ? (['meal', 'meal2', 'meal3'] as const)[Math.min(eaten, 2)]! : cmd.input.kind;
      const drawn = !w.grants.includes(grantKey(actor, day, task));
      const gained = grant(w, actor, day, task, () => rollAp(cardOf(actor, day, task).kind, rng));
      w.records.push({ id: newId(w, 'rec'), userId: actor, day, at: now, input: cmd.input, deltaKg, gained, shared: true });
      return { type: 'ap', gained, drawn };
    }
    case 'record.share': ownRecord(cmd.recordId).shared = cmd.shared; return done;
    case 'record.delete': {            // 付与済みのAPはそのまま。同じ日に書き直しても増えない
      const r = ownRecord(cmd.recordId);
      w.records = w.records.filter(x => x !== r);
      w.likes = w.likes.filter(l => l.recordId !== r.id);
      for (const m of w.messages) if (m.re === r.id) m.re = '';   // 返事は残し、記録の中身だけ消す
      w.notices = w.notices.filter(n => !('recordId' in n.about) || n.about.recordId !== r.id);
      return done;
    }
    case 'message.send':
      memberOf(w, cmd.groupId, actor);
      if (cmd.to && (cmd.to === actor || memberOf(w, cmd.groupId, cmd.to).joinedAt > now)) throw new Rejected('それは送れません');
      if (cmd.re) { const r = w.records.find(x => x.id === cmd.re); if (!r || r.userId === actor || !reaches(w, r, cmd.groupId)) throw new Rejected('記録が見つかりません'); }
      w.messages.push({ id: newId(w, 'm'), groupId: cmd.groupId, userId: actor, at: now,
        text: text(cmd.text, CONFIG.limits.message), reactions: {}, ...(cmd.to ? { to: cmd.to } : {}), ...(cmd.re ? { re: cmd.re } : {}) });
      return done;                     // 発言にAPは付けない
    case 'message.react': {
      const m = w.messages.find(x => x.id === cmd.messageId);
      if (!m || !(REACTIONS as readonly string[]).includes(cmd.reaction)) throw new Rejected('メッセージが見つかりません');
      memberOf(w, m.groupId, actor);
      const list = m.reactions[cmd.reaction] ?? [];
      const next = list.includes(actor) ? list.filter(u => u !== actor) : [...list, actor];
      if (next.length) m.reactions[cmd.reaction] = next; else delete m.reactions[cmd.reaction];
      w.notices = w.notices.filter(n => !(n.from === actor && 'messageId' in n.about && n.about.messageId === m.id && n.about.reaction === cmd.reaction));
      if (next.includes(actor) && m.userId !== actor)
        w.notices.push({ id: newId(w, 'n'), to: m.userId, from: actor, at: now, groupId: m.groupId, about: { messageId: m.id, reaction: cmd.reaction } });
      return done;
    }
    case 'like.toggle': {              // 1回押すと、その記録を一緒に見ている全グループに付く
      const r = w.records.find(x => x.id === cmd.recordId);
      const groups = r ? groupsOf(w, actor).filter(g => reaches(w, r, g)) : [];
      if (!r || !groups.length) throw new Rejected('記録が見つかりません');
      if (r.userId === actor) throw new Rejected('自分の記録にはいいねできません');
      w.notices = w.notices.filter(n => !(n.from === actor && 'recordId' in n.about && n.about.recordId === r.id));
      const others = w.likes.filter(l => !(l.recordId === r.id && l.userId === actor));
      if (others.length < w.likes.length) { w.likes = others; return { type: 'ap', gained: 0 }; }
      w.likes.push(...groups.map(groupId => ({ groupId, recordId: r.id, userId: actor, day })));
      w.notices.push({ id: newId(w, 'n'), to: r.userId, from: actor, at: now, groupId: groups[0]!, about: { recordId: r.id } });
      return { type: 'ap', gained: grant(w, actor, day, 'like', () => CONFIG.likeAp) };
    }
    case 'member.poke': {              // 記録した瞬間から、もう煽れない
      memberOf(w, cmd.groupId, actor);
      if (cmd.to === actor || !POKES[cmd.line] || memberOf(w, cmd.groupId, cmd.to).joinedAt > now) throw new Rejected('それは送れません');
      if (isAwake(w.grants, cmd.to, day)) throw new Rejected('もう起きてる');
      if (w.pokes.some(p => p.groupId === cmd.groupId && p.from === actor && p.to === cmd.to && p.day === day && p.line === cmd.line)) throw new Rejected('それは今日もう言った');
      w.pokes.push({ id: newId(w, 'k'), groupId: cmd.groupId, from: actor, to: cmd.to, line: cmd.line, at: now, day });
      return done;
    }
    case 'quest.attack': {
      const m = memberOf(w, cmd.groupId, actor), q = questOf(w, cmd.groupId);
      if (!q || q.status !== 'active') throw new Rejected('この敵との戦いは終わっています');
      if (m.ap < CONFIG.attackCost) throw new Rejected('APが足りません');
      const hit = attack(q, day, rng, q.whet?.includes(actor) ? 'critical' : 'normal');
      if (hit.quest.whet) hit.quest.whet = hit.quest.whet.filter(u => u !== actor);
      const a = strike(w, q, m, day, now, hit);
      // 強攻撃は攻撃のたびに偶然出る。1つ待っている間は出ない
      const members = w.members.filter(x => x.groupId === q.groupId && x.joinedAt <= now).length;
      if (hit.quest.status === 'active' && members > 1 && !w.strongs.some(x => x.groupId === q.groupId && x.status === 'wait') && rng() < CONFIG.strong.chance)
        w.strongs.push({ id: newId(w, 's'), groupId: q.groupId, questId: q.id, userId: actor, day, at: now, need: approvalsFor(members), ok: [], status: 'wait', endAt: null, total: 0, waited: [] });
      return { type: 'attack', attack: a, hpBefore: q.hp };
    }
    case 'strong.approve': {
      const s = w.strongs.find(x => x.id === cmd.strongId); if (!s) throw new Rejected('強攻撃が見つかりません');
      memberOf(w, s.groupId, actor);
      const q = questOf(w, s.groupId);
      if (s.status !== 'wait' || q?.id !== s.questId || q.status !== 'active') throw new Rejected('この強攻撃はもう終わっています');
      if (s.userId === actor) throw new Rejected('自分の強攻撃は承認できません');
      if (!isAwake(w.grants, actor, day)) throw new Rejected('今日の記録をすると承認できます');
      if (s.ok.includes(actor)) throw new Rejected('もう承認しています');
      s.ok.push(actor);
      if (s.ok.length < s.need) return { type: 'approve', attack: null, hpBefore: q.hp };
      s.status = 'fired'; s.endAt = now;
      const a = strike(w, q, memberOf(w, s.groupId, s.userId), day, now, strongAttack(q, day, rng));
      s.total = a.total;
      return { type: 'approve', attack: a, hpBefore: q.hp };
    }
    case 'quest.next': {
      memberOf(w, cmd.groupId, actor);
      if (questOf(w, cmd.groupId)?.status !== 'active') startQuest(w, cmd.groupId, day, rng);
      return done;                     // 仲間が先に始めていたら何もしない
    }
    case 'gacha.draw': {
      const b = w.wallets[actor] = walletOf(w, actor);
      if (b.tickets) b.tickets--; else if (b.coins >= CONFIG.gacha.cost) b.coins -= CONFIG.gacha.cost; else throw new Rejected('コインが足りません');
      const p = rollPrize(rng);
      if (p.kind === 'seal') { b.seals[p.enemyId] = (b.seals[p.enemyId] ?? 0) + 1; return { type: 'prize', kind: 'seal', enemyId: p.enemyId }; }
      const item: Item = { id: newId(w, 'i'), kind: p.kind, grade: p.grade, until: lastDay(day) };
      b.items.push(item); return { type: 'prize', kind: p.kind, item };
    }
    case 'item.merge': {
      const b = walletOf(w, actor), from = mergeable(b.items.filter(i => itemDays(i, day) > 0), cmd.grade);
      if (!from || !isGraded(cmd.kind)) throw new Rejected('枚数が足りません');
      const item: Item = { id: newId(w, 'i'), kind: cmd.kind, grade: cmd.grade + 1, until: lastDay(day) };
      b.items = [...b.items.filter(i => !from.includes(i)), item];
      return { type: 'prize', kind: item.kind, item };
    }
    case 'item.use': {                 // 使えない時は断る。使ったら、失敗しても減る
      memberOf(w, cmd.groupId, actor);
      const b = walletOf(w, actor), item = b.items.find(i => i.id === cmd.itemId && itemDays(i, day) > 0), q = questOf(w, cmd.groupId);
      if (!item) throw new Rejected('アイテムが見つかりません');
      if (!q || q.status !== 'active') throw new Rejected('この敵との戦いは終わっています');
      if (item.kind === 'sleep' && q.sleepDay === day) throw new Rejected('もう眠っています');
      if (item.kind === 'sleep' && daysLeft(q, day) <= 1) throw new Rejected('今日が最後の日。先に足止めチケットを');
      if (item.kind === 'whet' && q.whet?.includes(actor)) throw new Rejected('もう研いであります');
      if (item.kind === 'brk' && !isGuarded(q, day)) throw new Rejected('防御が上がっている時だけ使えます');
      b.items = b.items.filter(i => i !== item);
      const ok = succeeds(item.grade, rng);
      if (ok) {
        const next: Quest = item.kind === 'stop' ? { ...q, days: q.days + 1 } : item.kind === 'sleep' ? { ...q, sleepDay: day } : item.kind === 'whet' ? { ...q, whet: [...(q.whet ?? []), actor] }
          : item.kind === 'brk' ? { ...q, guardUntil: 0 } : swapEnemy(q, rng);
        w.quests[w.quests.indexOf(q)] = next;
      }
      w.uses.push({ id: newId(w, 'u'), groupId: q.groupId, userId: actor, questId: q.id, at: now, kind: item.kind, grade: item.grade, ok });
      return { type: 'use', ok };
    }
    case 'notice.read': w.reads[`${actor}::notice`] = now; return done;
    case 'tab.read':
      memberOf(w, cmd.groupId, actor);
      w.reads[`${actor}:${cmd.groupId}:${cmd.tab}`] = now; return done;
  }
}
