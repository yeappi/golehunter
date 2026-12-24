import { describe, expect, test } from 'bun:test';
import { CONFIG, ENEMIES } from '../src/config';
import { addDays, dayKey, dayStart } from '../src/domain/day';
import { cardOf, gradeOf, missedShare, risesOf, rollAp } from '../src/domain/cards';
import { actChance, approvalsFor, gaugeParts, newQuest, pickPlace, settle } from '../src/domain/quest';
import { seeded } from '../src/domain/rng';
import { SURE, extraOf, handOf, isRare, nextBet, reachOf, showOf, throwDice, type Extra } from '../src/domain/dice';
import { rollPrize } from '../src/domain/items';
import { problemOf, publicText } from '../src/domain/records';

const low = () => 0, high = () => 0.999999;
const all = () => 0, none = () => 1;      // 未達成の割合: all=全部やった none=何もやらない
const quest = (enemy = 1, members = 1) => newQuest({ id: 'q', groupId: 'g' }, members, '2026-12-24', low, ENEMIES[enemy]!);

test('日付は日本時間の午前4時で切り替わる', () => {
  expect(dayKey(Date.parse('2026-12-24T03:59:00+09:00'))).toBe('2026-12-23');
  expect(dayKey(Date.parse('2026-12-24T04:00:00+09:00'))).toBe('2026-12-24');
  expect(dayStart('2026-12-24')).toBe(Date.parse('2026-12-24T04:00:00+09:00'));
});

describe('敵の行動', () => {
  test('やらなかった分が多いほど確率が上がり、0%にも100%にもならない', () => {
    expect([0, 0.3, 0.5, 0.8, 1].map(actChance)).toEqual([0.05, 0.15, 0.35, 0.55, 0.75]);
  });
  test('何もしなくても動かない日がある／十分やっても動く日がある', () => {
    expect(settle(quest(), '2026-12-25', high, all).turns[0]!.action).toBeNull();
    expect(settle(quest(), '2026-12-25', low, none).turns[0]!.action).not.toBeNull();
  });
  test('同じ日は二度締めない', () => {
    const once = settle(quest(), '2026-12-26', low, all).quest;
    expect(settle(once, '2026-12-26', low, all).turns).toEqual([]);
  });
  test('回復量は人数に比例し、最大HPを超えない', () => {
    const hurt = { ...quest(1, 4), hp: 1000 };
    expect(settle(hurt, '2026-12-25', low, all).turns[0]!.amount).toBe(108);
    expect(settle(quest(1, 4), '2026-12-25', low, all).turns[0]!.amount).toBe(0);
  });
  test('日数減少は1クエスト1回まで', () => {
    expect(settle({ ...quest(2), days: 20 }, '2027-01-05', () => 0.74, all).quest.dayCuts).toBeLessThanOrEqual(CONFIG.maxDayCutsPerQuest);
  });
});

test('期限を過ぎると失敗し、終わった日が残る', () => {
  const q = settle(quest(), '2027-01-05', high, all).quest;
  expect([q.status, q.endedDay]).toEqual(['lost', addDays(q.startDay, q.days)]);
});
describe('タスクカード', () => {
  test('同じ人・同じ日なら同じカード。ハズレは期待度が高いほど少なく、全体で約1割', () => {
    expect(cardOf('a', '2026-12-24', 'meal')).toEqual(cardOf('a', '2026-12-24', 'meal'));
    const miss = CONFIG.cards.map(c => c.odds[3]);
    expect(miss).toEqual([...miss].sort((a, b) => b - a));
    for (const c of CONFIG.cards) expect(c.odds.reduce((s, n) => s + n, 0)).toBe(100);
    const all = CONFIG.cards.reduce((s, c) => s + c.appear * c.odds[3] / 100, 0);
    expect(all).toBeGreaterThan(8); expect(all).toBeLessThan(12);
  });
  test('ハズレは0。どのカードでも10が出る。ガセは期待より少ないAP', () => {
    for (const c of CONFIG.cards) {
      expect(rollAp(c, high)).toBe(0);
      expect(rollAp(c, low)).toBe(10);
      const r = seeded(`幅${c.expect}`);
      for (let n = 0; n < 2000; n++) {
        const ap = rollAp(c, r), g = gradeOf(c, ap);
        if (g === 'under') expect(ap).toBeLessThan(c.as[0]);
        expect(ap).toBeLessThanOrEqual(10);
      }
    }
  });
  test('開封の色は、上がるほど当たりも平均のAPも大きい。金でもガセる', () => {
    const r = seeded('色'), ap = [0, 0, 0, 0], all = [0, 0, 0, 0]; let under = 0;
    CONFIG.cards.forEach((c, i) => { for (let n = 0; n < c.appear * 2000; n++) { const got = rollAp(c, r), g = gradeOf(c, got), end = i + risesOf(i, g, r); all[end]!++; ap[end]! += got; if (end === 3 && g === 'under') under++; } });
    const mean = all.map((n, i) => ap[i]! / n);
    for (let i = 1; i < 4; i++) expect(mean[i]!).toBeGreaterThan(mean[i - 1]!);
    expect(under).toBeGreaterThan(0);
  });
  test('未達成の割合は0から1', () => {
    expect(missedShare(['a', 'b'], '2026-12-24', () => true)).toBe(0);
    expect(missedShare(['a', 'b'], '2026-12-24', () => false)).toBe(1);
  });
});
test('ガチャの割合は合計100で、設定どおりに出る', () => {
  const g = CONFIG.gacha, r = seeded('ガチャ'), n = 40000, got: Record<string, number> = {};
  expect(g.grades.reduce((a: number, b) => a + b, 0) + g.brk + g.swap + g.seal).toBe(100);
  for (let i = 0; i < n; i++) { const p = rollPrize(r), k = p.kind === 'seal' || p.grade === null ? p.kind : `g${p.grade}`; got[k] = (got[k] ?? 0) + 100 / n; }
  for (const [k, want] of Object.entries({ g0: g.grades[0], g1: g.grades[1], g2: g.grades[2], brk: g.brk, swap: g.swap, seal: g.seal })) expect(Math.abs(got[k]! - want)).toBeLessThan(1);
});
test('食事は量だけでも、昔の文章だけの記録でも読める', () => {
  expect(publicText({ kind: 'meal', size: 3, text: '' }, null)).toBe('ふつう（定食くらい）');
  expect(publicText({ kind: 'meal', size: 6, text: '焼肉' }, null)).toBe('焼肉（食べ放題）');
  expect(publicText({ kind: 'meal', text: '牛丼' }, null)).toBe('牛丼');
  expect([problemOf({ kind: 'meal', text: '' }), problemOf({ kind: 'meal', size: 9, text: '' })].every(Boolean)).toBe(true);
});
test('仲間向けの文章に実体重は出ない', () => {
  expect(publicText({ kind: 'weight', kg: 71.3 }, -0.3)).toBe('前回から −0.3kg');
  expect(publicText({ kind: 'weight', kg: 71.3 }, null)).not.toContain('71');
});

describe('サイコロの攻撃', () => {
  const o = { awake: 3, maxHp: 3000 }, all: Extra[] = ['rush', 'double', 'relay', 'gift', 'heal'];
  test('役の見分け方とリーチ', () => {
    const name = (...d: number[]) => handOf(d).hand;
    expect([name(1, 1, 1), name(4, 4, 4), name(6, 4, 5), name(3, 1, 2), name(2, 2, 6), name(5, 1, 5), name(1, 3, 6)]).toEqual(['pin', 'zoro', 'shigoro', 'hifumi', 'high', 'low', 'none']);
    expect(handOf([3, 6, 3]).eye).toBe(6); expect([[1, 1], [2, 2], [4, 6], [3, 1], [1, 5]].map(reachOf)).toEqual(['pin', 'zoro', 'shigoro', 'hifumi', null]);
  });
  test('シゴロは中以上、ゾロ目は強以上、ピンゾロは会心以上。目ありの4〜6はミスしない', () => {
    const rng = seeded('floor'), min: Record<string, number> = {};
    for (let i = 0; i < 60000; i++) { const t = throwDice(rng, o), h = handOf(t.dice).hand; min[h] = Math.min(min[h] ?? 9, t.level); expect(t.level === 0).toBe(!t.hits.length); if (h === 'hifumi') expect(t.level === 0 || t.level >= 4).toBe(true); }
    expect(min).toEqual({ none: 0, low: 0, high: 1, shigoro: 2, zoro: 3, pin: 4, hifumi: 0 });
  });
  test('最低保証と上限を守る', () => { const rng = seeded('cap'); for (let i = 0; i < 3000; i++) { expect(throwDice(rng, { ...o, floor: 3 }).level).toBeGreaterThanOrEqual(3); const t = throwDice(rng, { ...o, floor: 1, cap: 3 }); expect(t.level >= 1 && (t.level <= 3)).toBe(true); } });
  test('倍プッシュはピンゾロ・ミス・弱・特大に付かず、出目は半々。赤はほぼ勝つ', () => {
    const rng = seeded('bet'), n = [0, 0, 0], win = [0, 0, 0]; let wins = 0;
    for (let i = 0; i < 40000; i++) { const t = throwDice(rng, o); if (extraOf(rng, t, all) === 'double') { expect(t.level > 1 && t.level < 5).toBe(true); expect(handOf(t.dice).hand).not.toBe('pin'); }
      const b = nextBet(rng); n[b.hint]!++; if (b.die > 3) { win[b.hint]!++; wins++; } }
    expect(Math.abs(wins / 40000 - .5)).toBeLessThan(.01); expect(win[2]! / n[2]!).toBeGreaterThan(.9); expect(win[1]! / n[1]!).toBeGreaterThan(win[0]! / n[0]!);
  });
  test('確定の予告は絶対にガセらない。赤と全員ダッシュは9割以上、金は会心以上', () => {
    const rng = seeded('show'), red = [0, 0], pack = [0, 0];
    for (let i = 0; i < 80000; i++) {
      const t = throwDice(rng, o), extra = extraOf(rng, t, all), p = showOf({ ...t, extra }, rng), good = t.level >= 3 || !!extra;
      if (p.scene && p.scene in SURE) expect(t.level).toBeGreaterThanOrEqual(SURE[p.scene as keyof typeof SURE].min);
      if (p.scene === 'dark' && p.offs === 3) expect(good).toBe(true);
      if (p.aura[2] === 3 || p.scene === 'line' && p.tone === 3) expect(t.level).toBeGreaterThanOrEqual(4);
      if (p.aura[0] > 1 || p.aura[1] - p.aura[0] > 1 || p.aura[2] - p.aura[1] > 1) expect(good).toBe(true);
      if (p.slide) expect(isRare(handOf(t.dice).hand)).toBe(true);
      if (p.aura[2] === 2) { red[0]!++; if (good) red[1]!++; } if (p.scene === 'pack') { pack[0]!++; if (good) pack[1]!++; }
    }
    expect(red[1]! / red[0]!).toBeGreaterThan(.9); expect(pack[1]! / pack[0]!).toBeGreaterThan(.85);
  });
});
test('戦場は前と違う所になる。ゲージは敵の体力で2〜5本', () => {
  const rng = seeded('place'); let last = pickPlace(rng); for (let i = 0; i < 300; i++) { const next = pickPlace(rng, last); expect(next).not.toBe(last); last = next; }
  expect(Object.fromEntries(ENEMIES.map(e => [e.id, gaugeParts(e)]))).toEqual({ moth: 3, daruma: 5, ghost: 4, gold: 2 } as any);
  expect([2, 3, 4, 5].map(approvalsFor)).toEqual([1, 1, 2, 2]);
});
