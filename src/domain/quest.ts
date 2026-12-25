import { CONFIG, ENEMIES, PLACES, type EnemyAction, type EnemyDef, type PlaceId } from '../config.js';
import { addDays, diffDays } from './day.js';
import type { Extra, Kind, Throw } from './dice.js';
import { between, pickWeighted, type Rng } from './rng.js';

export interface Quest {
  id: string; groupId: string; enemyId: string;
  members: number;                // 体力と回復量を何人分にするか。今は常に CONFIG.team.base（前の版の戦いは、開始時の人数）
  power?: number;                 // 1人の攻撃力。人数が変わると変わる。前の版の戦いにはなく、1倍
  startDay: string; days: number; maxHp: number; hp: number;
  status: 'active' | 'won' | 'lost';
  endedDay: string | null;
  processedDays: number;          // 日締め済みの日数
  guardUntil: number;             // この日番号より前は防御アップ
  dayCuts: number;
  sleepDay?: string;              // 眠り薬が効いている日。その日の締めでは動かない
  whet?: string[];                // 次の攻撃が会心になる人
  gifts?: { to: string; from: string }[];   // 置き土産。次の攻撃が必ず強以上になる人
  place?: PlaceId;                // 戦場
}
/** 攻撃1回の結果。tier は絵の強さ（0弱 1中 2強 3会心 4特大）。dice などサイコロの分は、前の版の記録にはない */
export interface AttackResult {
  tier: number; hits: number[]; total: number; guarded: boolean; auto?: boolean; strong?: boolean;   // strong: 承認攻撃
  dice?: number[]; level?: number; kind?: Kind; extra?: Extra; from?: string;                         // from: 連チャンやリレーで続いた時の、最初の攻撃
  gifted?: boolean;                // 置き土産で強くなった
  foeHeal?: number;                // ヒフミを外して、敵が回復した量
  end?: number[] | string;         // 連チャンが終わった出目、またはリレーを止めた人
  gift?: string;                   // 置き土産の相手
  heal?: { to: 'me' | 'one' | 'all'; n: number; user?: string; later?: boolean; got?: string[] };   // later: 寝ているので枕元に置いた。got: 全員の時、もらった仲間
  bet?: number;                    // 倍プッシュで勝った回数。負けたら -1
}
export interface EnemyTurn { day: string; action: EnemyAction | null; amount: number; drugged?: boolean }   // drugged: 眠り薬で動かなかった

export const enemyOf = (q: Pick<Quest, 'enemyId'>): EnemyDef => ENEMIES.find(e => e.id === q.enemyId)!;

export function newQuest(ids: { id: string; groupId: string }, members: number, day: string, rng: Rng,
  enemy = pickWeighted(rng, ENEMIES, e => e.appear)): Quest {
  const hp = enemy.hp * members;
  return { ...ids, enemyId: enemy.id, members, startDay: day, days: enemy.days, maxHp: hp, hp,
    status: 'active', endedDay: null, processedDays: 0, guardUntil: 0, dayCuts: 0 };
}

/** 人数ごとの、1人の攻撃力 */
export const powerOf = (members: number) => CONFIG.team.power[Math.min(Math.max(members, 1), CONFIG.team.power.length) - 1]!;
/** 人数が変わった時。前の版の戦いは、攻撃力ではなく体力を人数に合わせる */
export function resized(q: Quest, members: number): Quest {
  if (q.power !== undefined) return { ...q, power: powerOf(members) };
  const maxHp = Math.round(q.maxHp * members / q.members);
  return { ...q, members, maxHp, hp: Math.max(1, Math.round(maxHp * q.hp / q.maxHp)) };
}

export const daysLeft = (q: Quest, today: string) => Math.max(0, q.days - diffDays(q.startDay, today));
export const isGuarded = (q: Quest, today: string) => diffDays(q.startDay, today) < q.guardUntil;

/** 敵が動く確率。やらなかったカードの敵ptが多いほど上がる */
export const actChance = (missed: number) => CONFIG.enemyActChance.find(r => missed <= r.upTo)!.chance;

export const pickPlace = (rng: Rng, last?: PlaceId): PlaceId => pickWeighted(rng, PLACES.filter(p => p !== last), () => 1);
/** ゲージの本数。体力の多い敵ほど多い。人数では変わらない */
export const gaugeParts = (enemy: EnemyDef) => Math.min(5, Math.max(2, Math.round(enemy.hp / CONFIG.gaugePer)));
/** 承認が要る人数。引いた人は数えない */
export const approvalsFor = (members: number) => Math.ceil((members - 1) * CONFIG.strong.need);
/** 承認がそろった攻撃 */
export function strongAttack(q: Quest, today: string, rng: Rng): AttackResult {
  const guarded = isGuarded(q, today), total = Math.round(between(rng, CONFIG.strong.min, CONFIG.strong.max) * (q.power ?? 1) * (guarded ? CONFIG.guard.damageRate : 1));
  return { tier: 4, hits: [total], total, guarded, strong: true };
}

/** 敵を入れ替える。減らしたHPの割合と残り日数はそのまま */
export function swapEnemy(q: Quest, rng: Rng): Quest {
  const enemy = pickWeighted(rng, ENEMIES.filter(e => e.id !== q.enemyId), e => e.appear), maxHp = enemy.hp * q.members;
  return { ...q, enemyId: enemy.id, maxHp, hp: Math.max(1, Math.round(maxHp * q.hp / q.maxHp)), guardUntil: 0 };
}

/** 振った結果を、人数ごとの攻撃力と敵の防御を入れたダメージにする。突きは防御を無視し、一撃必殺は人数に関係なく体力の割合で効く */
export function resultOf(q: Quest, today: string, t: Throw, mul = 1): AttackResult {
  const guarded = isGuarded(q, today) && t.kind !== 'thrust', rate = mul * (t.kind === 'slay' ? 1 : q.power ?? 1) * (guarded ? CONFIG.guard.damageRate : 1), hits = t.hits.map(h => Math.max(1, Math.round(h * rate)));
  return { tier: Math.max(0, t.level - 1), hits, total: hits.reduce((a, b) => a + b, 0), guarded, dice: t.dice, level: t.level, kind: t.kind };
}
/** ダメージを敵に入れる */
export function damaged(q: Quest, total: number, today: string): Quest {
  if (q.status !== 'active') throw new Error('quest is not active');
  const hp = Math.max(0, q.hp - total);
  return { ...q, hp, status: hp === 0 ? 'won' : 'active', endedDay: hp === 0 ? today : null };
}

/** 終わった日を順番に締める。同じ日は二度締めない */
export function settle(q: Quest, today: string, rng: Rng, missedOn: (day: string) => number): { quest: Quest; turns: EnemyTurn[] } {
  const next = { ...q };
  const turns: EnemyTurn[] = [];
  while (next.status === 'active' && next.processedDays < diffDays(next.startDay, today)) {
    const index = next.processedDays;
    const day = addDays(next.startDay, index);
    next.processedDays = index + 1;
    if (index + 1 >= next.days) { next.status = 'lost'; next.endedDay = addDays(day, 1); break; }
    let action: EnemyAction | null = null, amount = 0;
    const drugged = next.sleepDay === day;
    if (!drugged && rng() < actChance(missedOn(day))) {
      const weights = enemyOf(next).actions;
      const canCut = next.dayCuts < CONFIG.maxDayCutsPerQuest && next.days - (index + 1) >= 2;
      const choices = (Object.keys(weights) as EnemyAction[]).filter(a => weights[a] > 0 && (a !== 'cutDay' || canCut));
      action = pickWeighted(rng, choices, a => weights[a]);
      if (action === 'heal10' || action === 'heal20') {
        const hp = Math.min(next.maxHp, next.hp + CONFIG.heal[action] * next.members);
        amount = hp - next.hp; next.hp = hp;
      }
      if (action === 'guard') { next.guardUntil = index + 1 + CONFIG.guard.days; amount = CONFIG.guard.days; }
      if (action === 'cutDay') { next.days -= 1; next.dayCuts += 1; amount = 1; }
    }
    turns.push({ day, action, amount, ...(drugged ? { drugged } : {}) });
  }
  return { quest: next, turns };
}
