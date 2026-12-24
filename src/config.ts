// 調整する数値と一覧はすべてここに置く（数値は仮）
export const CONFIG = {
  dayStartHour: 4,            // 日本時間の午前4時で日付が切り替わる
  likeAp: 1,                  // いいねは1日1回、固定
  // タスクカードの抽選。expect は画面に出す期待度で、信頼度（rate）の順番は崩さない
  cards: [
    { expect: 10, appear: 30, rate: 0.5, ap: [1, 3], up: [1, 4], pt: [3, 7], mark: '？' },
    { expect: 30, appear: 35, rate: 0.6, ap: [1, 4], up: [1, 6], pt: [3, 7], mark: '？' },
    { expect: 50, appear: 25, rate: 0.7, ap: [1, 6], up: [4, 9], pt: [8, 14], mark: '？？' },
    { expect: 75, appear: 10, rate: 0.8, ap: [4, 9], up: [10, 10], pt: [16, 24], mark: '？？？' },
  ] as const,
  // 当たった時の上ブレ。jackpot の割合で jackpotAp、upper の割合で1つ上の幅
  bonus: { jackpot: 0.1, jackpotAp: 10, upper: 0.2 },
  // 開封の演出。色が1段上がる割合は、当たりのほうを高くする（色が上がるほど信頼できる）
  reveal: { upOnHit: 0.4, upOnMiss: 0.15, charge: [450, 1050] as const, perStep: 200 },
  attackCost: 1,
  damageTiers: [
    { weight: 55, min: 3, max: 7 },
    { weight: 30, min: 9, max: 14 },
    { weight: 12, min: 18, max: 28 },
    { weight: 3, min: 40, max: 60 },
  ],
  // 敵が動く確率。その日のカードの敵ptのうち、未達成の割合がこの値「以下」なら（上から判定）
  enemyActChance: [
    { upTo: 0.15, chance: 0.05 },
    { upTo: 0.35, chance: 0.15 },
    { upTo: 0.6, chance: 0.35 },
    { upTo: 0.85, chance: 0.55 },
    { upTo: 1, chance: 0.75 },
  ],
  heal: { heal10: 27, heal20: 54 },   // 1人あたりの回復量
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
  { id: 'moth', name: '夜ふかしモス', stars: 2, appear: 40, days: 3, hp: 300, actions: { heal10: 45, heal20: 20, guard: 25, cutDay: 10 } },
  { id: 'daruma', name: 'ごろ寝ダルマ', stars: 4, appear: 30, days: 5, hp: 510, actions: { heal10: 30, heal20: 35, guard: 30, cutDay: 5 } },
  { id: 'ghost', name: 'あとでオバケ', stars: 3, appear: 25, days: 4, hp: 400, actions: { heal10: 40, heal20: 15, guard: 20, cutDay: 25 } },
  { id: 'gold', name: 'こぼれ星ぷに', stars: 1, appear: 5, days: 3, hp: 190, actions: { heal10: 70, heal20: 10, guard: 20, cutDay: 0 } },
];
