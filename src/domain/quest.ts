import { CONFIG, ENEMIES, type EnemyAction, type EnemyDef } from '../config.js';
import { addDays, diffDays } from './day.js';
import { between, pickWeighted, type Rng } from './rng.js';

export interface Quest {
  enemyId: string;
  startDay: string;
  days: number;
  maxHp: number;
  hp: number;
  status: 'active' | 'won' | 'lost';
  processedDays: number;          // 日締め済みの日数
  usedByDay: Record<string, number>;
  guardUntil: number;             // この日番号より前は防御アップ
  dayCuts: number;
}
export interface Attack { tier: number; hits: number[]; total: number; guarded: boolean }
export interface DayEvent { day: string; action: EnemyAction | null; rate: number }

export const enemyOf = (q: Quest): EnemyDef => ENEMIES.find(e => e.id === q.enemyId)!;

export function newQuest(day: string, rng: Rng, enemy = pickWeighted(rng, ENEMIES, e => e.appear)): Quest {
  return { enemyId: enemy.id, startDay: day, days: enemy.days, maxHp: enemy.hp, hp: enemy.hp,
    status: 'active', processedDays: 0, usedByDay: {}, guardUntil: 0, dayCuts: 0 };
}

export const daysLeft = (q: Quest, today: string) => Math.max(0, q.days - diffDays(q.startDay, today));

export function actChance(used: number, members = 1): number {
  const rate = used / (members * CONFIG.dailyTarget);
  return CONFIG.enemyActChance.find(r => rate >= r.from)!.chance;
}

export function attack(q: Quest, today: string, rng: Rng): { quest: Quest; result: Attack } {
  if (q.status !== 'active') throw new Error('quest is not active');
  const tiers = CONFIG.damageTiers;
  const tier = tiers.indexOf(pickWeighted(rng, tiers, t => t.weight));
  const guarded = diffDays(q.startDay, today) < q.guardUntil;
  const raw = between(rng, tiers[tier]!.min, tiers[tier]!.max);
  const total = Math.max(1, Math.round(raw * (guarded ? CONFIG.guard.damageRate : 1)));
  // 回数は威力と固定対応にしない
  const count = Math.min(total, between(rng, 1, tier === 0 ? 3 : 5));
  const hits = Array.from({ length: count }, (_, i) => Math.floor(total / count) + (i < total % count ? 1 : 0));
  const hp = Math.max(0, q.hp - total);
  return {
    quest: { ...q, hp, status: hp === 0 ? 'won' : 'active',
      usedByDay: { ...q.usedByDay, [today]: (q.usedByDay[today] ?? 0) + CONFIG.attackCost } },
    result: { tier, hits, total, guarded },
  };
}

/** 終わった日を順番に締める。同じ日は二度締めない */
export function settle(q: Quest, today: string, rng: Rng): { quest: Quest; events: DayEvent[] } {
  let next = { ...q };
  const events: DayEvent[] = [];
  while (next.status === 'active' && next.processedDays < diffDays(next.startDay, today)) {
    const index = next.processedDays;
    const day = addDays(next.startDay, index);
    next.processedDays = index + 1;
    if (index + 1 >= next.days) { next.status = 'lost'; break; }
    const used = next.usedByDay[day] ?? 0;
    let action: EnemyAction | null = null;
    if (rng() < actChance(used)) {
      const weights = enemyOf(next).actions;
      const canCut = next.dayCuts < CONFIG.maxDayCutsPerQuest && next.days - (index + 1) >= 2;
      const choices = (Object.keys(weights) as EnemyAction[]).filter(a => weights[a] > 0 && (a !== 'cutDay' || canCut));
      action = pickWeighted(rng, choices, a => weights[a]);
      if (action === 'heal10') next.hp = Math.min(next.maxHp, next.hp + 10);
      if (action === 'heal20') next.hp = Math.min(next.maxHp, next.hp + 20);
      if (action === 'guard') next.guardUntil = index + 1 + CONFIG.guard.days;
      if (action === 'cutDay') { next.days -= 1; next.dayCuts += 1; }
    }
    events.push({ day, action, rate: used / CONFIG.dailyTarget });
  }
  return { quest: next, events };
}
