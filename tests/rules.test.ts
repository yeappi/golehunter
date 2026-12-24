import { describe, expect, test } from 'bun:test';
import { CONFIG, ENEMIES } from '../src/config';
import { addRecord, advance, createState, doAttack, nextQuest } from '../src/app/game';
import { dayKey } from '../src/domain/day';
import { actChance, newQuest, settle } from '../src/domain/quest';

const NOW = Date.parse('2026-12-24T12:00:00+09:00');
const DAY = 86400_000;
const low = () => 0, high = () => 0.999999;

describe('日付', () => {
  test('日本時間の午前4時で切り替わる', () => {
    expect(dayKey(Date.parse('2026-12-24T03:59:00+09:00'))).toBe('2026-12-23');
    expect(dayKey(Date.parse('2026-12-24T04:00:00+09:00'))).toBe('2026-12-24');
  });
});

describe('AP', () => {
  test('同じ行動は1日1回だけ。分けて記録しても増えない', () => {
    let s = createState(NOW, low);
    const a = addRecord(s, NOW, 'meal', '朝パン');
    const b = addRecord(a.state, NOW, 'meal', '昼牛丼');
    expect([a.gained, b.gained, b.state.ap, b.state.records.length]).toEqual([2, 0, 2, 2]);
    expect(addRecord(b.state, NOW + DAY, 'meal', '翌日').gained).toBe(2);
  });
  test('APがなければ攻撃できない。1回で1消費', () => {
    const s = createState(NOW, low);
    expect(doAttack(s, NOW, low)).toBeNull();
    const withAp = addRecord(s, NOW, 'activity', 'x').state;
    expect(doAttack(withAp, NOW, low)!.state.ap).toBe(0);
  });
});

describe('敵の行動', () => {
  test('攻撃するほど確率が下がり、0%にも100%にもならない', () => {
    const chances = [0, 1, 2, 4, 6, 20].map(n => actChance(n));
    expect(chances).toEqual([0.75, 0.55, 0.35, 0.15, 0.05, 0.05]);
  });
  test('何もしなくても動かない日がある／十分やっても動く日がある', () => {
    const q = newQuest('2026-12-24', low, ENEMIES[1]!);
    expect(settle(q, '2026-12-25', high).events[0]!.action).toBeNull();
    const busy = { ...q, usedByDay: { '2026-12-24': 6 } };
    expect(settle(busy, '2026-12-25', low).events[0]!.action).not.toBeNull();
  });
  test('同じ日は二度締めない', () => {
    const q = newQuest('2026-12-24', low, ENEMIES[1]!);
    const once = settle(q, '2026-12-26', low).quest;
    expect(settle(once, '2026-12-26', low).events).toEqual([]);
  });
  test('日数減少は1クエスト1回まで', () => {
    const q = newQuest('2026-12-24', low, ENEMIES[2]!);
    const cut = () => 0.74;  // 行動し、重みの後半（日数減少）を引く
    const end = settle({ ...q, days: 20 }, '2027-01-05', cut).quest;
    expect(end.dayCuts).toBeLessThanOrEqual(CONFIG.maxDayCutsPerQuest);
  });
});

describe('勝敗', () => {
  test('期限を過ぎると失敗し、APは消える', () => {
    let s = addRecord(createState(NOW, low), NOW, 'meal', 'x').state;
    s = advance(s, NOW + 10 * DAY, high);
    expect([s.quest.status, s.losses, s.ap]).toEqual(['lost', 1, 0]);
    expect(nextQuest(s, NOW + 10 * DAY, low).quest.status).toBe('active');
  });
  test('HPを削り切ると勝利', () => {
    let s = createState(NOW, low);
    s = { ...s, ap: 1, quest: { ...s.quest, hp: 1 } };
    const r = doAttack(s, NOW, low)!;
    expect([r.state.quest.status, r.state.wins]).toEqual(['won', 1]);
    expect(doAttack(r.state, NOW, low)).toBeNull();
  });
});
