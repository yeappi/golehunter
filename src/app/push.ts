// スマホへの通知。誰に何を送るかをここで決める。送るのは LIFEBOOK の役目（lifebook/push）
import { CONFIG } from '../config.js';
import { DAY_MS } from '../domain/day.js';
import { isAwake } from '../domain/points.js';
import { viewFor, type NoticeView } from './view.js';
import type { World } from './world.js';

export type PushKind = keyof typeof CONFIG.push.kinds;
export interface PushSub { endpoint: string; keys: { p256dh: string; auth: string } }
/** key: 送る側の公開鍵。seen: ここまで送った。bundle: 最後にまとめを送った回。pokes: 煽りを最後に送った時刻 */
export interface PushState { key?: string; subs: { userId: string; at: number; sub: PushSub }[]; off: Record<string, PushKind[]>; seen: Record<string, number>; bundle: Record<string, { slot: string; at: number }>; pokes: Record<string, number> }
export interface PushOut { sub: PushSub; title: string; body: string; open: string; tag: string }
type Note = { kind: PushKind; title: string; body: string; open: string; tag: string };

export const pushOf = (w: World): PushState => w.push ??= { subs: [], off: {}, seen: {}, bundle: {}, pokes: {} };
const HOUR = 3600_000, JST = 9 * HOUR, P = CONFIG.push;
const hourOf = (now: number) => new Date(now + JST).getUTCHours();
const midnight = (now: number) => Math.floor((now + JST) / DAY_MS) * DAY_MS - JST;
/** まとめを送る回。夜中は前の日の最後の回 */
const slotOf = (now: number) => { const h = P.slots.filter(x => x <= hourOf(now)).at(-1); return h === undefined ? '' : `${new Date(now + JST).toISOString().slice(0, 10)}:${h}`; };
/** 次に見に来てほしい時刻 */
export const nextLook = (now: number) => { const d = midnight(now); return [...P.slots.map(h => d + h * HOUR), d + DAY_MS + P.slots[0] * HOUR].find(t => t > now)!; };

/** 送り先として受け付ける形か。関係ない場所へ送らせないよう、通知サービスだけを許す */
export function validSub(x: unknown): x is PushSub {
  const s = x as PushSub | null;
  if (!s || typeof s.endpoint !== 'string' || s.endpoint.length > 1000 || typeof s.keys?.p256dh !== 'string' || typeof s.keys.auth !== 'string') return false;
  if (!/^[\w-]{80,100}=*$/.test(s.keys.p256dh) || !/^[\w-]{20,30}=*$/.test(s.keys.auth)) return false;
  try { const u = new URL(s.endpoint); return u.protocol === 'https:' && !u.port && P.hosts.some(h => u.hostname === h || u.hostname.endsWith(`.${h}`)); } catch { return false; }
}
export function addSub(w: World, userId: string, sub: PushSub, now: number) {
  const p = pushOf(w), old = p.subs.find(x => x.sub.endpoint === sub.endpoint);
  if (old?.userId === userId && old.sub.keys.auth === sub.keys.auth) return;
  if (!p.subs.some(x => x.userId === userId)) { p.seen[userId] = now; p.bundle[userId] = { slot: slotOf(now), at: now }; }   // 始める前の分は送らない
  const mine = p.subs.filter(x => x.userId === userId && x !== old).slice(-(P.devices - 1));
  p.subs = [...p.subs.filter(x => x.userId !== userId && x !== old), ...mine, { userId, at: now, sub: { endpoint: sub.endpoint, keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth } } }];
}
export function dropSubs(w: World, gone: (x: PushState['subs'][number]) => boolean) { if (w.push) w.push.subs = w.push.subs.filter(x => !gone(x)); }

/** すぐ知らせるもの。まとめる物と、急がない物は null */
function noteOf(n: NoticeView): Note | null {
  const battle = `battle:${n.groupId}`, talk = `talk:${n.groupId}`, base = { tag: n.id };
  switch (n.kind) {
    case 'poke': return { ...base, kind: 'poke', title: `${n.from.name}に煽られた`, body: `「${n.text}」`, open: 'quest:' };
    case 'mention': return { ...base, kind: 'talk', title: `${n.from.name}${n.reply ? 'から返事' : 'が応援してる'}`, body: n.text, open: n.reply ? talk : 'quest:' };
    case 'heal': return { ...base, kind: 'help', title: `${n.from.name}から 力 +${n.n}`, body: n.later ? '枕元に置いてある。今日のうちに記録すると受け取れる' : 'もう殴れる', open: n.later ? 'quest:' : battle };
    case 'gift': return { ...base, kind: 'help', title: `${n.from.name}の置き土産`, body: '次の攻撃は、最低でも「強」', open: battle };
    case 'strong': { const s = n.strong;
      if (s.mine) return s.status === 'fired' ? { ...base, kind: 'approve', title: '承認攻撃が決まった！', body: `${s.total}ダメージ`, open: battle } : s.status === 'missed' ? { ...base, kind: 'approve', title: '承認攻撃が不発', body: `${n.waited}の承認待ちだった`, open: talk } : null;
      return s.status === 'wait' && s.todo ? { ...base, kind: 'approve', title: `${n.from.name}が承認攻撃を引いた`, body: `あと${s.left}人。承認しよう`, open: talk } : null; }
    case 'vote': return n.vote.onMe || n.vote.todo ? { ...base, kind: 'approve', title: n.vote.onMe ? 'あなたの追放投票が始まった' : `${n.vote.target.name}の追放投票`, body: `賛成 ${n.vote.yes} / ${n.vote.need}`, open: talk } : null;
    case 'kicked': return { ...base, kind: 'approve', title: `${n.groupName}から追放された`, body: 'チームの過半数が賛成した', open: 'notice:' };
    case 'report': { const r = n.report; return r.kind === 'day' ? null : { ...base, kind: 'battle', title: `${r.enemyName}の${r.kind === 'won' ? '討伐成功！' : '討伐失敗'}`, body: r.kind === 'won' ? 'みんなで倒した' : r.culprits.length ? `戦犯は${r.culprits.join('と')}` : '時間切れ。溜めた力は消えた', open: battle }; }
    default: return null;
  }
}

/** 今送る物を取り出す。取り出した分は送ったことにする。夜中は溜めておき、朝に送る */
export function pushTurn(w: World, now: number): PushOut[] {
  const p = pushOf(w), out: PushOut[] = [];
  if (!p.subs.length || hourOf(now) < P.quietUntil) return out;
  const slot = slotOf(now);
  for (const userId of new Set(p.subs.map(x => x.userId))) {
    const v = viewFor(w, userId, now), off = p.off[userId] ?? [], notes: Note[] = [], since = p.seen[userId] ?? 0;
    const fresh = [...v.notices].reverse().filter(n => n.at > since && n.at > now - P.freshHours * HOUR);
    for (const n of fresh) {
      const note = noteOf(n); if (!note) continue;
      p.seen[userId] = Math.max(p.seen[userId] ?? 0, n.at);
      const readIn = (tab: string) => w.reads[`${userId}:${n.groupId}:${tab}`] ?? 0;
      if (n.at <= Math.max(v.noticeReadAt, readIn(n.kind === 'report' ? 'battle' : 'chat')) || off.includes(note.kind)) continue;     // もうアプリで見た
      if (n.kind === 'poke') { const key = `${n.from.id}:${userId}`; if (now - (p.pokes[key] ?? 0) < P.pokeHours * HOUR) continue; p.pokes[key] = now; }
      notes.push(note);
    }
    const last = p.bundle[userId];
    if (last?.slot !== slot) {
      const from = last?.at ?? 0; p.bundle[userId] = { slot, at: now };
      const likes = v.notices.filter(n => (n.kind === 'like' || n.kind === 'react') && n.at > from && n.at > v.noticeReadAt).length;
      const said = v.groups.map(g => ({ g, list: g.messages.filter(m => m.userId !== userId && m.to !== userId && m.at > from && m.at > (w.reads[`${userId}:${g.id}:chat`] ?? 0)) })).filter(x => x.list.length);
      const talks = said.reduce((n, x) => n + x.list.length, 0);
      if (!off.includes('bundle') && likes + talks) notes.push({ kind: 'bundle', title: [likes ? `いいね${likes}件` : '', talks ? `会話${talks}件` : ''].filter(Boolean).join('、'), body: said.map(x => x.g.name).join('、') || '仲間が記録を見てくれた', open: said[0] ? `talk:${said[0].g.id}` : 'notice:', tag: 'bundle' });
      if (slot.endsWith(`:${P.remindHour}`) && !off.includes('remind') && !isAwake(w.grants, userId, v.today)) {
        const g = v.groups.find(x => x.quest?.status === 'active');
        if (g) notes.push({ kind: 'remind', title: 'まだ今日の記録がない', body: `このまま寝ると、${g.quest!.enemyName}が有利になる`, open: 'quest:', tag: 'remind' });
      }
    }
    // 溜まっていた時に、何件も続けて鳴らさない
    const send = notes.length <= P.atOnce ? notes : [{ kind: 'talk' as const, title: `${notes.length}件の通知`, body: notes.slice(0, 4).map(n => n.title).join('、'), open: 'notice:', tag: 'many' }];
    for (const x of p.subs) if (x.userId === userId) for (const n of send) out.push({ sub: x.sub, title: n.title, body: n.body, open: n.open, tag: n.tag });
  }
  for (const k of Object.keys(p.pokes)) if (now - p.pokes[k]! > DAY_MS) delete p.pokes[k];
  return out;
}
/** 今すぐ送る物があるか。元の状態は変えない */
export const pushDue = (w: World, now: number): boolean => !!w.push?.subs.length && hourOf(now) >= P.quietUntil && pushTurn(structuredClone(w), now).length > 0;
