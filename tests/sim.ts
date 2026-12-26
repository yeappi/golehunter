// 調整用シミュレーション。本物のルール（world.ts）で、サブクエスト・ガチャ・アイテムまで使って勝率を見る
// 使い方: bun tests/sim.ts [体力の倍率] [noitem]
// 人の種類: 0休み 1少なめ（食事2・動き） 2ふつう（目標・食事3・間食1・動き・体重。6割の日で「できた」） 3多め（＋運動）
import { ENEMIES, GRADED, type ItemKind } from '../src/config';
import { Rejected, type Command } from '../src/app/commands';
import { questOf } from '../src/app/find';
import { advance, apply, emptyWorld, startQuest, type World } from '../src/app/world';
import { replyTo, sleeperOf, soloSubs } from '../src/app/subs';
import { DAY_MS, dayKey } from '../src/domain/day';
import { daysLeft, isGuarded } from '../src/domain/quest';

let seed = 12345;
const rng = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
const DAYS = 900, scale = Number(process.argv[2] ?? 1), items = process.argv[3] !== 'noitem';
for (const e of ENEMIES) e.hp = Math.round(e.hp * scale);
const T0 = Date.parse('2026-01-01T08:00:00+09:00');

function play(team: number[]) {
  const w: World = emptyWorld(T0), ids = team.map((_, i) => `u${i}`); let n = 0, draws = 0, used = 0, got = 0, people = 0;
  w.users = ids.map(id => ({ id, name: id, color: '#fff' })); w.groups = [{ id: 'g', name: 'g', createdDay: '2026-01-01' }];
  w.members = ids.map(userId => ({ groupId: 'g', userId, ap: 0, joinedAt: 0 })); startQuest(w, 'g', '2026-01-01', rng);
  for (const u of ids) w.bodies[u] = { sex: 'm', cm: 170, age: 30, kg: 70, at: 0 };
  const result = new Map<string, string>();
  for (let d = 0; d < DAYS; d++) {
    const now = T0 + d * DAY_MS, day = dayKey(now); let tick = 0, hour = 0;
    w.records = w.records.slice(-60); w.likes = w.likes.slice(-60); w.messages = w.messages.slice(-60); w.notices = []; w.done = [];   // 速さのため、古い明細は捨てる
    advance(w, now, rng);
    const act = (who: string, c: object) => { try { return apply(w, who, { ...c, id: `c${n++}` } as Command, now + hour * 3600_000 + ++tick, rng); } catch (e) { if (!(e instanceof Rejected)) throw e; return null; } };
    const q = () => questOf(w, 'g')!, fight = () => q().status === 'active';
    if (!fight()) act('u0', { type: 'quest.next', groupId: 'g' });
    const cheerFirst = (u: string) => { const s = sleeperOf(w, u, 'g', day); if (items && s && team[ids.indexOf(u)]) { if (soloSubs(w, u, 'g', day).ids.includes('cheer')) act(u, { type: 'message.send', groupId: 'g', text: 'x', to: s }); else if (soloSubs(w, u, 'g', day).ids.includes('poke')) act(u, { type: 'member.poke', groupId: 'g', to: s, line: 0 }); } };
    ids.forEach(cheerFirst);
    const meal = { kind: 'meal', size: 3, text: 'x' }, add = (u: string, input: object) => { const r = act(u, { type: 'record.add', input }); if (r?.type === 'ap') got += r.gained; };
    ids.forEach((u, i) => { if (team[i]) people++; });
    const each = (h: number, f: (u: string, kind: number) => void) => { hour = h; ids.forEach((u, i) => { if (team[i]) f(u, team[i]!); }); };
    each(0, (u, k) => { if (k > 1) { const r = act(u, { type: 'plan.set', kcal: 2300, sure: false }); if (r?.type === 'ap') got += r.gained; add(u, { kind: 'weight', kg: 70 }); } add(u, meal); });
    each(4.5, (u, k) => { if (k > 1) add(u, meal); if (k > 2) add(u, { kind: 'exercise', level: 1, minutes: null }); });
    each(7, (u, k) => { if (k > 1) add(u, meal); });
    each(11.5, (u, k) => { add(u, meal); add(u, { kind: 'activity', level: 1 }); if (k > 1) { const r = act(u, { type: 'plan.done', done: rng() < 0.6 }); if (r?.type === 'ap') got += r.gained; } });
    hour = 13;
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
  return { ap: got / people, win: 100 * all.filter(x => x === 'won').length / all.length, n: all.length, draws: draws / DAYS / team.length, used: used / DAYS / team.length };
}
const TEAMS = process.env.TEAMS ? JSON.parse(process.env.TEAMS) as number[][] : [[2], [2, 2], [2, 2, 2], [2, 2, 2, 2], [2, 2, 2, 2, 2, 2], [2, 2, 2, 2, 2, 2, 2, 2], [2, 0], [2, 2, 0], [2, 2, 2, 0], [2, 2, 2, 2, 2, 0], [2, 2, 2, 2, 2, 2, 2, 0], [1, 1, 1, 1], [3, 3, 3, 3], [3, 3, 3, 0]];
for (const team of TEAMS) {
  const r = play(team); console.log(`${JSON.stringify(team).padEnd(18)} 勝率 ${r.win.toFixed(0)}%（${r.n}戦） AP ${r.ap.toFixed(1)}/人日 ガチャ ${r.draws.toFixed(2)}回/人日`);
}
