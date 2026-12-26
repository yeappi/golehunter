// 討伐の「クエスト」。今日のタスクが並び、カードがそのまま記録ボタンになる
import type { AppView } from '../../app/view.js';
import { ACTIVITY_LEVELS, CONFIG, EXERCISE_LEVELS, MEAL_SIZES, NO_MEAL, TASKS, type SlotId } from '../../config.js';
import { formatDelta, type RecordInput } from '../../domain/records.js';
import { coin, esc, icon, sword } from '../html.js';
import { spriteSvg } from '../sprites.js';
import { badge } from './shell.js';

export type SlideKind = 'meal' | 'activity' | 'exercise';
export type { SlotId };
export const SLOTS: readonly SlotId[] = TASKS.map(t => t.id);
const NAME = Object.fromEntries(TASKS.map(t => [t.id, t.name])) as Record<SlotId, string>;
const LEVELS: Record<SlideKind, readonly string[]> = { meal: MEAL_SIZES.map(m => m[0]), activity: ACTIVITY_LEVELS, exercise: EXERCISE_LEVELS };
/** 期待度の低い順に 0〜3。色と光り方はこれで決まる */
export const rankOf = (expect: number) => Math.max(0, CONFIG.cards.findIndex(c => c.expect === expect));
const cardIn = (v: AppView, id: SlotId) => v.cards.find(x => x.id === id)!;
const todays = (v: AppView, kind: SlotId) => v.records.filter(r => r.day === v.today && r.input.kind === kind);
/** 入力中のカードを作り直さないよう、枠を分けてカードごとに描き替える */
export const tasksFrame = `<div class="tasks"><div id="q-head"></div>${SLOTS.map(t => `<div id="task-${t}" class="slot is-${t}"></div>`).join('')}<div id="subs"></div><button class="ask hunger" data-do="hunger"><b>おなかすいた？</b>${icon.next}</button><canvas id="sparks" aria-hidden="true"></canvas></div>`;

/** 上の切り替え。クエストを見ている間は、モンスター側に残りの力と敵の動きを出す */
export function subHtml(v: AppView, sub: 'quest' | 'monster'): string {
  const ap = v.groups.reduce((s, g) => s + g.members.find(m => m.id === v.me.id)!.ap, 0);
  const unread = v.groups.reduce((s, g) => s + g.unread.battle, 0), { coins, tickets } = v.wallet;
  const tab = (id: 'quest' | 'monster', name: string, mark = '') => `<button data-do="sub" data-value="${id}" aria-pressed="${sub === id}">${name}${mark}</button>`;
  return `<div class="subs">${tab('quest', 'クエスト')}${tab('monster', 'モンスター', sub === 'quest' ? (ap ? sword(ap) + badge(0, unread > 0) : badge(unread))   /* 幅が足りないので、力がある間の動きは点だけ */ : '')}</div>
    <button class="gacha-key ${tickets || coins >= CONFIG.gacha.cost ? 'can' : ''}" data-do="gacha" aria-label="ガチャ。コイン${coins}、券${tickets}枚">ガチャ<span>${coin}${coins}${tickets ? `<i>${icon.ticket}${tickets}</i>` : ''}</span></button>`;
}

/** 同じタスクを抱えるモンスター達。いまは全グループが減量のテンプレなので1まとまり */
export const questHeadHtml = (v: AppView) => `<header class="foes">${v.groups.flatMap(g => g.quest ? [`<p>${spriteSvg(g.quest.enemyId, 2)}<span><b>${esc(g.quest.enemyName)}</b><small>${esc(g.name)}</small></span>${sword(g.members.find(m => m.id === v.me.id)!.ap)}</p>`] : []).join('')}</header>`;

/** 今日その動きを記録した段階。まだなら null */
export function recordedLevel(v: AppView, kind: SlideKind): number | null {
  const i = todays(v, kind).at(-1)?.input;
  return i && (i.kind === 'activity' || i.kind === 'exercise') ? i.level : null;
}
/** つまみの最初の位置。左端の、まだ選んでいない所。動かすまで記録できない */
export const UNSET = -1;
export const slideInput = (kind: SlideKind, level: number, memo: string): RecordInput =>
  kind === 'meal' ? { kind, size: level, text: memo } : kind === 'activity' ? { kind, level } : { kind, level, minutes: null, ...(memo ? { text: memo } : {}) };
export const levelName = (kind: SlideKind, level: number) => level < 0 ? '0' : LEVELS[kind][level]!;
/** つまみの下に出す文字。食事は量の例も添える */
export const levelHtml = (kind: SlideKind, level: number) => `${levelName(kind, level)}${kind === 'meal' && level >= 0 ? `<i>（${MEAL_SIZES[level]![1]}）</i>` : ''}`;

/** 下の帯。左が達成、右が未達成。上の細い線は今日の残り時間 */
/** 帯を押しても、カードを押したのと同じ */
const press = (slot: SlotId) => `data-do="${slot === 'weight' ? 'weigh' : slot === 'goal' ? 'plan' : 'task'}" data-value="${slot}"`;
export const bandHtml = (slot: SlotId, expect: number, mark: string, wait = '') => `<div class="g"><i></i></div><div class="v keep" ${press(slot)}><span class="yes"><b>達成</b>🎁<small>期待度</small><em>${expect}%</em></span><span class="no">${mark ? `<b>未達成</b><small>敵活性化</small><em>${mark}pt</em>` : `<em>${wait}</em>`}</span></div>`;
export const freeBand = (slot: SlotId, text: string) => `<div class="g"><i></i></div><div class="v free keep" ${press(slot)}>${text}</div>`;

const untilText = (ms: number) => { const m = Math.max(1, Math.ceil(ms / 60_000)); return m < 60 ? `${m}分` : `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`; };
/** open: 一言の欄を開いている／redo: 1日1回の物を直している */
export function slotHtml(v: AppView, slot: Exclude<SlotId, 'goal'>, open: boolean, redo: boolean): string {
  const c = cardIn(v, slot), list = todays(v, slot), name = NAME[slot], once = slot === 'activity' || slot === 'weight';
  if (once && list.length && !redo) return doneHtml(v, slot, c.got);
  const free = c.expect === null, wait = c.nextAt === null ? '' : `あと${untilText(c.nextAt - v.now)}で${CONFIG.spaced.high}%`;
  const label = `${name}を記録、${free ? '今は報酬なし' : `期待度${c.expect}%`}${wait && `。${wait}`}`;
  const count = list.length && !once ? `<span class="count">${list.length}回</span>` : '';
  const band = free ? freeBand(slot, once && list.length ? '直しても報酬はそのまま' : wait || (v.plan?.add ? '今日の報酬は受け取りずみ' : '追記できる（報酬なし）')) : c.high ? bandHtml(slot, c.expect!, c.mark) : bandHtml(slot, c.expect!, '', wait);
  const check = `<i class="bx">${free ? icon.check : ''}</i>`, look = `q r${rankOf(c.expect ?? 0)} ${free ? 'open' : ''} ${slot === 'weight' ? '' : 'zero'}`;
  if (slot === 'weight') { const last = v.records.flatMap(r => r.input.kind === 'weight' ? [r.input.kg] : []).at(-1);
    return `<form class="${look}" data-form="weight"><div class="m"><button class="tap keep" aria-label="${label}"></button>${check}<label class="n" for="kg"><b>${name}</b></label><span class="kg"><input id="kg" data-draft="kg" inputmode="decimal" autocomplete="off" placeholder="${last ?? ''}"><small>kg</small></span></div>${band}</form>`; }
  const memo = slot === 'activity' ? '' : `<button class="chip keep" data-do="memo" data-value="${slot}" aria-expanded="${open}">＋一言</button>`;
  const skip = slot === 'meal' && !list.length ? `<button class="chip" data-do="meal-skip">${NO_MEAL}</button>` : '';
  return `<section class="${look}"><div class="m"><button class="tap keep" data-do="task" data-value="${slot}" aria-label="${label}"></button>${check}
    <span class="n"><span><b>${name}</b>${count}${skip}</span><span><small id="v-${slot}"></small>${memo}</span></span>
    <input type="range" id="slide-${slot}" data-slide="${slot}" class="n${LEVELS[slot].length - UNSET}" min="${UNSET}" max="${LEVELS[slot].length - 1}" step="1" aria-label="${name}"></div>${slot === 'meal' ? '<p id="meal-rest" class="rest" aria-live="polite" hidden></p>' : ''}
    ${open ? `<form class="memo" data-form="memo-${slot}"><label class="sr" for="memo-${slot}">${name}の一言</label><input id="memo-${slot}" data-draft="memo-${slot}" placeholder="${slot === 'meal' ? '何を食べた？' : '何をした？'}" autocomplete="off" maxlength="${CONFIG.limits.memo}" enterkeyhint="done"><button class="hot keep">記録</button></form>` : ''}${band}</section>`;
}
/** 1日1回の物が終わった姿。高さは終わる前と同じ。押すと直せる */
function doneHtml(v: AppView, slot: SlotId, got: number | null): string {
  const r = todays(v, slot).at(-1)!, i = r.input;
  const text = i.kind === 'weight' ? `${i.kg}kg${r.deltaKg === null ? '' : `（${formatDelta(r.deltaKg)}）`}` : i.kind === 'activity' ? ACTIVITY_LEVELS[i.level]! : '';
  return `<section class="q ${got ? 'hit' : 'dud'}"><div class="m"><button class="tap" data-do="redo" data-value="${slot}" aria-label="${NAME[slot]}、${text}、${got ? `${got}AP獲得` : got === null ? '記録ずみ' : 'ハズレ'}。押すと直せる"></button><i class="bx">${icon.check}</i>
    <span class="n"><b>${NAME[slot]}</b><small>${text}</small></span><b class="got">${got ? `+${got}<small>AP</small>` : got === null ? '' : 'ハズレ'}</b></div></section>`;
}
