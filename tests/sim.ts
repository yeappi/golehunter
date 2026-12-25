// 調整用シミュレーション。本物のルール（world.ts）で、サブクエスト・ガチャ・アイテムまで使って勝率を見る
// 使い方: bun tests/sim.ts [体力の倍率] [noitem]
import { ENEMIES, GRADED, type ItemKind } from '../src/config';
import { Rejected, type Command } from '../src/app/commands';
import { questOf } from '../src/app/find';
import { advance, apply, emptyWorld, startQuest, type World } from '../src/app/world';
import { replyTo, sleeperOf, soloSubs } from '../src/app/subs';
import { DAY_MS, dayKey } from '../src/domain/day';
import { daysLeft, isGuarded } from '../src/domain/quest';

let seed = 12345;
const rng = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
const DAYS = 1500, scale = Number(process.argv[2] ?? 1), items = process.argv[3] !== 'noitem';
for (const e of ENEMIES) e.hp = Math.round(e.hp * scale);
const T0 = Date.parse('2026-01-01T12:00:00+09:00');

function play(team: number[]) {
  const w: World = emptyWorld(T0), ids = team.map((_, i) => `u${i}`); let n = 0, draws = 0, used = 0;
  w.users = ids.map(id => ({ id, name: id, color: '#fff' })); w.groups = [{ id: 'g', name: 'g', createdDay: '2026-01-01' }];
  w.members = ids.map(userId => ({ groupId: 'g', userId, ap: 0, joinedAt: 0 })); startQuest(w, 'g', '2026-01-01', rng);
  const result = new Map<string, string>();
  for (let d = 0; d < DAYS; d++) {
    const now = T0 + d * DAY_MS, day = dayKey(now); let tick = 0;
    w.records = w.records.slice(-60); w.likes = w.likes.slice(-60); w.messages = w.messages.slice(-60); w.notices = []; w.done = [];   // 速さのため、古い明細は捨てる
    advance(w, now, rng);
    const act = (who: string, c: object) => { try { return apply(w, who, { ...c, id: `c${n++}` } as Command, now + ++tick, rng); } catch (e) { if (!(e instanceof Rejected)) throw e; return null; } };
    const q = () => questOf(w, 'g')!, fight = () => q().status === 'active';
    if (!fight()) act('u0', { type: 'quest.next', groupId: 'g' });
    const cheerFirst = (u: string) => { const s = sleeperOf(w, u, 'g', day); if (items && s && team[ids.indexOf(u)]) { if (soloSubs(w, u, 'g', day).ids.includes('cheer')) act(u, { type: 'message.send', groupId: 'g', text: 'x', to: s }); else if (soloSubs(w, u, 'g', day).ids.includes('poke')) act(u, { type: 'member.poke', groupId: 'g', to: s, line: 0 }); } };
    ids.forEach(cheerFirst);
    ids.forEach((u, i) => { const all = ['activity', 'exercise', 'weight', 'meal', 'meal', 'meal'].map(k => [rng(), k] as const).sort((a, b) => a[0] - b[0]).slice(0, team[i]);
      for (const [, k] of all) act(u, { type: 'record.add', input: k === 'meal' ? { kind: 'meal', size: 3, text: 'x' } : k === 'weight' ? { kind: 'weight', kg: 60 } : k === 'exercise' ? { kind: 'exercise', level: 1, minutes: null } : { kind: 'activity', level: 1 } }); });
    const up = ids.filter((_, i) => team[i]);
    for (const u of up) {                       // 出たサブクエストは全部やる
      const r = replyTo(w, u, 'g', day), r3 = w.records.filter(x => x.userId !== u && !w.likes.some(l => l.recordId === x.id && l.userId === u)).slice(-3);
      const like = soloSubs(w, u, 'g', day).ids.includes('like') ? 3 : 1;
      for (const x of r3.slice(0, like)) act(u, { type: 'like.toggle', recordId: x.id });
      if (items) { act(u, { type: 'message.send', groupId: 'g', text: 'x' }); if (r) act(u, { type: 'message.send', groupId: 'g', text: 'x', to: r.userId, re: r.id }); }
    }
    const use = (u: string, kinds: ItemKind[]) => { for (const it of [...w.wallets[u]?.items ?? []]) if (kinds.includes(it.kind) && act(u, { type: 'item.use', groupId: 'g', itemId: it.id })) used++; };
    const shop = (u: string) => { if (!items) return; while (act(u, { type: 'gacha.draw' })) draws++; for (const g of [0, 1]) while (act(u, { type: 'item.merge', grade: g, kind: GRADED[Math.floor(rng() * 3)] })); };
    for (const u of [...up, ...up]) {                // 2周目は、後の人からもらった力の分
      shop(u); if (isGuarded(q(), day)) use(u, ['brk']);
      while (fight() && w.members.find(m => m.userId === u)!.ap > 0) { use(u, ['whet']); act(u, { type: 'quest.attack', groupId: 'g' }); for (let b; (b = w.bets.find(b => b.userId === u)); ) act(u, { type: 'quest.bet', groupId: 'g', go: b.next.hint > 0 }); for (const x of w.strongs) if (x.status === 'wait') for (const y of up) act(y, { type: 'strong.approve', strongId: x.id }); }
      shop(u);
    }
    for (const x of w.strongs) if (x.status === 'wait') for (const u of up) act(u, { type: 'strong.approve', strongId: x.id });
    for (const u of up) if (fight() && daysLeft(q(), day) <= 1) use(u, ['stop']);   // 最後の日だけ使う（続けて成功した分も伸びる）
    for (const u of up) if (fight()) use(u, ['sleep']);
    for (const r of w.reports) if (r.kind !== 'day') result.set(r.questId, r.kind);
  }
  const all = [...result.values()];
  return { win: 100 * all.filter(x => x === 'won').length / all.length, n: all.length, draws: draws / DAYS / team.length, used: used / DAYS / team.length };
}
for (const team of [[4], [4, 4], [4, 4, 4], [4, 4, 4, 4], [4, 4, 4, 4, 4], [4, 4, 4, 4, 4, 4], [4, 4, 4, 4, 4, 4, 4, 4], [4, 0], [4, 4, 0], [5, 5, 5, 5], [6, 6, 6, 6], [3, 3, 3, 3], [4, 4, 4, 0], [4, 4, 4, 4, 4, 0], [4, 4, 4, 4, 4, 4, 4, 0], [5, 5, 5, 0], [6, 6, 6, 0]]) {
  const r = play(team); console.log(`${JSON.stringify(team).padEnd(12)} 勝率 ${r.win.toFixed(0)}%（${r.n}戦） ガチャ ${r.draws.toFixed(2)}回/人日`);
}
