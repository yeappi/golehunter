import { CONFIG, POKES, REACTIONS, type ItemKind } from '../config.js';
import { addDays, dayKey, dayStart, diffDays } from '../domain/day.js';
import { rollAp } from '../domain/cards.js';
import { bodyProblem, payOf, riskOf, type Body } from '../domain/goal.js';
import { grantKey, isAwake, type ApSource } from '../domain/points.js';
import { itemDays, isGraded, lastDay, mergeable, rollPrize, succeeds, type Item, type Wallet } from '../domain/items.js';
import { extraOf, handOf, isRare, nextBet, die, roll, throwDice, type Extra, type Throw } from '../domain/dice.js';
import { approvalsFor, damaged, daysLeft, isGuarded, newQuest, pickPlace, powerOf, resized, resultOf, settle, strongAttack, swapEnemy, type AttackResult, type EnemyTurn, type Quest } from '../domain/quest.js';
import { problemOf, type RecordInput } from '../domain/records.js';
import { between, type Rng } from '../domain/rng.js';
import { Rejected, type Command, type Result } from './commands.js';
import { groupsOf, newId, questOf, reaches, walletOf } from './find.js';
import { doneFrom, linesFor, offerOf, planOn, settled, workOf } from './offers.js';
import { claimSubs, dealSubs, type SubState } from './subs.js';
import type { PushState } from './push.js';

export { groupsOf, questOf, reaches };

export interface User { id: string; name: string; color: string }
/** live は「変わった」の知らせを受け取る合言葉。仲間にだけ渡す。本物のサーバーでだけ付ける */
export interface Group { id: string; name: string; createdDay: string; live?: string }
/** 招待リンクの合言葉。until の日まで使える */
export interface Invite { code: string; groupId: string; by: string; until: string }
export interface Member { groupId: string; userId: string; ap: number; joinedAt: number;
  spirit?: boolean;                      // 前の攻撃をミスした。次は必ず当たる
  pillow?: { n: number; day: string } }  // 寝ている間に仲間が置いた力。その日に記録すると受け取れる
/** 倍プッシュの途中。まだ敵には当てていない */
export interface Bet { groupId: string; questId: string; userId: string; day: string; at: number; result: AttackResult; now: number; won: number; next: { die: number; hint: number } }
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
/** 今日の食べる量。add は「できた」で足したAP */
export interface Plan { day: string; kcal: number; done: boolean | null; add: number }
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
/** 偶然出た承認攻撃。ok がそろうと発動する。gone は承認を待つ間に戦いが終わったもの */
export interface Strong { id: string; groupId: string; questId: string; userId: string; day: string; at: number; need: number; ok: string[];
  status: 'wait' | 'fired' | 'missed' | 'gone'; endAt: number | null; total: number; waited: string[] }   // waited: 不発の時、承認していなかった人
/** 追放投票。本人以外の過半数が賛成すると追放。gone は、終わる前に本人が抜けたもの */
export interface Vote { id: string; groupId: string; from: string; to: string; at: number; until: number; ok: string[]; status: 'open' | 'kicked' | 'failed' | 'gone' }
/** チームから出た記録。会話に流し、追放なら本人にも知らせる */
export interface Exit { id: string; groupId: string; groupName: string; userId: string; at: number; kicked: boolean }
/** アイテムを使った記録。会話に流す */
export interface Use { id: string; groupId: string; userId: string; questId: string; at: number; kind: ItemKind; grade: number | null; ok: boolean }
export interface World {
  version: 2; nextId: number; advancedAt: number;
  users: User[]; groups: Group[]; members: Member[];
  records: StoredRecord[]; grants: string[];
  draws: Record<string, number>;  // 付与の鍵 → 抽選で出たAP（0は外れ）
  messages: Message[]; likes: Like[];
  quests: Quest[]; attacks: Attack[]; reports: Report[];
  pokes: Poke[]; notices: Notice[]; goals: Record<string, Goal>;
  bodies: Record<string, Body & { at: number }>; plans: Record<string, Plan[]>;   // どちらも本人だけ
  highAt: Record<string, number>;   // `${userId}:${meal か exercise}` → 高い報酬を最後にもらった時刻
  tallies: Tally[];
  reads: Record<string, number>;  // `${userId}:${groupId}:${tab}` → 最後に見た時刻
  wallets: Record<string, Wallet>; uses: Use[]; strongs: Strong[]; bets: Bet[];
  subs: Record<string, SubState>;     // `${userId}:${groupId}:${日}` → 今日のサブクエスト
  teamDone: Record<string, number>;   // `${groupId}:${日}` → みんな用を達成した時刻
  done: { id: string; result: Result }[];
  invites?: Invite[]; votes?: Vote[]; exits?: Exit[]; push?: PushState;
  codes?: Record<string, string>;     // 利用者 → 引き継ぎコード。本人にだけ渡す
  links?: Record<string, string>;     // 引き継いだ端末のログイン → 利用者
}

/** 最初に登録した人。動作確認の道具を使える */
export const isOwner = (w: World, userId: string) => w.users[0]?.id === userId;
export const emptyWorld = (at: number): World => ({ version: 2, nextId: 1, advancedAt: at, users: [], groups: [], members: [],
  records: [], grants: [], draws: {}, messages: [], likes: [], quests: [], attacks: [], reports: [], pokes: [], notices: [], goals: {}, bodies: {}, plans: {}, highAt: {}, tallies: [], reads: {}, wallets: {}, uses: [], strongs: [], bets: [], subs: {}, teamDone: {}, done: [] });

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

/** そのグループで、その日に足りなかった「敵を止める力」の割合。やりすぎた分で、休んだ人の穴は埋まらない */
export function missedOf(w: World, groupId: string, day: string): number {
  const users = w.members.filter(m => m.groupId === groupId && m.joinedAt < dayStart(addDays(day, 1))).map(m => m.userId);
  return users.length ? 1 - users.reduce((s, u) => s + workOf(w, u, groupId, day), 0) / (users.length * CONFIG.work.need) : 0;
}
/** 起きたので、枕元の力を受け取る */
function wakeUp(w: World, userId: string, day: string): number {
  let n = 0;
  for (const m of w.members) if (m.userId === userId && m.pillow) { if (m.pillow.day === day) { m.ap += m.pillow.n; n += m.pillow.n; } delete m.pillow; }
  return n;
}

export function startQuest(w: World, groupId: string, day: string, rng: Rng) {
  const members = w.members.filter(m => m.groupId === groupId).length;
  const last = questOf(w, groupId)?.place;
  w.quests.push({ ...newQuest({ id: newId(w, 'q'), groupId }, CONFIG.team.base, day, rng), power: powerOf(members), place: pickPlace(rng, last) });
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
  t.damage += a.total; if (!a.from) t.hits++; t.best = Math.max(t.best, a.total);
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
  w.notices ??= []; w.goals ??= {}; w.bodies ??= {}; w.plans ??= {}; w.highAt ??= {}; w.pokes ??= []; w.draws ??= {}; w.wallets ??= {}; w.uses ??= []; w.strongs ??= []; w.bets ??= []; w.subs ??= {}; w.teamDone ??= {};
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

/** 承認がそろわなかった攻撃を消す */
function missStrongs(w: World, at: number) {
  for (const s of w.strongs) if (s.status === 'wait') {
    s.status = questOf(w, s.groupId)?.id === s.questId && questOf(w, s.groupId)!.status === 'active' ? 'missed' : 'gone'; s.endAt = at;
    s.waited = w.members.filter(m => m.groupId === s.groupId && m.userId !== s.userId && m.joinedAt <= at && !s.ok.includes(m.userId)).map(m => m.userId);
  }
}
/** 今日記録した人の数 */
const awakeIn = (w: World, groupId: string, day: string) => w.members.filter(m => m.groupId === groupId && isAwake(w.grants, m.userId, day)).length;
/** 余ったAPで自動攻撃する。自分で殴るより弱く、特殊攻撃も出ない。研ぎ石と置き土産は使わない */
function autoStrike(w: World, at: number, rng: Rng) {
  const day = dayKey(at);
  for (const m of w.members) while (m.ap >= CONFIG.attackCost) {
    const q = questOf(w, m.groupId);
    if (q?.status !== 'active') break;             // 倒した後の分は、次の敵へ持ち越す
    m.ap -= CONFIG.attackCost;
    land(w, q.groupId, m.userId, day, at, { ...resultOf(q, day, throwDice(rng, { floor: 1, cap: 3, awake: 1, maxHp: q.maxHp }), CONFIG.auto.power), auto: true });
  }
}
/** 攻撃の結果を敵に当てて書き込む */
function land(w: World, groupId: string, userId: string, day: string, at: number, result: AttackResult): Attack {
  const q = questOf(w, groupId)!, quest = damaged(q, result.total, day);
  w.quests[w.quests.indexOf(q)] = quest;
  const a: Attack = { ...result, id: newId(w, 'a'), questId: q.id, groupId, userId, day, at };
  w.attacks.push(a); countAttack(w, a);
  if (quest.status === 'won') {
    report(w, quest, 'won', day, at, null);
    for (const s of w.strongs) if (s.questId === q.id && s.status === 'wait') { s.status = 'gone'; s.endAt = at; }
    dropBets(w, q.id);
  }
  return a;
}

// ---- サイコロの攻撃 ----
/** 当てる前に戦いが終わった倍プッシュは、使った力を返す */
function dropBets(w: World, questId: string) {
  for (const b of w.bets) if (b.questId === questId) memberOf(w, b.groupId, b.userId).ap += CONFIG.attackCost;
  w.bets = w.bets.filter(b => b.questId !== questId);
}
/** 倍プッシュを終えて当てる。now が0なら全部外れ */
function closeBet(w: World, b: Bet, day: string, at: number): Attack {
  w.bets = w.bets.filter(x => x !== b);
  if (!b.now) memberOf(w, b.groupId, b.userId).spirit = true;
  const size = b.now / (questOf(w, b.groupId)!.power ?? 1);   // 演出の強さは、人数ごとの攻撃力を抜いて決める
  return land(w, b.groupId, b.userId, day, at, b.won < 0 ? { ...b.result, tier: 0, level: 0, kind: 'miss', hits: [], total: 0, bet: -1 }
    : b.won ? { ...b.result, tier: size >= 80 ? 4 : size >= 36 ? 3 : 2, level: size >= 80 ? 5 : size >= 36 ? 4 : 3, kind: size >= 36 ? 'crit' : 'heavy', hits: [b.now], total: b.now, bet: b.won } : { ...b.result, bet: 0 });
}
/** 決めないまま閉じた倍プッシュは、今の威力で当てる */
function closeOldBets(w: World, now: number) { for (const b of [...w.bets]) if (w.bets.includes(b) && now - b.at >= CONFIG.dice.bet.waitMs) closeBet(w, b, dayKey(b.at), b.at + CONFIG.dice.bet.waitMs); }

function strike(w: World, actor: string, q0: Quest, now: number, rng: Rng): Result {
  const day = dayKey(now), groupId = q0.groupId, m = memberOf(w, groupId, actor), D = CONFIG.dice;
  const others = w.members.filter(x => x.groupId === groupId && x.userId !== actor && x.joinedAt <= now), up = others.filter(x => isAwake(w.grants, x.userId, day));
  const gifted = !!q0.gifts?.some(g => g.to === actor), whet = !!q0.whet?.includes(actor), awake = awakeIn(w, groupId, day);
  const t = throwDice(rng, { floor: whet ? D.whetLevel : gifted ? D.giftLevel : m.spirit ? 1 : 0, awake, maxHp: q0.maxHp });
  const free = up.filter(x => !q0.gifts?.some(g => g.to === x.userId && x.userId !== actor));   // 置き土産をまだ持っていない人
  const can: Extra[] = ['rush', 'double', 'heal', ...(up.length ? ['relay' as const] : []), ...(free.length ? ['gift' as const] : [])];
  const extra = extraOf(rng, t, can);
  m.ap -= CONFIG.attackCost; m.spirit = !t.level;
  w.quests[w.quests.indexOf(q0)] = { ...q0, ...(q0.whet ? { whet: q0.whet.filter(u => u !== actor) } : {}), ...(q0.gifts ? { gifts: q0.gifts.filter(g => g.to !== actor) } : {}) };
  // ヒフミを外すと敵が回復する。満タンより上には増えない
  const foeHeal = !t.level && handOf(t.dice).hand === 'hifumi' ? Math.min(q0.maxHp - q0.hp, between(rng, ...D.foeHeal as unknown as [number, number])) : 0;
  if (foeHeal) { const q = questOf(w, groupId)!; w.quests[w.quests.indexOf(q)] = { ...q, hp: q.hp + foeHeal }; }
  const first: AttackResult = { ...resultOf(q0, day, t), ...(extra ? { extra } : {}), ...(gifted ? { gifted } : {}), ...(foeHeal ? { foeHeal } : {}) };
  // 承認攻撃は、出目とも威力とも関係なく偶然出る。1つ待っている間は出ない
  const approval = () => {
    if (questOf(w, groupId)!.status === 'active' && others.length && !w.strongs.some(x => x.groupId === groupId && x.status === 'wait') && rng() < CONFIG.strong.chance)
      w.strongs.push({ id: newId(w, 's'), groupId, questId: q0.id, userId: actor, day, at: now, need: approvalsFor(others.length + 1), ok: [], status: 'wait', endAt: null, total: 0, waited: [] });
  };
  if (extra === 'double') {
    w.bets.push({ groupId, questId: q0.id, userId: actor, day, at: now, result: first, now: first.total, won: 0, next: nextBet(rng) });
    approval();
    return { type: 'attack', attack: { ...first, id: '', questId: q0.id, groupId, userId: actor, day, at: now }, more: [], hpBefore: q0.hp };
  }
  const attack = land(w, groupId, actor, day, now, first), more: Attack[] = [], fighting = () => questOf(w, groupId)!.status === 'active';
  if (extra === 'rush') for (let n = 1, up2 = 1; fighting(); n++) {
    const next = throwDice(rng, { floor: 1, awake, maxHp: q0.maxHp }), { hand } = handOf(next.dice);
    if (hand === 'none' || hand === 'hifumi') { attack.end = next.dice; break; }
    if (isRare(hand)) up2 *= 2;
    more.push(land(w, groupId, actor, day, now, { ...resultOf(questOf(w, groupId)!, day, next, (1 + D.rushUp * n) * up2), from: attack.id }));
  }
  if (extra === 'relay') for (const x of shuffled(others, rng)) {      // 寝ている人の番で途切れる
    if (!fighting()) break;
    if (!up.includes(x)) { attack.end = x.userId; break; }
    const d = die(rng);
    more.push(land(w, groupId, x.userId, day, now, { ...resultOf(questOf(w, groupId)!, day, { dice: [d], level: d > 3 ? 3 : 2, kind: 'slash', hits: [d * D.relay] }), from: attack.id }));
  }
  if (extra === 'gift' && fighting()) {
    const to = free[roll(rng, free.map(() => 1))]!.userId, q = questOf(w, groupId)!;
    attack.gift = to; w.quests[w.quests.indexOf(q)] = { ...q, gifts: [...(q.gifts ?? []), { to, from: actor }] };
  }
  if (extra === 'heal') attack.heal = heal(w, m, others, up, day, rng);
  approval();
  return { type: 'attack', attack, more, hpBefore: q0.hp };
}
const shuffled = <T>(list: readonly T[], rng: Rng) => list.map(x => ({ x, r: rng() })).sort((a, b) => a.r - b.r).map(o => o.x);
/** 力の回復。寝ている人に当たったら、その日のうちだけ枕元に置く */
function heal(w: World, m: Member, others: Member[], up: Member[], day: string, rng: Rng): NonNullable<AttackResult['heal']> {
  const H = CONFIG.dice.heal, to = others.length ? (['me', 'one', 'all'] as const)[roll(rng, [H.to.me, H.to.one, H.to.all])]! : 'me';
  if (to === 'me') { const n = 1 + roll(rng, H.me); m.ap += n; return { to, n }; }
  if (to === 'all') { for (const x of [m, ...up]) x.ap++; return { to, n: 1, got: up.map(x => x.userId) }; }
  const x = others[roll(rng, others.map(() => 1))]!, n = 1 + roll(rng, H.one), later = !up.includes(x);
  if (later) x.pillow = { n: n + (x.pillow?.day === day ? x.pillow.n : 0), day }; else x.ap += n;
  return { to, n, user: x.userId, ...(later ? { later } : {}) };
}

/** 日付の切り替わりを処理する。between はその間に起きた他の人の操作（ローカル版では仮の仲間） */
export function advance(w: World, now: number, rng: Rng, between: (w: World, from: number, to: number) => void = () => {}): void {
  for (;;) {
    const today = addDays(dayKey(w.advancedAt), 1), at = dayStart(today), auto = at - CONFIG.auto.minutesBefore * 60_000;
    if (w.advancedAt < auto && now >= auto) { between(w, w.advancedAt, auto); w.advancedAt = auto; for (const b of [...w.bets]) if (w.bets.includes(b)) closeBet(w, b, dayKey(b.at), auto); missStrongs(w, auto); autoStrike(w, auto, rng); }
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
        dropBets(w, quest.id);
        report(w, quest, 'lost', addDays(today, -1), at, null);
        for (const m of w.members) if (m.groupId === g.id) m.ap = 0;  // 失敗すると溜めたAPは消える
      }
    }
    w.advancedAt = at;
    trim(w, today);
  }
  if (now > w.advancedAt) { between(w, w.advancedAt, now); w.advancedAt = now; }
  closeOldBets(w, now); closeVotes(w, now);
  for (const u of w.users) { dealSubs(w, u.id, dayKey(now)); claimSubs(w, u.id, now, dayKey(now), rng); }
}

function trim(w: World, today: string) {
  w.grants = w.grants.filter(k => diffDays(k.split(':')[1]!, today) <= 2);
  for (const k of Object.keys(w.draws)) if (!w.grants.includes(k)) delete w.draws[k];
  for (const u of Object.keys(w.plans)) w.plans[u] = w.plans[u]!.slice(-30);
  const keep = new Set(w.groups.flatMap(g => w.quests.filter(q => q.groupId === g.id).slice(-2).map(q => q.id)));
  w.attacks = w.attacks.filter(a => keep.has(a.questId));
  for (const m of w.members) if (m.pillow && m.pillow.day !== today) delete m.pillow;
  const live = (k: string) => diffDays(k.slice(k.lastIndexOf(':') + 1), today) <= 2;
  for (const k of Object.keys(w.subs)) if (!live(k)) delete w.subs[k];
  for (const k of Object.keys(w.teamDone)) if (!live(k)) delete w.teamDone[k];
  for (const b of Object.values(w.wallets)) b.items = b.items.filter(i => itemDays(i, today) > 0);
  w.uses = w.uses.slice(-200); w.strongs = w.strongs.slice(-60);
  w.quests = w.quests.slice(-60); w.reports = w.reports.slice(-60); w.messages = w.messages.slice(-600); w.notices = w.notices.slice(-300); w.pokes = w.pokes.slice(-300);
}

/** 招待で参加する。1人の攻撃力は、増えた人数に合わせて下がる */
export function joinGroup(w: World, actor: string, code: string, now: number): string {
  const invite = w.invites?.find(i => i.code === code && i.until >= dayKey(now));
  if (!invite) throw new Rejected('この招待は使えません。もう一度送ってもらってね');
  const groupId = invite.groupId, members = w.members.filter(m => m.groupId === groupId);
  if (members.some(m => m.userId === actor)) return groupId;
  if (groupsOf(w, actor).length >= CONFIG.groupSlots) throw new Rejected(`グループは${CONFIG.groupSlots}つまで`);
  if (members.length >= CONFIG.groupMembers) throw new Rejected('このグループは満員です');
  w.members.push({ groupId, userId: actor, ap: 0, joinedAt: now });
  const q = questOf(w, groupId);
  if (q?.status === 'active') w.quests[w.quests.indexOf(q)] = resized(q, members.length + 1);
  return groupId;
}

// ---- 抜ける・追放 ----
/** 追放に要る賛成の数。本人以外の過半数 */
export const votesFor = (w: World, groupId: string) => Math.floor((w.members.filter(m => m.groupId === groupId).length - 1) / 2) + 1;
/** チームから外す。残った人の攻撃力はその場で上がる。最後の1人が抜けたら、チームごと消す */
function removeMember(w: World, groupId: string, userId: string, now: number, rng: Rng, kicked: boolean) {
  const group = w.groups.find(g => g.id === groupId)!;
  w.members = w.members.filter(m => m.groupId !== groupId || m.userId !== userId);
  w.bets = w.bets.filter(b => b.groupId !== groupId || b.userId !== userId);
  w.exits = [...(w.exits ?? []), { id: newId(w, 'e'), groupId, groupName: group.name, userId, at: now, kicked }].slice(-60);
  const left = w.members.filter(m => m.groupId === groupId).length;
  if (!left) {
    const other = (x: { groupId: string }) => x.groupId !== groupId;
    w.groups = w.groups.filter(g => g.id !== groupId);
    w.quests = w.quests.filter(other); w.attacks = w.attacks.filter(other); w.reports = w.reports.filter(other); w.messages = w.messages.filter(other); w.likes = w.likes.filter(other);
    w.pokes = w.pokes.filter(other); w.notices = w.notices.filter(other); w.uses = w.uses.filter(other); w.strongs = w.strongs.filter(other); w.tallies = w.tallies.filter(other);
    w.invites = w.invites?.filter(other); w.votes = w.votes?.filter(other);
    return;
  }
  if (kicked) w.invites = w.invites?.filter(i => i.groupId !== groupId);   // 前の招待リンクで戻れないようにする
  const q = questOf(w, groupId);
  if (q?.status === 'active') w.quests[w.quests.indexOf(q)] = { ...resized(q, left), ...(q.gifts ? { gifts: q.gifts.filter(g => g.to !== userId) } : {}) };
  for (const s of w.strongs) if (s.groupId === groupId && s.status === 'wait') {
    s.ok = s.ok.filter(u => u !== userId); s.need = Math.min(s.need, approvalsFor(left));
    if (s.userId === userId || left < 2) { s.status = 'gone'; s.endAt = now; } else if (s.ok.length >= s.need) fireStrong(w, s, dayKey(now), now, rng);
  }
  for (const v of w.votes ?? []) if (v.groupId === groupId && v.status === 'open') { if (v.to === userId) v.status = kicked ? 'kicked' : 'gone'; else v.ok = v.ok.filter(u => u !== userId); }
  for (const v of w.votes ?? []) if (v.groupId === groupId) countVote(w, v, now, rng);
}
/** 賛成がそろっていれば追放する */
function countVote(w: World, v: Vote, now: number, rng: Rng) {
  if (v.status === 'open' && v.ok.length && v.ok.length >= votesFor(w, v.groupId)) removeMember(w, v.groupId, v.to, now, rng, true);
}
function closeVotes(w: World, now: number) { for (const v of w.votes ?? []) if (v.status === 'open' && now >= v.until) v.status = 'failed'; }
/** そろった承認攻撃を当てる */
function fireStrong(w: World, s: Strong, day: string, now: number, rng: Rng): Attack {
  s.status = 'fired'; s.endAt = now;
  const a = land(w, s.groupId, s.userId, day, now, strongAttack(questOf(w, s.groupId)!, day, rng));
  s.total = a.total;
  return a;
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
    case 'body.set': {
      const { sex, cm, age, kg } = cmd, problem = bodyProblem({ sex, cm, age, kg }); if (problem) throw new Rejected(problem);
      w.bodies[actor] = { sex, cm, age, kg, at: now }; return done;
    }
    case 'plan.set': {
      const l = linesFor(w, actor); if (!l) throw new Rejected('先に身長と体重を入れてね');
      if (!Number.isInteger(cmd.kcal) || cmd.kcal < l.low || cmd.kcal > l.high) throw new Rejected('この量は選べません');
      if (riskOf(cmd.kcal, l) >= 2 && !cmd.sure) throw new Rejected('チェックを入れると下げられます');
      const old = planOn(w, actor, day); if (old && old.done !== null) throw new Rejected('今日の目標はもう終わっています');
      if (old) old.kcal = cmd.kcal; else w.plans[actor] = [...(w.plans[actor] ?? []), { day, kcal: cmd.kcal, done: null, add: 0 }];
      // 危ない量に決めても、ごほうびは出さない。あとで上げれば、その時にもらえる
      const pay = payOf(cmd.kcal, l), offer = pay > 0 ? offerOf(w, actor, day, now, 'goal') : null;
      if (!offer) return { type: 'ap', gained: 0, drawn: false };
      const gained = grant(w, actor, day, 'goal', () => Math.floor(rollAp(offer.kind, rng) * pay)), pillow = wakeUp(w, actor, day);
      return { type: 'ap', gained, drawn: true, expect: offer.kind.expect, ...(pillow ? { pillow } : {}) };
    }
    case 'plan.done': {                // 記録で稼いだ分が top に届いていなければ、届くまで足す。多い方だけなので、両取りはできない
      const p = planOn(w, actor, day), l = linesFor(w, actor); if (!p || !l) throw new Rejected('先に今日の目標を決めてね');
      if (p.done !== null) throw new Rejected('もう押しています');
      if (now < doneFrom(day)) throw new Rejected(`${CONFIG.goal.doneHour}時から押せます`);
      const pay = payOf(p.kcal, l); if (pay <= 0) throw new Rejected('この量の日は、達成にできません');
      p.done = cmd.done; if (!cmd.done) return { type: 'ap', gained: 0, drawn: false };
      const got = Object.entries(w.draws).reduce((s, [k, n]) => s + (k.startsWith(`${actor}:${day}:`) && !k.endsWith(':like') ? n : 0), 0);
      p.add = grant(w, actor, day, 'done', () => Math.max(0, Math.round(CONFIG.goal.top * pay) - got));
      return { type: 'ap', gained: p.add, drawn: false };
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
    case 'group.invite': {
      memberOf(w, cmd.groupId, actor);
      const live = (w.invites ?? []).filter(i => i.until >= day), old = live.find(i => i.groupId === cmd.groupId && i.until >= addDays(day, 1));
      if (old) return { type: 'invite', code: old.code };
      const letters = 'abcdefghjkmnpqrstuvwxyz23456789';
      const code = Array.from({ length: 12 }, () => letters[Math.floor(rng() * letters.length)]).join('');
      w.invites = [...live, { code, groupId: cmd.groupId, by: actor, until: addDays(day, CONFIG.inviteDays) }];
      return { type: 'invite', code };
    }
    case 'group.leave': memberOf(w, cmd.groupId, actor); removeMember(w, cmd.groupId, actor, now, rng, false); return done;
    case 'vote.start': {
      memberOf(w, cmd.groupId, actor); memberOf(w, cmd.groupId, cmd.to);
      if (cmd.to === actor) throw new Rejected('自分は選べません');
      if (w.votes?.some(v => v.groupId === cmd.groupId && v.to === cmd.to && v.status === 'open')) throw new Rejected('もう投票が始まっています');
      const v: Vote = { id: newId(w, 'v'), groupId: cmd.groupId, from: actor, to: cmd.to, at: now, until: now + CONFIG.voteHours * 3600_000, ok: [actor], status: 'open' };
      w.votes = [...(w.votes ?? []), v].slice(-60);
      countVote(w, v, now, rng);
      return done;
    }
    case 'vote.agree': {
      const v = w.votes?.find(x => x.id === cmd.voteId); if (!v) throw new Rejected('投票が見つかりません');
      memberOf(w, v.groupId, actor);
      if (v.status !== 'open') throw new Rejected('この投票はもう終わっています');
      if (v.to === actor) throw new Rejected('自分への投票には賛成できません');
      if (v.ok.includes(actor)) throw new Rejected('もう賛成しています');
      v.ok.push(actor); countVote(w, v, now, rng);
      return done;
    }
    case 'group.join': return { type: 'group', groupId: joinGroup(w, actor, cmd.code, now) };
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
      const slot = cmd.input.kind, offer = offerOf(w, actor, day, now, slot), paid = !!offer && !settled(w, actor, day);
      if (offer && !paid) w.grants.push(grantKey(actor, day, offer.source));
      const gained = offer && paid ? grant(w, actor, day, offer.source, () => rollAp(offer.kind, rng)) : 0;
      if (offer?.high && (slot === 'meal' || slot === 'exercise')) w.highAt[`${actor}:${slot}`] = now;
      w.records.push({ id: newId(w, 'rec'), userId: actor, day, at: now, input: cmd.input, deltaKg, gained, shared: true });
      const pillow = wakeUp(w, actor, day);
      return { type: 'ap', gained, drawn: paid, ...(offer && paid ? { expect: offer.kind.expect } : {}), ...(pillow ? { pillow } : {}) };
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
      const open = w.bets.find(b => b.groupId === q.groupId && b.userId === actor);
      if (open) { closeBet(w, open, day, now); if (questOf(w, cmd.groupId)!.status !== 'active') throw new Rejected('さっきの一撃で倒していた！'); }
      return strike(w, actor, questOf(w, cmd.groupId)!, now, rng);
    }
    case 'quest.bet': {
      const b = w.bets.find(x => x.groupId === cmd.groupId && x.userId === actor); if (!b) throw new Rejected('もう終わっています');
      const hpBefore = questOf(w, b.groupId)!.hp, { die } = b.next;
      if (!cmd.go) return { type: 'bet', die: 0, now: b.now, attack: closeBet(w, b, day, now), hpBefore };
      if (die > 3) { b.now *= 2; b.won++; b.at = now; b.next = nextBet(rng); } else { b.now = 0; b.won = -1; }
      return { type: 'bet', die, now: b.now, attack: !b.now || b.won >= CONFIG.dice.bet.rounds ? closeBet(w, b, day, now) : null, hpBefore };
    }
    case 'strong.approve': {
      const s = w.strongs.find(x => x.id === cmd.strongId); if (!s) throw new Rejected('承認攻撃が見つかりません');
      memberOf(w, s.groupId, actor);
      const q = questOf(w, s.groupId);
      if (s.status !== 'wait' || q?.id !== s.questId || q.status !== 'active') throw new Rejected('この承認攻撃はもう終わっています');
      if (s.userId === actor) throw new Rejected('自分の攻撃は承認できません');
      if (!isAwake(w.grants, actor, day)) throw new Rejected('今日の記録をすると承認できます');
      if (s.ok.includes(actor)) throw new Rejected('もう承認しています');
      s.ok.push(actor);
      if (s.ok.length < s.need) return { type: 'approve', attack: null, hpBefore: q.hp };
      return { type: 'approve', attack: fireStrong(w, s, day, now, rng), hpBefore: q.hp };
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
    case 'test.ap': {
      const m = memberOf(w, cmd.groupId, actor);
      if (!isOwner(w, actor)) throw new Rejected('使えません');
      if (!Number.isInteger(cmd.by)) throw new Rejected('数字を確かめてね');
      m.ap = Math.min(CONFIG.testApMax, Math.max(0, m.ap + cmd.by));
      return done;
    }
    case 'notice.read': w.reads[`${actor}::notice`] = now; return done;
    case 'tab.read':
      memberOf(w, cmd.groupId, actor);
      w.reads[`${actor}:${cmd.groupId}:${cmd.tab}`] = now; return done;
  }
}
