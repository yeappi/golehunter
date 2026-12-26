// 調整する数値と一覧はすべてここに置く（数値は仮）
export const CONFIG = {
  dayStartHour: 4,            // 日本時間の午前4時で日付が切り替わる
  likeAp: 1,                  // いいねは1日1回、固定
  // タスクカードの抽選。expect は画面に出す期待度。
  // odds は [上ぶれ, 期待どおり, ガセ, ハズレ] の割合（%）。ガセは0ではなく「期待より少ない」。under・as・over はそのAPの幅
  cards: [
    { expect: 10, appear: 30, odds: [15, 70, 0, 15], under: [1, 1], as: [1, 2], over: [3, 10] },
    { expect: 30, appear: 35, odds: [15, 45, 30, 10], under: [1, 2], as: [3, 4], over: [5, 10] },
    { expect: 50, appear: 25, odds: [15, 50, 29, 6], under: [1, 4], as: [5, 6], over: [7, 10] },
    { expect: 75, appear: 10, odds: [15, 60, 22, 3], under: [1, 6], as: [7, 9], over: [10, 10] },
  ] as const,
  // 食事と運動の間を空けなかった時のカード。日替わりの抽選には出ない
  lowCard: { expect: 5, appear: 0, odds: [5, 85, 0, 10], under: [1, 1], as: [1, 1], over: [3, 10] } as const,
  // 食事と運動の報酬。hours 空ければ high、空いていなければ low。highMax は食事と運動でそれぞれ、lowMax は合わせて1日の回数
  spaced: { hours: 4, high: 50, highMax: 3, lowMax: 3 },
  // 目標カード。expect は朝に決めた時の期待度、top は「できた」で届く1日の合計AP。
  // 食べる量の線（kcal）。標準は基礎代謝×active。stop より下は赤い警告、none 以下はチェックと画面いっぱいの警告。
  // cut を true にすると、量が少ないほどごほうびが減る（stop から指数関数で減り、none 以下は0。fade は急さ）。数値の調整中なので切ってある。知らない人に広げる前に入れる
  goal: { expect: 50, top: 30, doneHour: 20, active: 1.75, high: 1.7, stop: { m: 1200, f: 1000 }, none: 800, low: 700, cut: false, fade: 3, step: 50, meal: 700, adult: 18, thin: 18.5, waitMs: 3000 },
  // 多い日が続いた時の警告。標準+extra を超えた日が、直近 days 日で yellow 日・red 日以上。毎日100kcal多いと1年で yearKg 増える目安（Hall 2011）
  over: { extra: 500, days: 7, yellow: 3, red: 5, yearKg: 2.1 },
  // 敵を止める力。1人が1日に need までためる。spaced は食事と運動の50%の回、once は体重・生活の動き・目標を決める・できた、social は応援・返事・会話・いいね
  work: { need: 16, spaced: 3, once: 2, socialMax: 2 },
  // 上ぶれのうち、jackpot の割合で jackpotAp（全画面の演出）
  bonus: { jackpot: 0.4, jackpotAp: 10 },
  // 開封の演出。色が1段上がる割合は、当たりのほうを高くする（色が上がるほど信頼できる）
  reveal: { upOnHit: 0.4, upOnUnder: 0.35, upOnMiss: 0.15, charge: [450, 1050] as const, perStep: 200 },
  attackCost: 1,
  auto: { minutesBefore: 10, power: 0.5 },   // 日付が変わる少し前（3:50）に、余ったAPで自動攻撃。強までで、特殊攻撃も出ない
  // サイコロの攻撃。出目は本物の確率のまま。強さは 0ミス 1弱 2中 3強 4会心 5特大 で、出目ごとの割合（%）で決まる
  dice: {
    spread: { none: [35, 40, 18, 5, 1.5, .5], low: [10, 50, 30, 8, 1.5, .5], high: [0, 35, 45, 15, 4, 1], shigoro: [0, 0, 45, 35, 15, 5], zoro: [0, 0, 0, 50, 33, 17], pin: [0, 0, 0, 0, 40, 60], hifumi: [50, 0, 0, 0, 25, 25] },   // ヒフミは大勝負。ミスの枠は敵の回復
    foeHeal: [36, 56],                        // ヒフミを外すと敵がこれだけ回復する
    // multi は1回分、all は今日記録した人1人分
    power: { graze: [2, 4], poke: [4, 7], slash: [8, 12], multi: [4, 5], heavy: [17, 22], thrust: [15, 20], crit: [36, 45], cleave: [56, 70], all: [18, 21] },
    multi: [50, 28, 15, 7],                   // 連撃が2〜5回になる割合
    slay: 0.3, slayRate: 0.3,                 // 一撃必殺は敵の体力の割合。ピンゾロの特大のうち、出る割合
    // 特殊攻撃が付く割合（%）と、その内訳
    extra: { none: 6, low: 12, high: 19, shigoro: 45, zoro: 60, pin: 100, hifumi: 6 },
    extras: { rush: 28, double: 18, relay: 16, gift: 12, heal: 42 },
    rushUp: 0.25, relay: 4,                   // 連チャンは1回ごとに威力がこれだけ増える。リレーは目×これ
    giftLevel: 3, whetLevel: 4,               // 置き土産と研ぎ石が保証する強さ
    // 倍プッシュ。色 [なし, 緑, 赤] の割合。出目は1/2のまま、赤は約96%、緑は約55%、なしは約42%で勝つ
    bet: { win: [48, 40, 12], lose: [66.5, 33, .5], rounds: 3, waitMs: 180_000 },
    heal: { to: { me: 40, one: 35, all: 25 }, me: [40, 38, 22], one: [30, 45, 25] },   // 力 +1〜3 の割合。all は全員 +1
  },
  // 敵が動く確率。全員の「敵を止める力」のうち、足りない割合がこの値「以下」なら（上から判定）
  enemyActChance: [
    { upTo: 0.05, chance: 0.05 },
    { upTo: 0.2, chance: 0.2 },
    { upTo: 0.4, chance: 0.4 },
    { upTo: 0.7, chance: 0.6 },
    { upTo: 1, chance: 0.8 },
  ],
  // 偶然出る承認攻撃。仲間の承認がそろうと発動し、3:50までにそろわなければ不発。need は引いた人以外のうちの割合
  strong: { chance: 0.02, min: 90, max: 110, need: 0.5 },
  gaugePer: 475,              // 1人あたりの体力これごとに、ゲージ1本（2〜5本）
  heal: { heal10: 27, heal20: 54 },   // 1人あたりの回復量
  guard: { days: 2, damageRate: 0.7 },
  maxDayCutsPerQuest: 1,
  // サブクエスト。ひとり用は毎日2個でコイン、みんな用は1個で全員にガチャ券
  subs: { solo: 2, coins: [10, 30] as const, likes: 3, attacks: 3, hitsPerMember: 2.5, mealsPerMember: 2 },
  // ガチャ。grades は初級・中級・上級。合計100
  gacha: { cost: 100, grades: [55, 25, 8] as const, brk: 7, swap: 3, seal: 2 },
  item: { days: 7, rates: [0.05, 0.2, 0.5] as const, mergeFrom: 3 },
  groupSlots: 3,
  groupMembers: 8, inviteDays: 7, voteHours: 24, testApMax: 99,
  // スマホへの通知。slots はまとめを送る時刻、quietUntil は夜中（0時〜）に鳴らさない終わり、freshHours より古い物は送らない
  push: {
    kinds: { poke: '煽り', talk: '応援と返事', help: '力と置き土産', approve: '承認と投票', battle: '討伐の勝敗', bundle: 'いいねと会話のまとめ', remind: '22時の声かけ' } as const,
    slots: [7, 10, 13, 16, 19, 22] as const, remindHour: 22, quietUntil: 7, pokeHours: 3, freshHours: 12, devices: 5, atOnce: 3,
    hosts: ['fcm.googleapis.com', 'push.apple.com', 'push.services.mozilla.com', 'notify.windows.com'] as const,
  },
  // 敵の体力は何人でも base 人分。かわりに1人の攻撃力を人数で変える（1人、2人…8人）。人が多いほど、全員でやれば有利
  team: { base: 4, power: [6.5, 2.3, 1.4, 1, 0.8, 0.62, 0.52, 0.44] as const },
  limits: { message: 500, meal: 500, memo: 60, name: 12, groupName: 16, goal: 40, minutes: 1440, kgMin: 20, kgMax: 300 },
};

/** 下のタブ。ここの並びがそのまま画面に出る */
export const TABS = [
  { id: 'battle', name: '討伐' }, { id: 'chat', name: 'チャット' },
  { id: 'stats', name: '戦績' }, { id: 'me', name: 'じぶん' },
] as const;
export type TabId = (typeof TABS)[number]['id'];
/** 今日のカード（減量のテンプレ）。上から並ぶ順。何度も記録する物が上、1日1回の物が下 */
export const TASKS = [
  { id: 'goal', name: '今日の目標' }, { id: 'meal', name: '食事' }, { id: 'exercise', name: '追加の運動' }, { id: 'activity', name: '生活の動き' }, { id: 'weight', name: '体重' },
] as const;
export type SlotId = (typeof TASKS)[number]['id'];
/** グループごとに未読を数える画面 */
export type ReadId = 'battle' | 'chat' | 'log';
/** チームの入口から開く全画面 */
export const PAGES = { talk: 'トーク', log: 'みんなの記録', members: 'メンバー', history: 'これまでの戦い' } as const;
export type PageId = keyof typeof PAGES;

/** 空腹チェックで例に出す食べ物 */
export const HUNGER_FOODS = ['ゆで卵', 'かまぼこ', '冷奴', 'アボカド', 'バナナ', '納豆'] as const;
export const ACTIVITY_LEVELS = ['ほぼ寝てた', '座りが多め', '外出・家事', '立ち仕事・移動多め', '一日中動いた'] as const;
/** 戦場。敵が出るたびに選び、直前と同じ場所は続けない。絵は ui/places.ts */
export const PLACES = ['alley', 'roof', 'tatami', 'station', 'stall', 'works', 'forest', 'cave', 'volcano', 'snow', 'swamp', 'temple', 'desert', 'shrine'] as const;
export type PlaceId = (typeof PLACES)[number];
/** 食事の量。食べたカロリーは自分では当てにくいので、感覚で選ぶ。3つ目は目安の kcal で、今日の目標と比べる時だけ使う */
export const MEAL_SIZES = [['ひとくち', 'うまい棒', 50], ['おやつ', '菓子パン', 300], ['軽め', 'おにぎり2個', 400], ['ふつう', '定食', 700], ['多め', 'ラーメン', 900], ['がっつり', '特盛丼', 1200], ['食べ放題', '焼肉', 1800]] as const;
export const NO_MEAL = '食べてない';
export const EXERCISE_LEVELS = ['軽め', 'ふつう', 'きつめ'] as const;
/** まだ記録していない仲間を煽る言葉。順番は保存データが参照するので、足す時は後ろに */
export const POKES = ['起きろ', '敵が笑ってるぞ', '寝てる場合か', '戦犯確定？'] as const;
export const REACTIONS = ['草', 'えらい', '了解'] as const;

/** 等級のあるアイテム。使うと成功か失敗 */
export const GRADED = ['stop', 'sleep', 'whet'] as const;
export const GRADES = ['初級', '中級', '上級'] as const;
/** done は成功した時の文 */
export const ITEMS = {
  stop: { name: '足止めチケット', what: '期限が1日伸びる', done: '期限が1日伸びた！' },
  sleep: { name: '眠り薬', what: '今夜、敵が動かない', done: '今夜はもう動かない！' },
  whet: { name: '研ぎ石', what: '次の攻撃が会心', done: '次の一撃が会心！' },
  brk: { name: '鎧砕き', what: '敵の防御を消す', done: '防御が消えた！' },
  swap: { name: '敵交換チケット', what: '戦う敵を入れ替える', done: '敵が入れ替わった！' },
} as const;
export type ItemKind = keyof typeof ITEMS;
/** サブクエスト。family が同じものは、同じ日に両方出さない */
export const SOLO_SUBS = [
  { id: 'cheer', family: 'mate' }, { id: 'poke', family: 'mate' }, { id: 'like', family: 'like' }, { id: 'reply', family: 'reply' },
  { id: 'say', family: 'say' }, { id: 'memo', family: 'memo' }, { id: 'attack', family: 'hit' }, { id: 'useup', family: 'hit' },
] as const;
export const TEAM_SUBS = ['all', 'hits', 'meals'] as const;
export type SubId = (typeof SOLO_SUBS)[number]['id'] | (typeof TEAM_SUBS)[number];
/** 入力欄に先に入れておく言葉。送るだけで済むように */
export const LINES = { cheer: 'あと少し！一言でOK', reply: 'おつかれ！', say: ['今日は食べすぎない！', '今日はちゃんと動く！', '今日こそ倒す！'] } as const;

export type EnemyAction = 'heal10' | 'heal20' | 'guard' | 'cutDay';
export interface EnemyDef {
  id: string; name: string; appear: number; days: number;
  stars: number;                           // クエストカードに出す手ごわさの目安
  hp: number;                              // team.base 人で割った、1人あたり
  actions: Record<EnemyAction, number>;    // 行動した時に何をするかの重み
}
export const ENEMIES: EnemyDef[] = [
  { id: 'moth', name: '夜ふかしモス', stars: 2, appear: 40, days: 3, hp: 1435, actions: { heal10: 45, heal20: 20, guard: 25, cutDay: 10 } },
  { id: 'daruma', name: 'ごろ寝ダルマ', stars: 4, appear: 30, days: 5, hp: 2425, actions: { heal10: 30, heal20: 35, guard: 30, cutDay: 5 } },
  { id: 'ghost', name: 'あとでオバケ', stars: 3, appear: 25, days: 4, hp: 1920, actions: { heal10: 40, heal20: 15, guard: 20, cutDay: 25 } },
  { id: 'gold', name: 'こぼれ星ぷに', stars: 1, appear: 5, days: 3, hp: 920, actions: { heal10: 70, heal20: 10, guard: 20, cutDay: 0 } },
];

/** 本物のサーバー。どちらも公開してよい値（秘密の鍵は Vercel の環境変数にだけ置く） */
export const SUPABASE = { url: 'https://dndghstwnnzsetvxjvvn.supabase.co', key: 'sb_publishable_GFAkq09tF0nkgWBlPgm4NA_Gp5YIA4i' } as const;
export const COLORS = ['#b8322a', '#2f8f83', '#c8862c', '#6b5fb5', '#3d7ac2', '#a84f86', '#5d8a3a', '#8a6a55'] as const;
/** 「変わった」の知らせを流す場所の名前 */
export const liveTopic = (code: string) => `golehunter:${code}`;
