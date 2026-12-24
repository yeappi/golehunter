import { CONFIG, ENEMIES, PLACES, type EnemyAction, type EnemyDef, type PlaceId } from '../config.js';
import { addDays, diffDays } from './day.js';
import { between, pickWeighted, type Rng } from './rng.js';

export interface Quest {
  id: string; groupId: string; enemyId: string;
  members: number;                // 開始時の人数。HPと目安はこの人数で固定する
  startDay: string; days: number; maxHp: number; hp: number;
  status: 'active' | 'won' | 'lost';
  endedDay: string | null;
  processedDays: number;          // 日締め済みの日数
  guardUntil: number;             // この日番号より前は防御アップ
  dayCuts: number;
  sleepDay?: string;              // 眠り薬が効いている日。その日の締めでは動かない
  whet?: string[];                // 次の攻撃が会心になる人
  place?: PlaceId;                // 戦場
}
export interface AttackResult { tier: number; hits: number[]; total: number; guarded: boolean; auto?: boolean; strong?: boolean }   // tier: 0弱 1中 2強 3会心 4強攻撃
export interface EnemyTurn { day: string; action: EnemyAction | null; amount: number; drugged?: boolean }   // drugged: 眠り薬で動かなかった

export const enemyOf = (q: Pick<Quest, 'enemyId'>): EnemyDef => ENEMIES.find(e => e.id === q.enemyId)!;

export function newQuest(ids: { id: string; groupId: string }, members: number, day: string, rng: Rng,
  enemy = pickWeighted(rng, ENEMIES, e => e.appear)): Quest {
  const hp = enemy.hp * members;
  return { ...ids, enemyId: enemy.id, members, startDay: day, days: enemy.days, maxHp: hp, hp,
    status: 'active', endedDay: null, processedDays: 0, guardUntil: 0, dayCuts: 0 };
}

export const daysLeft = (q: Quest, today: string) => Math.max(0, q.days - diffDays(q.startDay, today));
export const isGuarded = (q: Quest, today: string) => diffDays(q.startDay, today) < q.guardUntil;

/** 敵が動く確率。やらなかったカードの敵ptが多いほど上がる */
export const actChance = (missed: number) => CONFIG.enemyActChance.find(r => missed <= r.upTo)!.chance;

export const pickPlace = (rng: Rng, last?: PlaceId): PlaceId => pickWeighted(rng, PLACES.filter(p => p !== last), () => 1);
/** ゲージの本数。体力の多い敵ほど多い。人数では変わらない */
export const gaugeParts = (enemy: EnemyDef) => Math.min(5, Math.max(2, Math.round(enemy.hp / CONFIG.gaugePer)));
/** 何段目まで進むか。結果が決まった後の見せ方で、段が進むほど強い攻撃の割合が高い */
export const stepsOf = (tier: number, rng: Rng): number => 1 + pickWeighted(rng, [0, 1, 2, 3], i => CONFIG.steps[Math.min(tier, 3)]![i]!);
/** 承認が要る人数。引いた人は数えない */
export const approvalsFor = (members: number) => Math.ceil((members - 1) * CONFIG.strong.need);
/** 承認がそろった強攻撃 */
export function strongAttack(q: Quest, today: string, rng: Rng): { quest: Quest; result: AttackResult } {
  const guarded = isGuarded(q, today), total = Math.round(between(rng, CONFIG.strong.min, CONFIG.strong.max) * (guarded ? CONFIG.guard.damageRate : 1)), hp = Math.max(0, q.hp - total);
  return { quest: { ...q, hp, status: hp === 0 ? 'won' : 'active', endedDay: hp === 0 ? today : null }, result: { tier: 4, hits: [total], total, guarded, strong: true } };
}

/** 敵を入れ替える。減らしたHPの割合と残り日数はそのまま */
export function swapEnemy(q: Quest, rng: Rng): Quest {
  const enemy = pickWeighted(rng, ENEMIES.filter(e => e.id !== q.enemyId), e => e.appear), maxHp = enemy.hp * q.members;
  return { ...q, enemyId: enemy.id, maxHp, hp: Math.max(1, Math.round(maxHp * q.hp / q.maxHp)), guardUntil: 0 };
}

export function attack(q: Quest, today: string, rng: Rng, mode: 'normal' | 'critical' | 'auto' = 'normal'): { quest: Quest; result: AttackResult } {
  if (q.status !== 'active') throw new Error('quest is not active');
  const tiers = CONFIG.damageTiers;
  const tier = mode === 'critical' ? tiers.length - 1 : tiers.indexOf(pickWeighted(rng, mode === 'auto' ? tiers.slice(0, -1) : tiers, t => t.weight));
  const guarded = isGuarded(q, today);
  const raw = between(rng, tiers[tier]!.min, tiers[tier]!.max);
  const total = Math.max(1, Math.round(raw * (guarded ? CONFIG.guard.damageRate : 1) * (mode === 'auto' ? CONFIG.auto.power : 1)));
  // 回数は威力と固定対応にしない
  const count = Math.min(total, between(rng, 1, tier === 0 ? 3 : 5));
  const hits = Array.from({ length: count }, (_, i) => Math.floor(total / count) + (i < total % count ? 1 : 0));
  const hp = Math.max(0, q.hp - total);
  return {
    quest: { ...q, hp, status: hp === 0 ? 'won' : 'active', endedDay: hp === 0 ? today : null },
    result: { tier, hits, total, guarded, ...(mode === 'auto' ? { auto: true } : {}) },
  };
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
