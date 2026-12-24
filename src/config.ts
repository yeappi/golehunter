// 調整する数値はすべてここに置く（数値は仮）
export const CONFIG = {
  dayStartHour: 4,            // 日本時間の午前4時で日付が切り替わる
  apPerAction: { meal: 2, activity: 1, exercise: 1, weight: 1 },
  dailyTarget: 4,             // 1人が1日に使う目安
  attackCost: 1,
  damageTiers: [
    { weight: 55, min: 3, max: 7 },
    { weight: 30, min: 9, max: 14 },
    { weight: 12, min: 18, max: 28 },
    { weight: 3, min: 40, max: 60 },
  ],
  // 達成率がこの値「以上」なら、その確率で敵が動く（上から判定）
  enemyActChance: [
    { from: 1.5, chance: 0.05 },
    { from: 1.0, chance: 0.15 },
    { from: 0.5, chance: 0.35 },
    { from: 0.01, chance: 0.55 },
    { from: 0, chance: 0.75 },
  ],
  guard: { days: 2, damageRate: 0.7 },
  maxDayCutsPerQuest: 1,
} as const;

export type EnemyAction = 'heal10' | 'heal20' | 'guard' | 'cutDay';

export interface EnemyDef {
  id: string; name: string; appear: number; days: number; hp: number;
  actions: Record<EnemyAction, number>;
}

export const ENEMIES: EnemyDef[] = [
  { id: 'moth', name: '夜ふかしモス', appear: 40, days: 3, hp: 111, actions: { heal10: 45, heal20: 20, guard: 25, cutDay: 10 } },
  { id: 'daruma', name: 'ごろ寝ダルマ', appear: 30, days: 5, hp: 189, actions: { heal10: 30, heal20: 35, guard: 30, cutDay: 5 } },
  { id: 'ghost', name: 'あとでオバケ', appear: 25, days: 4, hp: 148, actions: { heal10: 40, heal20: 15, guard: 20, cutDay: 25 } },
  { id: 'gold', name: 'こぼれ星ぷに', appear: 5, days: 3, hp: 70, actions: { heal10: 70, heal20: 10, guard: 20, cutDay: 0 } },
];
