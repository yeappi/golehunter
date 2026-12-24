import { describe, expect, test } from 'bun:test';
import { CONFIG, ENEMIES } from '../src/config';
import { addDays, dayKey, dayStart } from '../src/domain/day';
import { actChance, newQuest, settle } from '../src/domain/quest';
import { publicText } from '../src/domain/records';

const low = () => 0, high = () => 0.999999;
const quest = (enemy = 1, members = 1) => newQuest({ id: 'q', groupId: 'g' }, members, '2026-12-24', low, ENEMIES[enemy]!);

test('日付は日本時間の午前4時で切り替わる', () => {
  expect(dayKey(Date.parse('2026-12-24T03:59:00+09:00'))).toBe('2026-12-23');
  expect(dayKey(Date.parse('2026-12-24T04:00:00+09:00'))).toBe('2026-12-24');
  expect(dayStart('2026-12-24')).toBe(Date.parse('2026-12-24T04:00:00+09:00'));
});

describe('敵の行動', () => {
  test('攻撃するほど確率が下がり、0%にも100%にもならない', () => {
    expect([0, 1, 2, 4, 6, 20].map(n => actChance(n, 1))).toEqual([0.75, 0.55, 0.35, 0.15, 0.05, 0.05]);
  });
  test('グループ合計で見る。4人中1人が休むと確率が上がる', () => {
    expect(actChance(12, 4)).toBeGreaterThan(actChance(16, 4));
  });
  test('何もしなくても動かない日がある／十分やっても動く日がある', () => {
    expect(settle(quest(), '2026-12-25', high).turns[0]!.action).toBeNull();
    expect(settle({ ...quest(), usedByDay: { '2026-12-24': 6 } }, '2026-12-25', low).turns[0]!.action).not.toBeNull();
  });
  test('同じ日は二度締めない', () => {
    const once = settle(quest(), '2026-12-26', low).quest;
    expect(settle(once, '2026-12-26', low).turns).toEqual([]);
  });
  test('回復量は人数に比例し、最大HPを超えない', () => {
    const hurt = { ...quest(1, 4), hp: 500 };
    expect(settle(hurt, '2026-12-25', low).turns[0]!.amount).toBe(40);
    expect(settle(quest(1, 4), '2026-12-25', low).turns[0]!.amount).toBe(0);
  });
  test('日数減少は1クエスト1回まで', () => {
    expect(settle({ ...quest(2), days: 20 }, '2027-01-05', () => 0.74).quest.dayCuts).toBeLessThanOrEqual(CONFIG.maxDayCutsPerQuest);
  });
});

test('期限を過ぎると失敗し、終わった日が残る', () => {
  const q = settle(quest(), '2027-01-05', high).quest;
  expect([q.status, q.endedDay]).toEqual(['lost', addDays(q.startDay, q.days)]);
});
test('仲間向けの文章に実体重は出ない', () => {
  expect(publicText({ kind: 'weight', kg: 71.3 }, -0.3)).toBe('前回から −0.3kg');
  expect(publicText({ kind: 'weight', kg: 71.3 }, null)).not.toContain('71');
});
