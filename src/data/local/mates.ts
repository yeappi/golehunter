// 仮の仲間。本物の人ではない。本物のグループにつながったら、このファイルごと消す
import type { Command } from '../../app/commands.js';
import { POKES } from '../../config.js';
import { isAwake } from '../../domain/points.js';
import { Rejected } from '../../app/commands.js';
import { apply, groupsOf, questOf, type World } from '../../app/world.js';
import { addDays, dayKey, dayStart } from '../../domain/day.js';
import { seeded, type Rng } from '../../domain/rng.js';

interface Mate { id: string; name: string; color: string; effort: number; meals: string[]; lines: string[] }
export const MATES: Mate[] = [
  { id: 'ken', name: 'けん', color: '#d9a05b', effort: 0.75, meals: ['昼ラーメン、替え玉はがまん', '朝おにぎり、夜は鍋', '昼に唐揚げ定食'],
    lines: ['昼にラーメン行ったのは内緒で', '今日ぜんぜん動いてないわ', '敵しぶとくない？', '帰ったら記録する'] },
  { id: 'mio', name: 'みお', color: '#7fb3a3', effort: 0.95, meals: ['お弁当（唐揚げ多め）', '朝ヨーグルト、昼パスタ、夜は焼き魚', '昼サンドイッチ、夜カレー'],
    lines: ['ここに出てるから全員知ってる', '今日の分おわり。あとよろしく', 'あと一押しほしい', '寝る前に押すだけでいいよ'] },
  { id: 'riku', name: 'りく', color: '#a98cc4', effort: 0.6, meals: ['だいたいカップ麺', '夜だけ牛丼', '昼コンビニ、夜もコンビニ'],
    lines: ['寝てただけでも押していいんだよね？', '起きた', '一発でかいの出たんだけど', '今日は休む、ごめん'] },
  { id: 'sato', name: 'さとう', color: '#8fa3c8', effort: 0.85, meals: ['社食の日替わり', '昼そば、夜は外食'],
    lines: ['階段つかいました', '週末は歩きます'] },
];

type Body = Command extends infer C ? C extends { id: string } ? Omit<C, 'id'> : never : never;
interface Plan { at: number; id: string; make: (w: World) => Body[] }

const strikeAll = (m: Mate): Plan['make'] => w => groupsOf(w, m.id).flatMap(groupId => questOf(w, groupId)?.status === 'active'
  ? Array.from({ length: w.members.find(x => x.groupId === groupId && x.userId === m.id)!.ap }, () => ({ type: 'quest.attack' as const, groupId })) : []);

/** 煽られたり応援されたりした仲間は、数分後にだいたい起きて記録する */
function wakesOf(w: World): (Plan & { mate: string })[] {
  const calls = [...w.pokes, ...w.messages.flatMap(m => m.to && m.re === undefined ? [{ id: m.id, to: m.to, at: m.at, day: dayKey(m.at) }] : [])];
  return calls.flatMap(p => {
    const m = MATES.find(x => x.id === p.to), r = seeded(p.id + p.day);
    if (!m || r() > 0.7) return [];
    const at = p.at + 60_000 + r() * 180_000, text = m.meals[Math.floor(r() * m.meals.length)]!;
    return [{ mate: m.id, at, id: `wake:${p.id}`, make: (x: World) => isAwake(x.grants, m.id, dayKey(at)) ? [] : [{ type: 'record.add' as const, input: { kind: 'meal' as const, text } }] },
      { mate: m.id, at: at + 60_000, id: `wake2:${p.id}`, make: strikeAll(m) }];
  });
}

/** 承認攻撃への承認。人が引いた時は数分で、仮の仲間同士なら何時間かかけて応える。まだ記録していなければ押せない */
function approvalsOf(w: World): (Plan & { mate: string })[] {
  return w.strongs.filter(s => s.status === 'wait').flatMap(s => MATES.filter(m => m.id !== s.userId && groupsOf(w, m.id).includes(s.groupId)).map(m => {
    const r = seeded(`ok:${s.id}:${m.id}`), slow = MATES.some(x => x.id === s.userId);
    return { mate: m.id, at: s.at + (slow ? 3600_000 * (1 + r() * 5) : 40_000 + r() * 200_000), id: `ok:${s.id}:${m.id}`, make: () => [{ type: 'strong.approve' as const, strongId: s.id }] };
  }));
}

/** 追放投票への賛成。数分で、だいたい3人に2人が賛成する */
function votesOf(w: World): (Plan & { mate: string })[] {
  return (w.votes ?? []).filter(v => v.status === 'open').flatMap(v => MATES.filter(m => m.id !== v.to && m.id !== v.from && groupsOf(w, m.id).includes(v.groupId)).flatMap(m => {
    const r = seeded(`vote:${v.id}:${m.id}`);
    return r() > 0.67 ? [] : [{ mate: m.id, at: v.at + 40_000 + r() * 200_000, id: `vote:${v.id}:${m.id}`, make: () => [{ type: 'vote.agree' as const, voteId: v.id }] }];
  }));
}

/** その日の行動予定。同じ人・同じ日なら必ず同じになる */
function planOf(m: Mate, day: string): Plan[] {
  const r = seeded(m.id + day), start = dayStart(day);
  const at = (hour: number, spread: number) => start + (hour - 4 + r() * spread) * 3600_000;
  const pick = <T>(list: T[]) => list[Math.floor(r() * list.length)]!;
  const plans: Plan[] = [];
  const add = (time: number, make: Plan['make']) => plans.push({ at: time, id: `mate:${m.id}:${day}:${plans.length}`, make });
  const line = pick(m.lines), meal = pick(m.meals), dinner = pick(m.meals), level = Math.floor(r() * 4), lunch = at(11.5, 2), night = at(19, 4);
  add(at(12, 9), w => groupsOf(w, m.id).slice(0, 1).map(groupId => ({ type: 'message.send', groupId, text: line })));
  if (r() > m.effort) return plans;     // 休む日もある
  // 目標は朝に決めて、夜に「できた」を押す
  const kg = 58 + m.id.length * 3, kcal = day.charCodeAt(9) % 3 ? 2200 : 2800;
  add(start + 4 * 3600_000, () => [{ type: 'body.set', sex: 'm', cm: 170, age: 30, kg }, { type: 'plan.set', kcal, sure: false }]);
  add(start + 19.5 * 3600_000, () => [{ type: 'plan.done', done: day.charCodeAt(9) % 4 !== 1 }]);
  add(lunch, () => [{ type: 'record.add', input: { kind: 'meal', text: meal } }]);
  add(night, () => [{ type: 'record.add', input: { kind: 'activity', level } }]);
  add(night + 30_000, () => [{ type: 'record.add', input: { kind: 'meal', text: dinner } }]);
  if (r() < 0.6) add(night + 60_000, () => [{ type: 'record.add', input: { kind: 'exercise', level: 0, minutes: 20 } }]);
  add(night + 120_000, w => {
    const other = w.records.filter(x => x.shared && x.userId !== m.id && x.day === day).at(-1);
    return other ? [{ type: 'like.toggle', recordId: other.id }] : [];   // 同じグループでなければ断られる
  });
  const strike = strikeAll(m);
  // 倍プッシュは、色が付いていれば勝負する。3回分まで
  const bet: Plan['make'] = w => w.bets.filter(b => b.userId === m.id).map(b => ({ type: 'quest.bet', groupId: b.groupId, go: b.next.hint > 0 }));
  add(lunch + 600_000, strike); add(lunch + 610_000, bet); add(lunch + 620_000, bet); add(lunch + 630_000, bet);
  add(night + 600_000, strike); add(night + 610_000, bet); add(night + 620_000, bet); add(night + 630_000, bet);
  add(night + 800_000, w => w.strongs.filter(s => s.status === 'wait' && s.userId === 'me').map(s => ({ type: 'strong.approve', strongId: s.id })));   // 記録した後に気づく
  if (r() < 0.6) add(night + 900_000, w => {   // 誰かの発言にリアクション
    const said = w.messages.filter(x => x.userId !== m.id && dayKey(x.at) === day && groupsOf(w, m.id).includes(x.groupId)).at(-1);
    return said && !said.reactions['えらい']?.includes(m.id) ? [{ type: 'message.react', messageId: said.id, reaction: 'えらい' }] : [];
  });
  const nag = (time: number) => { const who = r(), line = Math.floor(r() * POKES.length);
    add(time, w => { const list = w.members.filter(x => groupsOf(w, m.id).includes(x.groupId) && x.userId !== m.id && !isAwake(w.grants, x.userId, day)), to = list[Math.floor(who * list.length)];
      return to ? [{ type: 'member.poke', groupId: to.groupId, to: to.userId, line }] : []; }); };
  // ガチャを引いて、持っている物を使う。使えない時は断られるだけ
  add(night + 660_000, () => Array.from({ length: 3 }, () => ({ type: 'gacha.draw' as const })));
  add(night + 690_000, w => { const groups = groupsOf(w, m.id); return (w.wallets[m.id]?.items ?? []).map((x, i) => ({ type: 'item.use' as const, groupId: groups[i % groups.length]!, itemId: x.id })); });
  nag(at(17, 4)); if (r() < 0.4) nag(at(13.5, 2));   // まだの人を煽る
  return plans;
}

export function runMates(w: World, from: number, to: number, rng: Rng) {
  const plans: (Plan & { mate: string })[] = [...wakesOf(w), ...approvalsOf(w), ...votesOf(w)].filter(p => p.at > from && p.at <= to);
  for (let day = dayKey(from); day <= dayKey(to); day = addDays(day, 1))
    for (const m of MATES) if (w.users.some(u => u.id === m.id)) plans.push(...planOf(m, day).filter(p => p.at > from && p.at <= to).map(p => ({ ...p, mate: m.id })));
  for (const p of plans.sort((a, b) => a.at - b.at)) p.make(w).forEach((body, i) => {
    try { apply(w, p.mate, { ...body, id: `${p.id}:${i}` } as Command, p.at, rng); }
    catch (e) { if (!(e instanceof Rejected)) throw e; }  // 途中で敵が倒れた時など
  });
}
