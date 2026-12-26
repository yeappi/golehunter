import { describe, expect, test } from 'bun:test';
import { same, serve, type Answer, type Request } from '../src/app/online';
import type { World } from '../src/app/world';
import { seeded } from '../src/domain/rng';

const NOW = Date.parse('2026-12-24T12:00:00+09:00'), rng = seeded('online');
let w: World | null = null, n = 0;
const ask = (user: string, req: Request, now = NOW) => { const out = serve(w, user, req, now, rng); if (out.changed) w = out.world; return out; };
const cmd = (user: string, c: object, id = `c${n++}`) => ask(user, { type: 'command', cmd: { ...c, id } as never }).answer as Extract<Answer, { ok: boolean }>;

describe('本物のサーバー', () => {
  test('初めての人は名前を決める。招待がなければ自分のチーム、あれば同じチーム', () => {
    expect(ask('a', { type: 'view' }).answer).toEqual({ needSignup: true });
    ask('a', { type: 'signup', name: 'あ' });
    const g = w!.groups[0]!.id, hp = w!.quests[0]!.maxHp;
    const invite = cmd('a', { type: 'group.invite', groupId: g });
    const code = invite.ok && invite.result.type === 'invite' ? invite.result.code : '';
    expect(code.length).toBe(12);
    ask('b', { type: 'signup', name: 'い', code });
    expect(w!.members.filter(m => m.groupId === g).map(m => m.userId)).toEqual(['a', 'b']);
    expect([w!.quests[0]!.maxHp, w!.quests[0]!.power]).toEqual([hp, 2.3]);
    expect(w!.groups.length).toBe(1);
  });
  test('使えない招待では登録しない。招待できるのは仲間だけ', () => {
    expect(ask('c', { type: 'signup', name: 'う', code: 'nothing' }).answer).toMatchObject({ ok: false });
    expect(w!.users.some(u => u.id === 'c')).toBe(false);
    ask('c', { type: 'signup', name: 'う' });
    expect(cmd('c', { type: 'group.invite', groupId: w!.groups[0]!.id }).ok).toBe(false);
  });
  test('別のチームの人の名前も記録も届かない', () => {
    cmd('c', { type: 'record.add', input: { kind: 'weight', kg: 77.7 } });
    const seen = JSON.stringify(ask('a', { type: 'view' }).answer);
    expect(seen).not.toContain('うの隊'); expect(seen).not.toContain('77.7'); expect(seen).not.toContain('"c"');
  });
  test('知らない操作や壊れた形は、状態を変えずに断る。同じ id は人ごと', () => {
    const before = JSON.stringify(w);
    expect(cmd('a', { type: 'hack' }).ok).toBe(false);
    expect(cmd('a', { type: 'message.send', groupId: w!.groups[0]!.id, text: 5 }).ok).toBe(false);
    expect(cmd('a', { type: 'record.add', input: { kind: 'activity', level: 'length' } }).ok).toBe(false);
    expect(cmd('a', { type: 'record.add', input: { kind: 'x' } }).ok).toBe(false);
    expect(cmd('a', { type: 'member.poke', groupId: w!.groups[0]!.id, to: 'b', line: 'length' }).ok).toBe(false);
    expect(JSON.stringify(w)).toBe(before);
    cmd('a', { type: 'record.add', input: { kind: 'activity', level: 1 } }, 'same');
    cmd('b', { type: 'record.add', input: { kind: 'activity', level: 1 } }, 'same');
    expect(w!.records.filter(r => r.input.kind === 'activity').map(r => r.userId)).toEqual(['a', 'b']);
  });
  test('何も変わらない読み取りは、保存し直さない', () => {
    ask('a', { type: 'view' });
    expect(ask('a', { type: 'view' }, NOW + 1000).changed).toBe(false);
  });
  test('引き継ぎコードで、別の端末から同じ人になれる。コードは本人にだけ渡す', () => {
    const mine = ask('a', { type: 'code' }).answer as { code: string };
    expect(mine.code).toMatch(/^([A-Z2-9]{4}-){3}[A-Z2-9]{4}$/); expect(ask('a', { type: 'code' }).answer).toEqual(mine);
    expect(ask('new', { type: 'code' }).answer).toEqual({ needSignup: true });
    expect(ask('new', { type: 'transfer', code: 'AAAA-AAAA-AAAA-AAAA' }).answer).toMatchObject({ ok: false }); expect(ask('new', { type: 'transfer', code: '' }).answer).toMatchObject({ ok: false });
    expect(ask('b', { type: 'transfer', code: mine.code }).answer).toMatchObject({ ok: false });   // 登録ずみの人は上書きしない
    const moved = ask('new', { type: 'transfer', code: ` ${mine.code.toLowerCase()} ` }).answer as Extract<Answer, { ok: true }>;
    expect(moved.view.me.id).toBe('a'); expect((ask('new', { type: 'view' }).answer as Extract<Answer, { ok: true }>).view.me.name).toBe('あ');
    cmd('new', { type: 'profile.rename', name: 'あ2' }); expect(w!.users.find(u => u.id === 'a')!.name).toBe('あ2');
    for (const u of ['a', 'b', 'c']) expect(JSON.stringify(ask(u, { type: 'view' }).answer)).not.toContain(mine.code.replaceAll('-', ''));
  });
  test('データベースが項目を並べ替えても、読むだけなら保存し直さない', () => {
    type Any = any; const jsonb = (v: Any): Any => Array.isArray(v) ? v.map(jsonb) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort((a, b) => a.length - b.length || (a < b ? -1 : 1)).map(k => [k, jsonb(v[k])])) : v;
    ask('a', { type: 'view' }); w = jsonb(JSON.parse(JSON.stringify(w)));
    for (let i = 1; i < 20; i++) expect(ask('a', { type: 'view' }, NOW + i * 15_000).changed).toBe(false);
    expect(same({ a: 1, b: [{ c: 2, d: undefined }] }, { b: [{ c: 2 }], a: 1 })).toBe(true); expect(same([1, 2], [2, 1])).toBe(false); expect(same({ a: null }, {})).toBe(false); expect(same({ a: [] }, { a: {} })).toBe(false);
  });
  test('変わった時だけ、そのチームに知らせる。合言葉は仲間にしか渡さない', () => {
    const g = w!.groups[0]!, view = (u: string) => (ask(u, { type: 'view' }).answer as Extract<Answer, { ok: true }>).view;
    expect(g.live!.length).toBe(20); expect(view('b').live).toEqual([g.live!]); expect(view('c').live).not.toContain(g.live!);
    expect(ask('a', { type: 'command', cmd: { id: 'say', type: 'message.send', groupId: g.id, text: 'やあ' } }).tell).toEqual([g.live!]);
    expect(ask('a', { type: 'command', cmd: { id: 'say', type: 'message.send', groupId: g.id, text: 'やあ' } }).tell).toEqual([]);   // 二重送信
    expect(ask('b', { type: 'command', cmd: { id: 'read', type: 'tab.read', groupId: g.id, tab: 'chat' } }).tell).toEqual([]);
    expect(ask('b', { type: 'command', cmd: { id: 'bye', type: 'group.leave', groupId: g.id } }).tell).toEqual([g.live!]);
  });
  test('APの増減は、最初に登録した人だけ。0〜99に収まる', () => {
    const g = w!.groups[0]!.id, c = w!.groups.find(x => x.name === 'うの隊')!.id, ap = () => w!.members.find(m => m.groupId === g && m.userId === 'a')!.ap;
    const was = ap(); expect(cmd('a', { type: 'test.ap', groupId: g, by: 5 }).ok).toBe(true); expect(ap()).toBe(was + 5);
    cmd('a', { type: 'test.ap', groupId: g, by: 1000 }); expect(ap()).toBe(99); cmd('a', { type: 'test.ap', groupId: g, by: -1000 }); expect(ap()).toBe(0);
    expect(cmd('c', { type: 'test.ap', groupId: c, by: 5 }).ok).toBe(false); expect(cmd('a', { type: 'test.ap', groupId: g, by: 'x' }).ok).toBe(false); expect(cmd('a', { type: 'test.ap', groupId: g, by: 0.5 }).ok).toBe(false);
  });
});
