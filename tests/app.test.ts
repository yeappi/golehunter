import { beforeEach, describe, expect, test } from 'bun:test';
import type { Command, Result } from '../src/app/commands';
import { viewFor } from '../src/app/view';
import { advance, apply, emptyWorld, missedOf, questOf, startQuest, upgrade, type World } from '../src/app/world';
import { CONFIG } from '../src/config';
import { LocalBackend } from '../src/data/local/backend';
import { soloSubs, teamSub } from '../src/app/subs';
import { DAY_MS, addDays } from '../src/domain/day';

const NOW = Date.parse('2026-12-24T12:00:00+09:00');
const low = () => 0, high = () => 0.999999;
let w: World, n = 0;
/** 決めた順に出て、尽きたら rest を出し続ける乱数 */
const script = (list: number[], rest = 0.999) => { let i = 0; return () => list[i++] ?? rest; };
const dice = (...d: number[]) => d.map(x => (x - 0.5) / 6);
/** 目なしの弱い攻撃。特殊攻撃は付かず、承認攻撃だけ出る */
const plain = () => script([...dice(1, 3, 6), 0.5, 0, 0, 0.999, 0]);
const run = (who: string, cmd: any, at = NOW, id = `c${n++}`, rng = cmd.type === 'quest.attack' ? plain() : low): Result => apply(w, who, { ...cmd, id } as Command, at, rng);
const meal = (text = '牛丼') => ({ type: 'record.add', input: { kind: 'meal', text } });
const ap = (g: string, u: string) => w.members.find(m => m.groupId === g && m.userId === u)!.ap;

beforeEach(() => {
  w = emptyWorld(NOW);
  w.users = ['a', 'b', 'c'].map(id => ({ id, name: id, color: '#fff' }));
  w.groups = [{ id: 'g1', name: '1', createdDay: '2026-12-24' }, { id: 'g2', name: '2', createdDay: '2026-12-24' }];
  w.members = [['g1', 'a'], ['g1', 'b'], ['g2', 'a'], ['g2', 'c']].map(([groupId, userId]) => ({ groupId: groupId!, userId: userId!, ap: 0, joinedAt: 0 }));
  for (const g of w.groups) startQuest(w, g.id, '2026-12-24', low);
  for (const q of w.quests) q.power = 1;   // 人数の補正は別に試すので、ここでは1倍
});

describe('記録とAP', () => {
  test('1回の記録が、コピーされずに全グループへ届く', () => {
    run('a', meal());
    expect([ap('g1', 'a'), ap('g2', 'a'), ap('g1', 'b'), w.records.length]).toEqual([10, 10, 0, 1]);
    expect(viewFor(w, 'b', NOW).groups[0]!.feed[0]!.text).toBe('牛丼');
    expect(viewFor(w, 'c', NOW).groups[0]!.feed[0]!.text).toBe('牛丼');
  });
  const H = 3600_000, EARLY = Date.parse('2026-12-24T05:00:00+09:00'), offer = (at: number, id = 'meal') => viewFor(w, 'a', at).cards.find(c => c.id === id)!;
  test('食事は4時間空けば50%、空かなければ5%。戻る時刻が出る', () => {
    expect(offer(EARLY)).toMatchObject({ expect: 50, high: true, nextAt: null });
    expect(run('a', meal('朝'), EARLY)).toMatchObject({ drawn: true, expect: 50 });
    expect(offer(EARLY + H)).toMatchObject({ expect: 5, high: false, nextAt: EARLY + 4 * H });
    expect(run('a', meal('おやつ'), EARLY + H)).toMatchObject({ expect: 5 });
    expect(offer(EARLY + 4 * H)).toMatchObject({ expect: 50, nextAt: null });          // 間の記録で、待ち時間は延びない
    expect(offer(EARLY + H, 'exercise')).toMatchObject({ expect: 50 });                // 運動は別に数える
    const late = EARLY + 21 * H; run('a', meal('夜食'), late); expect(offer(late + H)).toMatchObject({ expect: 5, nextAt: null }); expect(offer(late + 2.5 * H)).toMatchObject({ expect: 50 });   // 深夜でも待つ。4時で日付が変われば戻る
  });
  test('50%はそれぞれ1日3回、5%は食事と運動を合わせて3回まで。消して書き直しても増えない', () => {
    const got = [0, 4, 8, 12].map(h => (run('a', meal(), EARLY + h * H) as any).expect); expect(got).toEqual([50, 50, 50, 5]);
    for (const r of [...w.records]) run('a', { type: 'record.delete', recordId: r.id });
    expect((run('a', { type: 'record.add', input: { kind: 'exercise', level: 0, minutes: null } }, EARLY + 12 * H) as any).expect).toBe(50);
    expect([meal(), meal(), meal()].map(m => (run('a', m, EARLY + 13 * H) as any).expect)).toEqual([5, 5, undefined]);
    expect(offer(EARLY + 13 * H)).toMatchObject({ expect: null, nextAt: null });
    expect(run('a', meal(), NOW + DAY_MS)).toMatchObject({ expect: 50 });
  });
  test('外れたカードは引き直せない。起きてる扱いにはなる', () => {
    expect(apply(w, 'a', { ...meal(), id: 'm1' } as Command, NOW, high)).toMatchObject({ gained: 0, drawn: true, expect: 50 });
    expect(offer(NOW).high).toBe(false);
    expect(viewFor(w, 'a', NOW).groups[0]!.members.find(m => m.id === 'a')!.active).toBe(true);
  });
  test('会話ではAPは増えない。いいねは1日1回、付け外ししても増えない', () => {
    run('b', meal()); const recordId = w.records[0]!.id;
    run('a', { type: 'message.send', groupId: 'g1', text: 'やあ' }); expect(ap('g1', 'a')).toBe(0);
    for (let i = 0; i < 3; i++) run('a', { type: 'like.toggle', recordId });
    expect([ap('g1', 'a'), w.likes.length]).toEqual([1, 1]);
  });
});

describe('仲間の動きと通知', () => {
  test('1回のいいねが、一緒にいる全グループに付いて1回で外れる。通知は本人に1件だけ', () => {
    w.members.push({ groupId: 'g2', userId: 'b', ap: 0, joinedAt: 0 });
    run('b', meal()); const recordId = w.records[0]!.id, like = { type: 'like.toggle', recordId };
    run('a', like);
    expect(viewFor(w, 'a', NOW).groups.map(g => [g.feed[0]!.likes, g.feed[0]!.liked])).toEqual([[1, true], [1, true]]);
    expect(viewFor(w, 'b', NOW).notices).toMatchObject([{ kind: 'like', text: '牛丼', from: { id: 'a' } }]);
    expect([viewFor(w, 'a', NOW).notices.length, viewFor(w, 'c', NOW).notices.length]).toEqual([0, 0]);
    run('a', like); expect([w.likes.length, w.notices.length]).toEqual([0, 0]);
    run('a', like); run('b', { type: 'record.delete', recordId }); expect(viewFor(w, 'b', NOW).notices.length).toBe(0);
  });
  test('一緒のグループがない人のいいねは断る', () => {
    run('b', meal());
    expect(() => run('c', { type: 'like.toggle', recordId: w.records[0]!.id })).toThrow();
  });
  test('リアクションは相手に届き、自分の発言へは届かない。開くと既読になる', () => {
    run('a', { type: 'message.send', groupId: 'g1', text: 'やあ' }); const messageId = w.messages[0]!.id;
    run('a', { type: 'message.react', messageId, reaction: '草' }); run('b', { type: 'message.react', messageId, reaction: 'えらい' });
    expect(viewFor(w, 'a', NOW)).toMatchObject({ noticeUnread: 1, notices: [{ kind: 'react', reaction: 'えらい', text: 'やあ' }] });
    run('a', { type: 'notice.read' }); expect(viewFor(w, 'a', NOW).noticeUnread).toBe(0);
  });
  test('続けた攻撃は会話で1件にまとまる。敵が変わっても前の分が残る', () => {
    run('a', meal()); run('a', meal()); for (let i = 0; i < 2; i++) run('a', { type: 'quest.attack', groupId: 'g1' });
    w.quests[0]!.status = 'won'; run('a', { type: 'quest.next', groupId: 'g1' });
    expect(viewFor(w, 'b', NOW).groups[0]).toMatchObject({ raids: [{ userId: 'a', count: 2 }], attacks: [] });
  });
});

describe('まだの人を吊るす', () => {
  const poke = (to: string, line = 0) => ({ type: 'member.poke', groupId: 'g1', to, line });
  test('煽りは相手の通知と会話に届く。記録した瞬間に解除され、もう煽れない', () => {
    run('a', poke('b')); expect(() => run('a', poke('b'))).toThrow(); run('a', poke('b', 1));
    expect(viewFor(w, 'b', NOW).notices).toMatchObject([{ kind: 'poke', from: { id: 'a' } }, { kind: 'poke' }]);
    expect(viewFor(w, 'a', NOW)).toMatchObject({ notices: [], groups: [{ pokes: [{ to: 'b' }, { to: 'b' }] }, {}] });
    run('b', meal());
    expect(viewFor(w, 'a', NOW).groups[0]).toMatchObject({ members: [{ active: false }, { active: true }], feed: [{ woke: true }] });
    expect(() => run('a', poke('b', 2))).toThrow();
  });
  test('自分・別グループの人・知らない言葉は煽れない。いいねだけでは起きたことにならない', () => {
    for (const bad of [poke('a'), poke('c'), poke('b', 99)]) expect(() => run('a', bad)).toThrow();
    run('b', meal()); run('a', { type: 'like.toggle', recordId: w.records[0]!.id });
    expect(viewFor(w, 'a', NOW).groups[0]!.members[0]!.active).toBe(false);
  });
  test('戦犯はダメージではなく、サボった日数で決まる。途中参加の人は参加前を数えない', () => {
    w.quests[0]!.days = 3; w.members.push({ groupId: 'g1', userId: 'c', ap: 0, joinedAt: NOW + 2 * DAY_MS });
    run('a', meal()); run('a', meal(), NOW + DAY_MS); run('b', meal());
    advance(w, NOW + DAY_MS, high); advance(w, NOW + 2 * DAY_MS, high); advance(w, NOW + 3 * DAY_MS, high);
    const lost = w.reports.find(r => r.kind === 'lost' && r.groupId === 'g1')!;
    expect(lost).toMatchObject({ slept: { a: 1, b: 2, c: 1 }, culprit: ['b'] });
    expect(viewFor(w, 'b', NOW + 3 * DAY_MS).career).toMatchObject({ guilty: 1, slept: 2 });
    expect(viewFor(w, 'a', NOW + 3 * DAY_MS).career.groups[0]!.worst).toBe('b 1回');
  });
  test('全員が毎日記録して負けたら、戦犯なし', () => {
    w.quests[0]!.hp = w.quests[0]!.maxHp = 9999;      // 余ったAPの自動攻撃で倒れないように
    for (let d = 0; d < w.quests[0]!.days; d++) { advance(w, NOW + d * DAY_MS, high); run('a', meal(), NOW + d * DAY_MS); run('b', meal(), NOW + d * DAY_MS); }
    advance(w, NOW + w.quests[0]!.days * DAY_MS, high);
    expect(w.reports.find(r => r.kind === 'lost' && r.groupId === 'g1')).toMatchObject({ culprit: [], slept: {} });
  });
});

describe('戦績と目標', () => {
  test('通算は、古い攻撃の明細が消えても減らない', () => {
    run('a', meal()); w.quests[0]!.hp = 1; run('a', { type: 'quest.attack', groupId: 'g1' });
    const before = viewFor(w, 'a', NOW).career;
    expect(before).toMatchObject({ kills: 1, mvp: 1, hits: 1, killsBy: { [w.quests[0]!.enemyId]: 1 } });
    expect(viewFor(w, 'b', NOW).career).toMatchObject({ kills: 1, mvp: 0, damage: 0 });
    for (const m of w.members) m.ap = 0;
    advance(w, NOW + 20 * DAY_MS, high);
    expect(w.attacks.length).toBe(0);
    const after = viewFor(w, 'a', NOW + 20 * DAY_MS).career;
    expect([after.damage, after.kills]).toEqual([before.damage, 1]); expect(after.groups[0]!.lost).toBeGreaterThan(0);
  });
  test('前の版の保存データも開けて、残っている明細から通算を数える', () => {
    run('a', meal()); run('a', { type: 'quest.attack', groupId: 'g1' });
    const now = viewFor(w, 'a', NOW).career, old = structuredClone(w) as any;
    delete old.tallies; delete old.notices; delete old.goals; delete old.pokes; delete old.wallets; delete old.uses; delete old.subs; delete old.teamDone;
    expect(viewFor(upgrade(old), 'a', NOW).career).toEqual(now);
  });
  test('目標は本人だけに見える。おかしな体重は断る', () => {
    run('a', { type: 'goal.set', kg: 62.5, text: '夏まで' });
    expect(viewFor(w, 'a', NOW).goal).toMatchObject({ kg: 62.5, text: '夏まで' });
    const seen = JSON.stringify(viewFor(w, 'b', NOW)); expect(seen).not.toContain('62.5'); expect(seen).not.toContain('夏まで');
    expect(() => run('a', { type: 'goal.set', kg: NaN, text: '' })).toThrow();
  });
});

describe('見える範囲', () => {
  test('他人の画面データのどこにも実体重が入らない', () => {
    run('a', { type: 'record.add', input: { kind: 'weight', kg: 71.3 } });
    run('a', { type: 'record.add', input: { kind: 'weight', kg: 70.9 } }, NOW + DAY_MS);
    const seen = JSON.stringify(viewFor(w, 'b', NOW + DAY_MS));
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
    expect([ap('g1', 'a'), questOf(w, 'g1')!.hp, w.attacks.length]).toEqual([9, hp, 1]);
  });
  test('片方のグループで攻撃しても、もう片方のAPと敵は変わらない', () => {
    run('a', meal()); run('a', { type: 'quest.attack', groupId: 'g1' });
    expect(ap('g2', 'a')).toBe(10); expect(questOf(w, 'g2')!.hp).toBe(questOf(w, 'g2')!.maxHp);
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

describe('直す・余ったAP', () => {
  test('同じ日の体重を直すと、記録は1件のまま。増減は前の日と比べ、いいねも残る', () => {
    const kg = (n: number, at = NOW) => run('a', { type: 'record.add', input: { kind: 'weight', kg: n } }, at);
    kg(72); kg(71, NOW + DAY_MS); run('b', { type: 'like.toggle', recordId: w.records[1]!.id }, NOW + DAY_MS);
    expect(kg(71.5, NOW + DAY_MS)).toMatchObject({ gained: 0, drawn: false });
    expect(w.records.map(r => [(r.input as any).kg, r.deltaKg])).toEqual([[72, null], [71.5, -0.5]]); expect(w.likes.length).toBeGreaterThan(0);
  });
  test('3:50に余ったAPを自動で使う。威力は半分で会心なし、研ぎ石も減らない', () => {
    run('a', meal()); w.quests[0]!.whet = ['a']; const hp = questOf(w, 'g1')!.hp;
    advance(w, Date.parse('2026-12-25T03:49:00+09:00'), high); expect(ap('g1', 'a')).toBe(10);
    advance(w, Date.parse('2026-12-25T03:51:00+09:00'), high); expect(ap('g1', 'a')).toBe(0);
    const hits = w.attacks.filter(a => a.groupId === 'g1'); expect(hits.length).toBe(10); expect(hits.every(a => a.auto && a.level === 3 && !a.extra && a.day === '2026-12-24')).toBe(true);
    expect([questOf(w, 'g1')!.hp, questOf(w, 'g1')!.whet]).toEqual([hp - hits.reduce((x, a) => x + a.total, 0), ['a']]); expect(hits[0]!.total).toBeLessThanOrEqual(11);
    advance(w, Date.parse('2026-12-25T03:55:00+09:00'), high); expect(w.attacks.filter(a => a.groupId === 'g1').length).toBe(10);
  });
  test('自動攻撃で倒しても勝ち。残ったAPは次の敵へ持ち越す', () => {
    run('a', meal()); w.quests[0]!.hp = 1; advance(w, Date.parse('2026-12-25T03:51:00+09:00'), high);
    expect(w.reports.at(-1)).toMatchObject({ kind: 'won', groupId: 'g1' }); expect(ap('g1', 'a')).toBe(9);
  });
  describe('承認攻撃', () => {
    // 4人のチームで a が引いた状態（あと2人の承認が要る）
    const draw = () => {
      for (const id of ['c', 'd']) { if (id === 'd') w.users.push({ id, name: id, color: '#fff' }); w.members.push({ groupId: 'g1', userId: id, ap: 0, joinedAt: 0 }); }
      Object.assign(w.quests[0]!, { hp: 900, maxHp: 900 }); run('a', meal()); run('a', { type: 'quest.attack', groupId: 'g1' }); return w.strongs[0]!;
    };
    const ok = (who: string) => run(who, { type: 'strong.approve', strongId: w.strongs[0]!.id }) as Extract<Result, { type: 'approve' }>;
    test('偶然出て、APはかからない。待っている間は次が出ない', () => {
      const s = draw(); expect(s).toMatchObject({ userId: 'a', need: 2, status: 'wait' }); expect(ap('g1', 'a')).toBe(9);
      run('a', { type: 'quest.attack', groupId: 'g1' }); expect(w.strongs.length).toBe(1);
    });
    test('1人のチームでは出ない', () => { w.members = w.members.filter(m => m.userId !== 'b'); run('a', meal()); run('a', { type: 'quest.attack', groupId: 'g1' }); expect(w.strongs).toEqual([]); });
    test('そろった瞬間に1回だけ発動する。APは減らず、ダメージは引いた人に付く', () => {
      draw(); run('b', meal()); run('c', meal()); const hp = questOf(w, 'g1')!.hp, left = [ap('g1', 'a'), ap('g1', 'c')];
      expect(ok('b').attack).toBeNull(); const r = ok('c'); expect(r.attack).toMatchObject({ userId: 'a', strong: true, tier: 4 });
      expect(r.attack!.total).toBeGreaterThanOrEqual(90); expect(questOf(w, 'g1')!.hp).toBe(hp - r.attack!.total); expect([ap('g1', 'a'), ap('g1', 'c')]).toEqual(left); expect(() => ok('d')).toThrow();
    });
    test('自分・まだの人・よその人・2回目は承認できない。同じ操作が二重に届いても1人分', () => {
      draw(); expect(() => ok('a')).toThrow(); expect(() => ok('b')).toThrow(); expect(() => ok('x')).toThrow();
      run('b', meal()); const cmd = { type: 'strong.approve', strongId: w.strongs[0]!.id }; run('b', cmd, NOW, 'same'); run('b', cmd, NOW, 'same'); expect(w.strongs[0]!.ok).toEqual(['b']); expect(() => ok('b')).toThrow();
    });
    test('3:50までにそろわなければ不発。待たせた人が残る', () => {
      draw(); run('b', meal()); ok('b'); advance(w, Date.parse('2026-12-25T03:49:00+09:00'), high); expect(w.strongs[0]!.status).toBe('wait');
      advance(w, Date.parse('2026-12-25T03:51:00+09:00'), high); expect(w.strongs[0]).toMatchObject({ status: 'missed', waited: ['c', 'd'] }); expect(() => ok('c')).toThrow();
    });
    test('先に敵を倒したら消える。不発あつかいにはしない', () => { draw(); w.quests.find(q => q.groupId === 'g1')!.hp = 1; run('a', { type: 'quest.attack', groupId: 'g1' }); expect(w.strongs[0]!.status).toBe('gone'); });
  });
  describe('サイコロの特殊攻撃', () => {
    // シゴロの斬り（10）に、狙った特殊攻撃を付ける。pick は内訳の中の位置
    const hit = (pick: number, rest: number[], who = 'a', fall = 0.999) => run(who, { type: 'quest.attack', groupId: 'g1' }, NOW, `h${n++}`, script([...dice(4, 5, 6), 0.1, 0, 0.5, 0, pick, ...rest], fall)) as Extract<Result, { type: 'attack' }>;
    const bet = (go: boolean, next: number[] = [], who = 'a') => run(who, { type: 'quest.bet', groupId: 'g1', go }, NOW, `b${n++}`, script(next)) as Extract<Result, { type: 'bet' }>;
    const me = (u = 'a') => w.members.find(m => m.groupId === 'g1' && m.userId === u)!;
    beforeEach(() => { Object.assign(w.quests[0]!, { hp: 900, maxHp: 900 }); run('a', meal()); });

    test('連チャンは力を使わず、役が切れるまで続く。サブクエストには1回と数える', () => {
      const r = hit(0.1, [...dice(1, 1, 3), 0.3, 0, 0.5, ...dice(4, 5, 6), 0.1, 0, 0.5, ...dice(1, 3, 6), 0.5, 0, 0]);
      expect(r.attack).toMatchObject({ extra: 'rush', total: 10, end: [1, 3, 6] }); expect(r.more.length).toBe(2); expect(r.more[1]!.total).toBe(30);   // 2連目: 1.5倍 × 強い役で2倍
      expect(ap('g1', 'a')).toBe(9); expect(questOf(w, 'g1')!.hp).toBe(900 - r.attack.total - r.more.reduce((x, a) => x + a.total, 0));
      expect(viewFor(w, 'b', NOW).groups[0]!.raids[0]).toMatchObject({ count: 1, feats: ['2連チャン'] });
    });
    test('倍プッシュは、止めるまで当たらない。次の目は画面に渡さない', () => {
      hit(0.4, [0.9, 0]); expect(questOf(w, 'g1')!.hp).toBe(900); expect(viewFor(w, 'a', NOW).groups[0]!.quest!.bet).toEqual({ now: 10, won: 0, hint: 0 });
      expect(viewFor(w, 'b', NOW).groups[0]!.quest!.bet).toBeNull(); expect(() => bet(true, [], 'b')).toThrow();
      expect(bet(true, [0.9, 0])).toMatchObject({ now: 20, attack: null }); expect(bet(false).attack).toMatchObject({ total: 20, bet: 1 }); expect(questOf(w, 'g1')!.hp).toBe(880); expect(() => bet(true)).toThrow();
    });
    test('負けると全部消え、次は必ず当たる。3連勝で8倍になって終わる', () => {
      hit(0.4, [0.1, 0]); expect(bet(true)).toMatchObject({ now: 0, attack: { total: 0, bet: -1 } }); expect([questOf(w, 'g1')!.hp, me().spirit]).toEqual([900, true]);
      hit(0.4, [0.9, 0]); bet(true, [0.9, 0]); bet(true, [0.9, 0]); expect(bet(true).attack).toMatchObject({ total: 80, bet: 3, level: 5 }); expect(w.bets).toEqual([]);
    });
    test('倍プッシュの途中で閉じたら、今の威力で当たる。先に倒されたら力を返す', () => {
      hit(0.4, [0.9, 0]); advance(w, NOW + 100_000, high); expect(questOf(w, 'g1')!.hp).toBe(900); advance(w, NOW + 200_000, high); expect(questOf(w, 'g1')!.hp).toBe(890);
      hit(0.4, [0.9, 0]); const left = ap('g1', 'a'); run('b', meal()); questOf(w, 'g1')!.hp = 1; run('b', { type: 'quest.attack', groupId: 'g1' }); expect([w.bets.length, ap('g1', 'a')]).toEqual([0, left + 1]);
    });
    test('リレーは起きている人だけが続き、寝ている人で途切れる', () => {
      run('b', meal()); w.members.push({ groupId: 'g1', userId: 'c', ap: 0, joinedAt: 0 });
      const r = hit(0.8, [0.1, 0.9, 0.9]); expect(r.attack).toMatchObject({ extra: 'relay', end: 'c' }); expect(r.more).toMatchObject([{ userId: 'b', total: 24, from: r.attack.id }]); expect(ap('g1', 'b')).toBe(10);
    });
    test('置き土産をもらった人の次の攻撃は、必ず強以上。1回で消える', () => {
      run('b', meal()); expect(hit(0.97, [0]).attack.gift).toBe('b'); expect(viewFor(w, 'b', NOW).notices.some(x => x.kind === 'gift')).toBe(true);
      run('b', { type: 'quest.attack', groupId: 'g1' }); expect(w.attacks.at(-1)).toMatchObject({ userId: 'b', gifted: true, level: 3 }); expect(questOf(w, 'g1')!.gifts).toEqual([]);
    });
    test('力の回復は、自分・仲間・全員。寝ている人には枕元に置き、その日の記録で渡す', () => {
      expect(hit(0.6, [0, 0.9]).attack.heal).toEqual({ to: 'me', n: 3 }); expect(ap('g1', 'a')).toBe(12);
      expect(hit(0.6, [0.5, 0, 0.5]).attack.heal).toEqual({ to: 'one', n: 2, user: 'b', later: true }); expect(ap('g1', 'b')).toBe(0); expect(viewFor(w, 'b', NOW).notices.find(x => x.kind === 'heal')).toMatchObject({ n: 2, later: true });
      expect(run('b', meal())).toMatchObject({ gained: 10, pillow: 2 }); expect(ap('g1', 'b')).toBe(12);
      const a = ap('g1', 'a'); hit(0.5, [0.9]); expect([ap('g1', 'a'), ap('g1', 'b')]).toEqual([a, 13]);
    });
    test('枕元の力は、日付が変わると消える', () => { hit(0.6, [0.5, 0, 0.5]); advance(w, NOW + DAY_MS, high); expect(run('b', meal(), NOW + DAY_MS)).toEqual({ type: 'ap', gained: 10, drawn: true, expect: 50 }); });
    test('1人のチームでは、仲間が要る物は出ない', () => { w.members = w.members.filter(m => m.userId !== 'b'); const r = hit(0.97, [0]); expect(r.attack.extra).toBe('heal'); expect(r.attack.heal!.to).toBe('me'); });
    test('ヒフミは大ダメージか、敵の回復', () => {
      const q = () => questOf(w, 'g1')!, go = (list: number[]) => { run('a', { type: 'quest.attack', groupId: 'g1' }, NOW, `h${n++}`, script(list)); return w.attacks.at(-1)!; };
      q().hp = 500; const bad = go([...dice(1, 2, 3), 0, 0, 0]); expect(bad).toMatchObject({ level: 0, total: 0, foeHeal: 36 }); expect(q().hp).toBe(536);
      w.members.find(m => m.userId === 'a')!.spirit = false;
      const good = go([...dice(1, 2, 3), 0.9, 0, 0]); expect(good.level).toBeGreaterThanOrEqual(4); expect(q().hp).toBe(536 - good.total);
    });
    test('ミスの次は必ず当たる。突きは防御を無視する', () => {
      const go = (list: number[]) => { run('a', { type: 'quest.attack', groupId: 'g1' }, NOW, `m${n++}`, script(list)); return w.attacks.at(-1)!; };
      expect(go([...dice(1, 3, 6), 0])).toMatchObject({ kind: 'miss', total: 0 }); expect(go([...dice(1, 3, 6), 0]).level).toBe(1);
      w.quests[0]!.guardUntil = 9; expect(go([...dice(2, 2, 2), 0.1, 0, 0])).toMatchObject({ kind: 'heavy', total: 12, guarded: true }); expect(go([...dice(2, 2, 2), 0.1, 0.9, 0])).toMatchObject({ kind: 'thrust', total: 15, guarded: false });
    });
  });
  test('自動攻撃では、攻撃のサブクエストは進まない', () => {
    w.subs['a:g1:2026-12-24'] = { ids: ['attack', 'useup'], got: {} }; run('a', meal()); run('a', { type: 'quest.attack', groupId: 'g1' });
    advance(w, Date.parse('2026-12-25T03:51:00+09:00'), high);
    expect(viewFor(w, 'a', Date.parse('2026-12-25T03:51:00+09:00')).groups[0]!.subs.filter(s => !s.team && s.got !== null)).toEqual([]);
  });
  test('同じ人のグループには、同じ日に別々のみんな用が出る', () => {
    for (let i = 0; i < 30; i++) { const d = addDays('2026-12-24', i); expect(teamSub(w, 'g1', d)).not.toBe(teamSub(w, 'g2', d)); }
  });
});

describe('サブクエスト', () => {
  const deal = (u: string, ids: any[], g = 'g1') => { w.subs[`${u}:${g}:2026-12-24`] = { ids, got: {} }; };
  const say = (extra = {}) => ({ type: 'message.send', groupId: 'g1', text: 'やるぞ', ...extra });
  const subs = (u = 'a') => viewFor(w, u, NOW).groups[0]!.subs;
  test('毎日ひとり用2個とみんな用1個。同じ種類は並ばず、見直しても変わらない', () => {
    advance(w, NOW + 1, low); const first = subs();
    expect(first.map(s => s.team)).toEqual([false, false, true]);
    expect(subs()).toEqual(first);
    for (let i = 0; i < 60; i++) { const s = soloSubs(w, 'a', 'g1', addDays('2026-12-24', i)).ids; expect(new Set(s).size).toBe(2); expect(['cheer', 'poke'].every(x => s.includes(x as any))).toBe(false); expect(['attack', 'useup'].every(x => s.includes(x as any))).toBe(false); }
  });
  test('達成するとコインが1回だけ付く。APは増えない', () => {
    deal('a', ['say', 'attack']); run('a', say()); run('a', say());
    expect(w.wallets.a!.coins).toBe(10); expect(ap('g1', 'a')).toBe(0);
    expect(subs()[0]).toMatchObject({ id: 'say', got: 10 });
  });
  test('応援はメンション付きの発言だけ。相手が記録したら、別の物に替わる', () => {
    deal('a', ['cheer', 'attack']); run('a', say()); expect(w.wallets.a).toBeUndefined();
    run('b', meal()); expect(subs().map(s => s.id)).not.toContain('cheer'); expect(subs().length).toBe(3);
  });
  test('応援は相手の通知に届く。別グループの人や自分にはメンションできない', () => {
    deal('a', ['cheer', 'attack']); run('a', say({ to: 'b' })); expect(w.wallets.a!.coins).toBe(10);
    expect(viewFor(w, 'b', NOW).notices).toMatchObject([{ kind: 'mention', from: { id: 'a' }, reply: false }]);
    for (const to of ['a', 'c']) expect(() => run('a', say({ to }))).toThrow();
  });
  test('返事には見せてよい文章だけが付く。隠した記録は中身を出さない', () => {
    run('b', { type: 'record.add', input: { kind: 'weight', kg: 71.3 } }); const re = w.records[0]!.id;
    deal('a', ['reply', 'attack']); run('a', say({ re, to: 'b' })); expect(w.wallets.a!.coins).toBe(10);
    expect(viewFor(w, 'a', NOW).groups[0]!.messages[0]!.about).toBe('bの体重 体重を測った');
    run('b', { type: 'record.share', recordId: re, shared: false });
    expect(viewFor(w, 'a', NOW).groups[0]!.messages[0]!.about).toBe('見られない記録');
    expect(() => run('a', say({ re }))).toThrow();
  });
  test('いいねは3件で達成。同じ記録に付け直しても増えない', () => {
    for (let i = 0; i < 3; i++) run('b', meal(`${i}`)); deal('a', ['like', 'attack']);
    const like = (i: number) => run('a', { type: 'like.toggle', recordId: w.records[i]!.id });
    like(0); like(0); like(0); expect(subs()[0]).toMatchObject({ now: 1, need: 3 }); like(1); like(2); expect(subs()[0]!.got).toBe(10);
  });
  test('みんな用は、そろった瞬間に全員へ券が1枚。1人のグループには出ない', () => {
    const id = teamSub(w, 'g1', '2026-12-24')!; expect(id).toBeTruthy();
    for (let i = 0; i < 4; i++) for (const u of ['a', 'b']) run(u, meal());
    for (let i = 0; i < 10; i++) run('a', { type: 'quest.attack', groupId: 'g1' });
    expect([w.wallets.a!.tickets, w.wallets.b!.tickets]).toEqual([1 + (w.teamDone['g2:2026-12-24'] ? 1 : 0), 1]);
    run('a', { type: 'group.create', name: 'ひとり' }); expect(viewFor(w, 'a', NOW).groups.at(-1)!.subs.some(s => s.team)).toBe(false);
  });
});

describe('ガチャとアイテム', () => {
  const item = (kind: any, grade: number | null = 0, until = '2026-12-30', id = `x${n++}`) => ({ id, kind, grade, until });
  const give = (...items: any[]) => { w.wallets.a = { coins: 0, tickets: 0, seals: {}, items }; };
  const use = (itemId: string, rng = low) => apply(w, 'a', { id: `u${n++}`, type: 'item.use', groupId: 'g1', itemId } as Command, NOW, rng) as any;
  const q = () => questOf(w, 'g1')!;
  test('券を先に使い、なければ100コイン。足りなければ断る。二重に届いても1回分', () => {
    give(); w.wallets.a!.coins = 150; w.wallets.a!.tickets = 1;
    run('a', { type: 'gacha.draw' }, NOW, 'same'); run('a', { type: 'gacha.draw' }, NOW, 'same'); expect([w.wallets.a!.coins, w.wallets.a!.tickets, w.wallets.a!.items.length]).toEqual([150, 0, 1]);
    run('a', { type: 'gacha.draw' }); expect(w.wallets.a!.coins).toBe(50); expect(() => run('a', { type: 'gacha.draw' })).toThrow();
    expect(w.wallets.a!.items[0]!.until).toBe('2026-12-30');
  });
  test('失敗しても減る。足止めは1日伸び、眠り薬は今夜だけ止め、研ぎ石は次の1回だけ会心', () => {
    const days = q().days; give(item('stop', 0, undefined, 'a1'), item('stop', 0, undefined, 'a2'), item('sleep', 0, undefined, 'a3'), item('sleep', 0, undefined, 'a4'), item('whet', 0, undefined, 'a5'));
    expect(use('a1', high).ok).toBe(false); expect(q().days).toBe(days); expect(() => use('a1')).toThrow();
    expect(use('a2').ok).toBe(true); expect(q().days).toBe(days + 1);
    use('a3'); expect(() => use('a4')).toThrow(); expect(w.wallets.a!.items.map(i => i.id)).toEqual(['a4', 'a5']);
    use('a5'); run('a', meal()); run('a', { type: 'quest.attack', groupId: 'g1' }); run('a', { type: 'quest.attack', groupId: 'g1' });
    expect(w.attacks.map(a => a.level)).toEqual([4, 1]);
    advance(w, NOW + DAY_MS, low); expect(w.reports[0]!.turn).toMatchObject({ action: null, drugged: true });
    advance(w, NOW + 2 * DAY_MS, low); expect(w.reports.filter(r => r.groupId === 'g1').at(-1)!.turn!.action).not.toBeNull();
  });
  test('鎧砕きは防御中だけ。敵交換はHPの割合と残り日数を引き継ぐ', () => {
    give(item('brk', null, undefined, 'b1'), item('swap', null, undefined, 'b2'));
    expect(() => use('b1')).toThrow(); w.quests[0]!.guardUntil = 2; use('b1'); expect(q().guardUntil).toBe(0);
    w.quests[0]!.hp = q().maxHp / 2; const old = q(); use('b2', high);
    expect(q().enemyId).not.toBe(old.enemyId); expect([q().hp / q().maxHp, q().days, q().id]).toEqual([0.5, old.days, old.id]);
  });
  test('期限が切れると消え、最後の日は通知が出る。他人の持ち物は見えず、使えない', () => {
    give(item('stop', 2, '2026-12-24', 'z')); expect(viewFor(w, 'a', NOW)).toMatchObject({ wallet: { items: [{ left: 1 }] }, notices: [{ kind: 'expire' }] });
    expect(viewFor(w, 'b', NOW).wallet.items).toEqual([]); expect(() => run('b', { type: 'item.use', groupId: 'g1', itemId: 'z' })).toThrow();
    advance(w, NOW + DAY_MS, high); expect(viewFor(w, 'a', NOW + DAY_MS).wallet.items).toEqual([]);
  });
  test('初級3枚で中級1枚。期限が近い物から使い、新しい期限になる', () => {
    give(item('stop', 0, '2026-12-28', 'm1'), item('sleep', 0, '2026-12-25', 'm2'), item('whet', 0, '2026-12-26', 'm3'), item('stop', 0, '2026-12-27', 'm4'));
    run('a', { type: 'item.merge', grade: 0, kind: 'whet' });
    expect(w.wallets.a!.items).toMatchObject([{ id: 'm1' }, { kind: 'whet', grade: 1, until: '2026-12-30' }]);
    expect(() => run('a', { type: 'item.merge', grade: 0, kind: 'whet' })).toThrow(); expect(() => run('a', { type: 'item.merge', grade: 2, kind: 'whet' })).toThrow();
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

describe('人数と攻撃力、追放投票', () => {
  const add = (...ids: string[]) => { for (const id of ids) { if (!w.users.some(u => u.id === id)) w.users.push({ id, name: id, color: '#fff' }); w.members.push({ groupId: 'g1', userId: id, ap: 0, joinedAt: 0 }); } };
  const inTeam = (id: string) => w.members.some(m => m.groupId === 'g1' && m.userId === id);
  const start = (who: string, to: string, at = NOW) => { run(who, { type: 'vote.start', groupId: 'g1', to }, at); return w.votes!.at(-1)!; };
  test('敵の体力は人数で変わらず、攻撃力が変わる（人が多いほど勝ちやすいことは sim.ts で見る）', () => {
    const hp = questOf(w, 'g1')!.maxHp; add('c', 'd'); w.quests = []; startQuest(w, 'g1', '2026-12-24', low);
    expect(questOf(w, 'g1')!).toMatchObject({ maxHp: hp, power: 1 });
    const power = [...CONFIG.team.power]; expect(power.length).toBe(CONFIG.groupMembers); expect(power).toEqual([...power].sort((a, b) => b - a));
    questOf(w, 'g1')!.power = 2.3; run('a', meal()); const r = run('a', { type: 'quest.attack', groupId: 'g1' }) as Extract<Result, { type: 'attack' }>;
    expect(questOf(w, 'g1')!.hp).toBe(hp - r.attack.total);
  });
  test('本人以外の過半数で追放。記録していてもいなくてもよい。残った人の攻撃力が上がる', () => {
    add('c', 'd'); run('b', meal()); const v = start('a', 'b');
    expect(() => run('b', { type: 'vote.agree', voteId: v.id })).toThrow(); expect(() => run('a', { type: 'vote.agree', voteId: v.id })).toThrow(); expect(() => start('c', 'b')).toThrow();
    expect(viewFor(w, 'b', NOW).groups[0]!.votes[0]).toMatchObject({ yes: 1, need: 2, onMe: true, todo: false });
    expect(viewFor(w, 'b', NOW).groups[0]!.votes[0]).not.toHaveProperty('ok');
    run('c', { type: 'group.invite', groupId: 'g1' }); expect(inTeam('b')).toBe(true);
    run('c', { type: 'vote.agree', voteId: v.id });
    expect([inTeam('b'), v.status, questOf(w, 'g1')!.power, w.invites]).toEqual([false, 'kicked', 1.4, []]);
    expect(viewFor(w, 'b', NOW).groups).toEqual([]); expect(viewFor(w, 'b', NOW).notices[0]).toMatchObject({ kind: 'kicked', groupName: '1' });
    expect(viewFor(w, 'a', NOW).groups[0]!.exits[0]).toMatchObject({ kicked: true, user: { id: 'b' } });
    advance(w, NOW + 5 * DAY_MS, low);
  });
  test('24時間で締め切り。よそのチームの人は投票できない', () => {
    add('c', 'd', 'e'); w.users.push({ id: 'x', name: 'x', color: '#fff' }); const v = start('a', 'b');
    expect(() => run('x', { type: 'vote.agree', voteId: v.id })).toThrow(); expect(() => run('x', { type: 'vote.start', groupId: 'g1', to: 'a' })).toThrow(); expect(() => start('a', 'a')).toThrow();
    advance(w, NOW + DAY_MS, low); expect([v.status, inTeam('b')]).toEqual(['failed', true]);
    expect(() => run('c', { type: 'vote.agree', voteId: v.id }, NOW + DAY_MS)).toThrow(); start('c', 'b', NOW + DAY_MS);
  });
  test('抜けると、待っていた投票と承認攻撃も人数に合わせ直す。二重に送っても1回', () => {
    add('c', 'd', 'e'); const v = start('a', 'b');   // 5人。4人のうち3人の賛成が要る
    run('c', { type: 'vote.agree', voteId: v.id }); expect(inTeam('b')).toBe(true);
    run('d', { type: 'group.leave', groupId: 'g1' }, NOW, 'bye'); run('d', { type: 'group.leave', groupId: 'g1' }, NOW, 'bye');
    expect([inTeam('b'), w.members.filter(m => m.groupId === 'g1').length, w.exits!.length]).toEqual([false, 3, 2]);
  });
  test('最後の1人が抜けたらチームごと消える。前の版の戦いは体力を合わせる', () => {
    const q = questOf(w, 'g1')!; delete q.power; Object.assign(q, { members: 2, maxHp: 1000, hp: 500 });
    run('b', { type: 'group.leave', groupId: 'g1' }); expect(questOf(w, 'g1')).toMatchObject({ members: 1, maxHp: 500, hp: 250 });
    run('a', { type: 'group.leave', groupId: 'g1' }); expect([w.groups.map(g => g.id), questOf(w, 'g1')]).toEqual([['g2'], null]);
    expect(viewFor(w, 'a', NOW).groups.length).toBe(1); advance(w, NOW + 3 * DAY_MS, low);
  });
});

describe('今日の目標', () => {
  const NIGHT = Date.parse('2026-12-24T21:00:00+09:00'), body = { type: 'body.set', sex: 'm', cm: 170, age: 30, kg: 70 };
  const plan = (kcal: number, sure = false, at = NOW, id?: string) => run('a', { type: 'plan.set', kcal, sure }, at, id) as any;
  const done = (d = true, at = NIGHT, id?: string) => run('a', { type: 'plan.done', done: d }, at, id) as any;
  test('体の情報がないと決められない。おかしな値は断る', () => {
    expect(() => plan(2700)).toThrow(); expect(() => run('a', { ...body, cm: 17 })).toThrow(); expect(() => run('a', { ...body, sex: 'x' })).toThrow();
    run('a', body); for (const k of [650, 99999, 2700.5]) expect(() => plan(k, true)).toThrow();
  });
  test('決めると50%を1回引く。選び直しても増えず、二重に届いても1回分', () => {
    run('a', body); expect(plan(2700, false, NOW, 'p')).toMatchObject({ gained: 10, drawn: true, expect: 50 }); plan(2700, false, NOW, 'p');
    expect(plan(3500)).toMatchObject({ gained: 0, drawn: false }); expect([ap('g1', 'a'), ap('g2', 'a'), w.plans['a']!.length]).toEqual([10, 10, 1]);
  });
  test('「できた」は20時から1回だけ。記録と合わせて30APに届くまで足し、超えていれば足さない', () => {
    run('a', body); expect(() => done()).toThrow(); plan(2700); expect(() => done(true, NOW)).toThrow();
    expect(done(true, NIGHT, 'd').gained).toBe(20); done(true, NIGHT, 'd'); expect(ap('g1', 'a')).toBe(30); expect(() => done()).toThrow(); expect(() => plan(2000, false, NIGHT)).toThrow();
    const D = DAY_MS; plan(2700, false, NOW + D); for (const h of [-6, 0, 4]) run('a', meal(), NOW + D + h * 3600_000 + 1);
    expect(done(true, NIGHT + D).gained).toBe(0);
  });
  test('「できた」で受け取った後の記録は、APは増えず、敵を止める力には入る', () => {
    run('a', body); plan(2700); done(); const before = missedOf(w, 'g1', '2026-12-24');
    expect(run('a', meal(), NIGHT)).toMatchObject({ gained: 0, drawn: false }); expect(run('a', { type: 'record.add', input: { kind: 'activity', level: 1 } }, NIGHT)).toMatchObject({ gained: 0 });
    expect(ap('g1', 'a')).toBe(30); expect(missedOf(w, 'g1', '2026-12-24')).toBeLessThan(before); expect(viewFor(w, 'a', NIGHT).cards.every(c => c.expect === null && c.nextAt === null)).toBe(true);
  });
  test('できなかった時は足さない。記録の分は残る', () => { run('a', body); plan(2700); expect(done(false).gained).toBe(0); expect(ap('g1', 'a')).toBe(10); });
  test('800以下はチェックが要る。ごほうびはどの量でも同じ', () => { run('a', body); expect(() => plan(800)).toThrow(); expect(plan(700, true).gained).toBe(10); expect(done().gained).toBe(20); });
  test('cut を入れた時は、800以下は決めても達成してもごほうびなし。上げればもらえる', () => {
    CONFIG.goal.cut = true;
    try {
      run('a', body); expect(plan(700, true)).toMatchObject({ gained: 0, drawn: false }); expect(viewFor(w, 'a', NOW).groups[0]!.members.find(m => m.id === 'a')!.active).toBe(false);
      expect(plan(2700).gained).toBe(10); plan(700, true); expect(() => done()).toThrow(); expect(ap('g1', 'a')).toBe(10);
    } finally { CONFIG.goal.cut = false; }
  });
  test('多い日が続くと数える。決めた量と食べた記録の多い方。増やしたい人には出さない', () => {
    run('a', body); const over = (at: number) => viewFor(w, 'a', at).plan!.over, D = DAY_MS;
    plan(3200); plan(2000, false, NOW + D); for (let i = 0; i < 2; i++) run('a', { type: 'record.add', input: { kind: 'meal', size: 6, text: '' } }, NOW + D);
    expect(over(NOW + D).days).toBe(2); plan(2700, false, NOW + 2 * D); expect(over(NOW + 2 * D)).toEqual({ days: 2, yearKg: 4 }); expect(over(NOW + 8 * D).days).toBe(0);
    run('a', { type: 'goal.set', kg: 80, text: '' }, NOW + 2 * D); expect(over(NOW + 2 * D).days).toBe(0);
  });
  test('体の数字、食べる量の数字、危ない量に決めたことは仲間に渡らない', () => {
    run('a', { ...body, cm: 171.5, kg: 68.4 }); plan(2650); let seen = viewFor(w, 'b', NOW); const text = JSON.stringify(seen);
    for (const x of ['171.5', '68.4', '2650']) expect(text).not.toContain(x);
    const a = () => viewFor(w, 'b', NOW).groups[0]!.members.find(m => m.id === 'a')!.plan; expect(a()).toEqual({ name: 'ふつう', done: null });
    plan(900, true); expect(a()).toBeNull(); expect([seen.body, seen.plan]).toEqual([null, null]);
  });
  test('危ない量が続いた日数が出る。前の版の保存データも開ける', () => {
    run('a', body); for (let d = 0; d < 3; d++) plan(900, true, NOW + d * DAY_MS); expect(viewFor(w, 'a', NOW + 3 * DAY_MS).plan!.streak).toBe(3);
    const old = structuredClone(w) as any; delete old.bodies; delete old.plans; delete old.highAt; expect(viewFor(upgrade(old), 'a', NOW).plan).toBeNull();
  });
  test('敵を止める力は、記録・目標・会話で溜まる。やりすぎても、休んだ人の分は埋まらない', () => {
    expect(missedOf(w, 'g1', '2026-12-24')).toBe(1); run('a', body); plan(2700); expect(missedOf(w, 'g1', '2026-12-24')).toBeCloseTo(1 - 2 / 32);
    for (let i = 0; i < 5; i++) run('a', { type: 'message.send', groupId: 'g1', text: 'x' }); expect(missedOf(w, 'g1', '2026-12-24')).toBeCloseTo(1 - 4 / 32);
    for (const h of [-6, -2, 2, 6]) { run('a', meal(), NOW + h * 3600_000); run('a', { type: 'record.add', input: { kind: 'exercise', level: 0, minutes: null } }, NOW + h * 3600_000); }
    expect(missedOf(w, 'g1', '2026-12-24')).toBe(0.5);
  });
});
