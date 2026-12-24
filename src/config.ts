// 調整する数値と一覧はすべてここに置く（数値は仮）
export const CONFIG = {
  dayStartHour: 4,            // 日本時間の午前4時で日付が切り替わる
  apPerAction: { meal: 1, meal2: 1, meal3: 1, activity: 1, exercise: 1, weight: 1, like: 1 },
  dailyTarget: 4,             // 1人が1日に使うAPの目安。敵の行動確率はグループ合計で見る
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
  groupSlots: 3,
  limits: { message: 500, meal: 500, name: 12, groupName: 16, goal: 40, minutes: 1440, kgMin: 20, kgMax: 300 },
};

/** 下のタブ。ここの並びがそのまま画面に出る */
export const TABS = [
  { id: 'battle', name: '討伐' }, { id: 'chat', name: 'チャット' },
  { id: 'stats', name: '戦績' }, { id: 'me', name: 'じぶん' },
] as const;
export type TabId = (typeof TABS)[number]['id'];
/** クエストに並ぶ今日のタスク（減量のテンプレ）。並びがそのまま画面に出る */
export const TASKS = [
  { id: 'activity', name: '生活の動き' }, { id: 'exercise', name: '追加の運動' }, { id: 'weight', name: '体重' },
  { id: 'meal', name: '食事1回目' }, { id: 'meal2', name: '食事2回目' }, { id: 'meal3', name: '食事3回目' },
] as const;
/** グループごとに未読を数える画面 */
export type ReadId = 'battle' | 'chat' | 'log';
/** チームの入口から開く全画面 */
export const PAGES = { talk: 'トーク', log: 'みんなの記録', members: 'メンバー', history: 'これまでの戦い' } as const;
export type PageId = keyof typeof PAGES;

/** 空腹チェックで例に出す食べ物 */
export const HUNGER_FOODS = ['ゆで卵', 'かまぼこ', '冷奴', 'アボカド', 'バナナ', '納豆'] as const;
export const ACTIVITY_LEVELS = ['ほぼ寝てた', '座りが多め', '外出・家事', '立ち仕事・移動多め', '一日中動いた'] as const;
export const EXERCISE_LEVELS = ['軽め', 'ふつう', 'きつめ'] as const;
/** まだ記録していない仲間を煽る言葉。順番は保存データが参照するので、足す時は後ろに */
export const POKES = ['起きろ', '敵が笑ってるぞ', '寝てる場合か', '戦犯確定？'] as const;
export const REACTIONS = ['草', 'えらい', '了解'] as const;

export type EnemyAction = 'heal10' | 'heal20' | 'guard' | 'cutDay';
export interface EnemyDef {
  id: string; name: string; appear: number; days: number;
  stars: number;                           // クエストカードに出す手ごわさの目安
  hp: number;                              // 1人あたり
  actions: Record<EnemyAction, number>;    // 行動した時に何をするかの重み
}
export const ENEMIES: EnemyDef[] = [
  { id: 'moth', name: '夜ふかしモス', stars: 2, appear: 40, days: 3, hp: 111, actions: { heal10: 45, heal20: 20, guard: 25, cutDay: 10 } },
  { id: 'daruma', name: 'ごろ寝ダルマ', stars: 4, appear: 30, days: 5, hp: 189, actions: { heal10: 30, heal20: 35, guard: 30, cutDay: 5 } },
  { id: 'ghost', name: 'あとでオバケ', stars: 3, appear: 25, days: 4, hp: 148, actions: { heal10: 40, heal20: 15, guard: 20, cutDay: 25 } },
  { id: 'gold', name: 'こぼれ星ぷに', stars: 1, appear: 5, days: 3, hp: 70, actions: { heal10: 70, heal20: 10, guard: 20, cutDay: 0 } },
];
