import { beforeEach, describe, expect, test } from 'bun:test';
import { CONFIG } from '../src/config';
import { serve } from '../src/app/online';
import { addSub, nextLook, pushDue, pushTurn, validSub, type PushSub } from '../src/app/push';
import { advance, type World } from '../src/app/world';
import { seeded } from '../src/domain/rng';

const at = (s: string) => Date.parse(`2026-12-24T${s}:00+09:00`), NOW = at('12:00');
const sub = (n: string): PushSub => ({ endpoint: `https://web.push.apple.com/${n}`, keys: { p256dh: 'A'.repeat(87), auth: 'b'.repeat(22) } });
let w: World, rng = seeded('p'), n = 0, g = '';
const ask = (u: string, req: object, now = NOW) => { const o = serve(w ?? null, u, req as never, now, rng); if (o.changed) w = o.world; return o; };
const cmd = (u: string, c: object, now = NOW) => ask(u, { type: 'command', cmd: { ...c, id: `p${n++}` } }, now);
const turn = (now: number) => { advance(w, Math.max(now, w.advancedAt), rng); return pushTurn(w, now); };

beforeEach(() => {
  w = undefined as never; rng = seeded('p'); ask('a', { type: 'signup', name: 'りく' }); g = w.groups[0]!.id;
  const inv = cmd('a', { type: 'group.invite', groupId: g }).answer as { result: { code: string } };
  ask('b', { type: 'signup', name: 'はな', code: inv.result.code });
  ask('b', { type: 'push.on', sub: sub('b1') });
});
describe('通知', () => {
  test('煽りはすぐ届く。同じ人からは3時間に1回。二度は送らない', () => {
    cmd('a', { type: 'member.poke', groupId: g, to: 'b', line: 0 }, NOW + 1000);
    expect(pushDue(w, NOW + 2000)).toBe(true); expect(w.push!.seen['b']).toBe(NOW);
    const out = turn(NOW + 2000); expect(out.map(o => [o.title, o.sub.endpoint, o.open])).toEqual([['りくに煽られた', sub('b1').endpoint, 'quest:']]);
    expect(turn(NOW + 3000)).toEqual([]); expect(pushDue(w, NOW + 3000)).toBe(false);
  });
  test('アプリで見た物、切った種類、自分の分は送らない', () => {
    cmd('a', { type: 'message.send', groupId: g, text: 'がんばれ', to: 'b' }, NOW + 1000); cmd('b', { type: 'tab.read', groupId: g, tab: 'chat' }, NOW + 1500); expect(turn(NOW + 2000)).toEqual([]);
    ask('b', { type: 'push.kind', kind: 'poke', on: false }); cmd('a', { type: 'member.poke', groupId: g, to: 'b', line: 0 }, NOW + 3000); expect(turn(NOW + 4000)).toEqual([]);
    cmd('b', { type: 'member.poke', groupId: g, to: 'a', line: 0 }, NOW + 5000); expect(turn(NOW + 6000)).toEqual([]);   // a は通知を入れていない
  });
  test('夜中は鳴らさず、朝にまとめて届く', () => {
    const night = at('12:00') + 13.5 * 3600_000;   // 1時30分
    cmd('a', { type: 'member.poke', groupId: g, to: 'b', line: 0 }, night); expect(pushDue(w, night)).toBe(false); expect(turn(night + 1000)).toEqual([]);
    expect(nextLook(night)).toBe(Date.parse('2026-12-25T07:00:00+09:00')); expect(turn(nextLook(night)).some(o => o.title === 'りくに煽られた')).toBe(true);
  });
  test('会話といいねは、3時間ごとの回に1件でまとまる', () => {
    turn(NOW); cmd('a', { type: 'message.send', groupId: g, text: 'やあ' }, NOW + 1000); cmd('a', { type: 'message.send', groupId: g, text: 'おい' }, NOW + 2000);
    expect(turn(NOW + 3000)).toEqual([]); expect(nextLook(NOW)).toBe(at('13:00'));
    const out = turn(at('13:00')); expect(out.map(o => o.title)).toEqual(['会話2件']); expect(turn(at('13:05'))).toEqual([]);
  });
  test('22時は、まだ記録していない人にだけ', () => {
    ask('a', { type: 'push.on', sub: sub('a1') }); cmd('a', { type: 'record.add', input: { kind: 'activity', level: 1 } }, NOW + 1000);
    const out = turn(at('22:00')).filter(o => o.tag === 'remind'); expect(out.map(o => o.sub.endpoint)).toEqual([sub('b1').endpoint]);
  });
  test('送り先は通知サービスだけ。端末は人ごとに分かれ、ほかの人の画面には出ない', () => {
    expect(validSub(sub('x'))).toBe(true);
    for (const endpoint of ['https://evil.example/x', 'http://web.push.apple.com/x', 'https://web.push.apple.com.evil.io/x', 'https://127.0.0.1/', 'https://web.push.apple.com:8080/x']) expect(validSub({ ...sub('x'), endpoint })).toBe(false);
    expect(ask('a', { type: 'push.on', sub: { ...sub('x'), endpoint: 'https://evil.example/' } }).answer).toMatchObject({ ok: false });
    for (let i = 0; i < 9; i++) addSub(w, 'b', sub(`d${i}`), NOW); expect(w.push!.subs.length).toBe(CONFIG.push.devices);
    addSub(w, 'a', sub('d8'), NOW); expect(w.push!.subs.filter(x => x.sub.endpoint === sub('d8').endpoint).map(x => x.userId)).toEqual(['a']);
    expect(JSON.stringify(ask('a', { type: 'view' }).answer)).not.toContain('push.apple.com');
    ask('b', { type: 'push.off', endpoint: sub('d8').endpoint }); expect(w.push!.subs.some(x => x.userId === 'a')).toBe(true);
  });
});
