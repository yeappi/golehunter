import { beforeEach, describe, expect, test } from 'bun:test';
import type { Command, Result } from '../src/app/commands';
import { viewFor } from '../src/app/view';
import { advance, apply, emptyWorld, questOf, startQuest, type World } from '../src/app/world';
import { LocalBackend } from '../src/data/local/backend';
import { DAY_MS } from '../src/domain/day';

const NOW = Date.parse('2026-12-24T12:00:00+09:00');
const low = () => 0, high = () => 0.999999;
let w: World, n = 0;
const run = (who: string, cmd: any, at = NOW, id = `c${n++}`): Result => apply(w, who, { ...cmd, id } as Command, at, low);
const meal = (text = '牛丼') => ({ type: 'record.add', input: { kind: 'meal', text } });
const ap = (g: string, u: string) => w.members.find(m => m.groupId === g && m.userId === u)!.ap;

beforeEach(() => {
  w = emptyWorld(NOW);
  w.users = ['a', 'b', 'c'].map(id => ({ id, name: id, color: '#fff' }));
  w.groups = [{ id: 'g1', name: '1', createdDay: '2026-12-24' }, { id: 'g2', name: '2', createdDay: '2026-12-24' }];
  w.members = [['g1', 'a'], ['g1', 'b'], ['g2', 'a'], ['g2', 'c']].map(([groupId, userId]) => ({ groupId: groupId!, userId: userId!, ap: 0, joinedAt: 0 }));
  for (const g of w.groups) startQuest(w, g.id, '2026-12-24', low);
});

describe('記録とAP', () => {
  test('1回の記録が、コピーされずに全グループへ届く', () => {
    run('a', meal());
    expect([ap('g1', 'a'), ap('g2', 'a'), ap('g1', 'b'), w.records.length]).toEqual([2, 2, 0, 1]);
    expect(viewFor(w, 'b', NOW).feed[0]!.text).toBe('牛丼');
    expect(viewFor(w, 'c', NOW).feed[0]!.text).toBe('牛丼');
  });
  test('分けて書いても、消して書き直しても、1日分のAPは同じ', () => {
    run('a', meal('朝')); run('a', meal('昼'));
    run('a', { type: 'record.delete', recordId: w.records[0]!.id }); run('a', meal('朝'));
    expect(ap('g1', 'a')).toBe(2);
    run('a', meal(), NOW + DAY_MS); expect(ap('g1', 'a')).toBe(4);
  });
  test('会話ではAPは増えない。いいねは1日1回、付け外ししても増えない', () => {
    run('b', meal()); const recordId = w.records[0]!.id;
    run('a', { type: 'message.send', groupId: 'g1', text: 'やあ' }); expect(ap('g1', 'a')).toBe(0);
    for (let i = 0; i < 3; i++) run('a', { type: 'like.toggle', recordId });
    expect([ap('g1', 'a'), w.likes.length]).toEqual([1, 1]);
  });
});

describe('全グループをまとめた活動欄', () => {
  test('2つのグループで一緒の人の記録は1件。1回のいいねが両方に付き、1回で外れる', () => {
    w.members.push({ groupId: 'g2', userId: 'b', ap: 0, joinedAt: 0 });
    run('b', meal()); const recordId = w.records[0]!.id;
    expect([viewFor(w, 'a', NOW).feed.length, viewFor(w, 'a', NOW).feedUnread]).toEqual([1, 1]);
    run('a', { type: 'like.toggle', recordId });
    expect(w.likes.map(l => l.groupId)).toEqual(['g1', 'g2']);
    expect(viewFor(w, 'b', NOW).feed[0]).toMatchObject({ likes: 1 });
    expect(viewFor(w, 'c', NOW).feed[0]).toMatchObject({ likes: 1, liked: false });
    run('a', { type: 'like.toggle', recordId }); expect(w.likes.length).toBe(0);
  });
  test('一緒のグループがない人のいいねは断る。開くと未読が消える', () => {
    run('b', meal());
    expect(() => run('c', { type: 'like.toggle', recordId: w.records[0]!.id })).toThrow();
    expect(viewFor(w, 'a', NOW + 1).feedUnread).toBe(1);
    run('a', { type: 'tab.read', groupId: 'g1', tab: 'feed' }, NOW + 1);
    expect(viewFor(w, 'a', NOW + 2).feedUnread).toBe(0);
  });
});

describe('見える範囲', () => {
  test('他人の画面データのどこにも実体重が入らない', () => {
    run('a', { type: 'record.add', input: { kind: 'weight', kg: 71.3 } });
    run('a', { type: 'record.add', input: { kind: 'weight', kg: 70.9 } });
    const seen = JSON.stringify(viewFor(w, 'b', NOW));
    expect(seen).not.toContain('71.3'); expect(seen).not.toContain('70.9'); expect(seen).toContain('−0.4kg');
  });
  test('隠した記録・消した記録・参加していないグループは見えない', () => {
    run('a', meal('秘密')); const recordId = w.records[0]!.id;
    run('a', { type: 'record.share', recordId, shared: false });
    run('a', { type: 'message.send', groupId: 'g1', text: '内緒話' });
    expect(JSON.stringify(viewFor(w, 'b', NOW))).not.toContain('秘密');
    expect(JSON.stringify(viewFor(w, 'c', NOW))).not.toContain('内緒話');
    expect(() => run('b', { type: 'like.toggle', recordId })).toThrow();
  });
  test('後から入ったグループには、参加前の記録を見せない', () => {
    run('b', meal('昔の記録'));
    w.members.push({ groupId: 'g2', userId: 'b', ap: 0, joinedAt: NOW + 1000 });
    expect(JSON.stringify(viewFor(w, 'c', NOW + 2000))).not.toContain('昔の記録');
    run('b', meal('今の記録'), NOW + 2000);
    expect(JSON.stringify(viewFor(w, 'c', NOW + 3000))).toContain('今の記録');
  });
  test('他人の記録や、参加していないグループは操作できない', () => {
    run('a', meal());
    expect(() => run('b', { type: 'record.delete', recordId: w.records[0]!.id })).toThrow();
    expect(() => run('c', { type: 'message.send', groupId: 'g1', text: 'x' })).toThrow();
    expect(() => run('c', { type: 'quest.attack', groupId: 'g1' })).toThrow();
  });
});

describe('討伐', () => {
  test('同じ操作が二重に届いても、AP・HP・抽選は1回分', () => {
    run('a', meal());
    const one = run('a', { type: 'quest.attack', groupId: 'g1' }, NOW, 'same'), hp = questOf(w, 'g1')!.hp;
    expect(run('a', { type: 'quest.attack', groupId: 'g1' }, NOW, 'same')).toEqual(one);
    expect([ap('g1', 'a'), questOf(w, 'g1')!.hp, w.attacks.length]).toEqual([1, hp, 1]);
  });
  test('片方のグループで攻撃しても、もう片方のAPと敵は変わらない', () => {
    run('a', meal()); run('a', { type: 'quest.attack', groupId: 'g1' });
    expect(ap('g2', 'a')).toBe(2); expect(questOf(w, 'g2')!.hp).toBe(questOf(w, 'g2')!.maxHp);
  });
  test('APがなければ攻撃できない', () => expect(() => run('a', { type: 'quest.attack', groupId: 'g1' })).toThrow());
  test('倒すと勝利とMVPが残り、次の敵へ進める。二人が同時に押しても敵は1体', () => {
    run('a', meal()); w.quests[0]!.hp = 1;
    run('a', { type: 'quest.attack', groupId: 'g1' });
    expect(w.reports.at(-1)).toMatchObject({ kind: 'won', mvp: ['a'] });
    expect(() => run('a', { type: 'quest.attack', groupId: 'g1' })).toThrow();
    run('a', { type: 'quest.next', groupId: 'g1' }); run('b', { type: 'quest.next', groupId: 'g1' });
    expect(w.quests.filter(q => q.groupId === 'g1').length).toBe(2);
  });
  test('長く放置すると失敗してAPが消え、翌日に次の敵が現れる', () => {
    run('a', meal());
    advance(w, NOW + 3 * DAY_MS, high);
    expect([questOf(w, 'g1')!.status, ap('g1', 'a')]).toEqual(['lost', 0]);
    advance(w, NOW + 4 * DAY_MS, high);
    expect(questOf(w, 'g1')!.status).toBe('active');
  });
});

describe('ブラウザ内の仮サーバー', () => {
  const store = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }; };
  test('断られた操作では何も変わらない。保存は読み直しても残る', async () => {
    const s = store(), b = new LocalBackend(s, low, () => NOW);
    const before = await b.view();
    const bad = await b.send({ id: 'x', type: 'record.add', input: { kind: 'weight', kg: 999 } });
    expect(bad.ok).toBe(false); expect(bad.view).toEqual(before);
    await b.send({ id: 'y', type: 'record.add', input: { kind: 'meal', text: 'カレー' } });
    expect((await new LocalBackend(s, low, () => NOW).view()).records.length).toBe(1);
  });
  test('保存できない環境でも動く', async () => {
    const b = new LocalBackend(null, low, () => NOW); await b.view();
    await b.send({ id: 'y', type: 'record.add', input: { kind: 'meal', text: 'カレー' } });
    expect([(await b.view()).records.length, b.persistent]).toEqual([1, false]);
  });
  test('60日放置しても開ける', async () => {
    const s = store(); let now = NOW;
    const b = new LocalBackend(s, Math.random, () => now); await b.view(); now += 60 * DAY_MS;
    expect((await b.view()).groups.length).toBe(2);
  });
});
