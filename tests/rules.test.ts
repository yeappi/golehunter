import { describe, expect, test } from 'bun:test';
import { CONFIG, ENEMIES } from '../src/config';
import { addDays, dayKey, dayStart } from '../src/domain/day';
import { cardOf, missedShare, risesOf, rollAp } from '../src/domain/cards';
import { actChance, approvalsFor, gaugeParts, newQuest, pickPlace, settle, stepsOf } from '../src/domain/quest';
import { seeded } from '../src/domain/rng';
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
  test('同じ人・同じ日なら同じカード。高い期待度ほど当たりやすい', () => {
    expect(cardOf('a', '2026-12-24', 'meal')).toEqual(cardOf('a', '2026-12-24', 'meal'));
    const rates = CONFIG.cards.map(c => c.rate);
    expect(rates).toEqual([...rates].sort((a, b) => a - b));
    expect(Math.max(...rates)).toBeLessThan(1);
  });
  test('外れは0。どのカードでも10が出る', () => {
    for (const c of CONFIG.cards) {
      expect(rollAp(c, high)).toBe(0);
      expect(rollAp(c, low)).toBe(10);
    }
  });
  test('開封の色は、上がるほど当たっている割合が高い', () => {
    const r = seeded('色'), hit = [0, 0, 0, 0], all = [0, 0, 0, 0];
    CONFIG.cards.forEach((c, i) => { for (let n = 0; n < c.appear * 2000; n++) { const ap = rollAp(c, r), end = i + risesOf(i, ap, r); all[end]!++; if (ap) hit[end]!++; } });
    const rate = all.map((n, i) => hit[i]! / n);
    for (let i = 1; i < 4; i++) expect(rate[i]!).toBeGreaterThan(rate[i - 1]! + 0.03);
    expect(rate[3]!).toBeLessThan(0.95);     // 金でもガセることがある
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

test('ステップは段が多いほど強い攻撃の割合が高く、4段目は会心だけ', () => {
  const rng = seeded('step'), odds = [3000, 4500, 2000, 500], n = [0, 0, 0, 0, 0], good = [0, 0, 0, 0, 0];
  odds.forEach((count, tier) => { for (let i = 0; i < count; i++) { const s = stepsOf(tier, rng); n[s]!++; if (tier >= 2) good[s]!++; } });
  const rate = [1, 2, 3, 4].map(s => good[s]! / n[s]!); expect(rate).toEqual([...rate].sort((a, b) => a - b));
  for (let i = 0; i < 500; i++) for (const t of [0, 1, 2]) expect(stepsOf(t, rng)).toBeLessThan(4);
});
test('戦場は前と違う所になる。ゲージは敵の体力で2〜5本', () => {
  const rng = seeded('place'); let last = pickPlace(rng); for (let i = 0; i < 300; i++) { const next = pickPlace(rng, last); expect(next).not.toBe(last); last = next; }
  expect(Object.fromEntries(ENEMIES.map(e => [e.id, gaugeParts(e)]))).toEqual({ moth: 3, daruma: 5, ghost: 4, gold: 2 } as any);
  expect([2, 3, 4, 5].map(approvalsFor)).toEqual([1, 1, 2, 2]);
});
