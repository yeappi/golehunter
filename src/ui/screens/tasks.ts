// 討伐の「クエスト」。今日のタスクが並び、カードがそのまま記録ボタンになる
import type { AppView } from '../../app/view.js';
import { ACTIVITY_LEVELS, CONFIG, EXERCISE_LEVELS, TASKS } from '../../config.js';
import type { TaskId } from '../../domain/cards.js';
import type { RecordInput } from '../../domain/records.js';
import { esc, icon, sword } from '../html.js';
import { spriteSvg } from '../sprites.js';
import { badge } from './shell.js';

export type SlideKind = 'activity' | 'exercise';
const LEVELS: Record<SlideKind, readonly string[]> = { activity: ACTIVITY_LEVELS, exercise: EXERCISE_LEVELS };
const box = (on: boolean) => `<i class="box">${on ? icon.check : ''}</i>`;

/** カードの下の一行。引く前は見込み、引いた後は結果 */
function oddsHtml(v: AppView, id: TaskId, done: boolean): string {
  const c = v.cards.find(x => x.id === id)!;
  if (c.got !== null) return `<p class="odds ${c.got ? 'hit' : 'dud'}">${c.got ? `🎁 +${c.got}AP` : 'ガセ…'}</p>`;
  return done ? '' : `<p class="odds is-${c.expect}"><span>達成 🎁期待度<b>${c.expect}%</b></span><span>未達成 敵活性化 <b>${c.mark}pt</b></span></p>`;
}

/** 入力中のカードを作り直さないよう、枠を分けてカードごとに描き替える */
export const tasksFrame = `<div class="tasks"><div id="q-head"></div>${TASKS.map(t => `<div id="task-${t.id}"></div>`).join('')}</div>`;

/** 上の切り替え。クエストを見ている間の敵の動きは、モンスター側の数字で知らせる */
export function subHtml(v: AppView, sub: 'quest' | 'monster'): string {
  const unread = v.groups.reduce((s, g) => s + g.unread.battle, 0);
  const tab = (id: 'quest' | 'monster', name: string, mark = '') => `<button data-do="sub" data-value="${id}" aria-pressed="${sub === id}">${name}${mark}</button>`;
  return `<div class="subs">${tab('quest', 'クエスト')}${tab('monster', 'モンスター', sub === 'quest' ? badge(unread) : '')}</div>`;
}

/** 同じタスクを抱えるモンスター達。いまは全グループが減量のテンプレなので1まとまり */
export const questHeadHtml = (v: AppView) => `<header class="foes">${v.groups.flatMap(g => g.quest ? [`<p>${spriteSvg(g.quest.enemyId, 2)}<span><b>${esc(g.quest.enemyName)}</b><small>${esc(g.name)}</small></span>${sword(g.members.find(m => m.id === v.me.id)!.ap)}</p>`] : []).join('')}</header>`;

const todays = (v: AppView) => v.records.filter(r => r.day === v.today);
/** 今日その動きを記録した段階。まだなら null */
export function recordedLevel(v: AppView, kind: SlideKind): number | null {
  const i = todays(v).filter(r => r.input.kind === kind).at(-1)?.input;
  return i && (i.kind === 'activity' || i.kind === 'exercise') ? i.level : null;
}
/** つまみの最初の位置。今日の分、なければ前回、初めてなら下から2番目 */
export function startLevel(v: AppView, kind: SlideKind): number {
  const i = v.records.filter(r => r.input.kind === kind).at(-1)?.input;
  return i && (i.kind === 'activity' || i.kind === 'exercise') ? i.level : 1;
}
export const slideInput = (kind: SlideKind, level: number): RecordInput => kind === 'activity' ? { kind, level } : { kind, level, minutes: null };
export const levelName = (kind: SlideKind, level: number) => LEVELS[kind][level]!;

export function slideHtml(v: AppView, kind: SlideKind, name: string): string {
  const done = recordedLevel(v, kind) !== null;
  return `<section class="task ${done ? 'done' : ''}"><button class="check" data-do="task" data-value="${kind}">${box(done)}<b>${name}</b><span id="v-${kind}"></span></button>
    <input type="range" id="slide-${kind}" data-slide="${kind}" min="0" max="${LEVELS[kind].length - 1}" step="1" aria-label="${name}">${oddsHtml(v, kind, done)}</section>`;
}
export function weightHtml(v: AppView): string {
  const all = v.records.flatMap(r => r.input.kind === 'weight' ? [{ kg: r.input.kg, day: r.day }] : []), last = all.at(-1), done = last?.day === v.today;
  return `<section class="task ${done ? 'done' : ''}"><form class="weigh" data-form="weight">${box(done)}<label for="kg">体重</label><input id="kg" data-draft="kg" inputmode="decimal" autocomplete="off" placeholder="${last ? last.kg : ''}"><span>kg</span><button class="confirm keep" aria-label="体重を記録">${icon.check}</button></form>${oddsHtml(v, 'weight', done)}</section>`;
}
/** 食事は順番に埋まる。slot は0から */
export function mealHtml(v: AppView, id: TaskId, slot: number, name: string, open: boolean): string {
  const meals = todays(v).flatMap(r => r.input.kind === 'meal' ? [r.input.text] : []), text = meals[slot];
  if (text !== undefined) return `<section class="task done"><div class="check">${box(true)}<b>${name}</b><span>${esc(text)}</span></div>${oddsHtml(v, id, true)}</section>`;
  const next = slot === meals.length;
  return `<section class="task"><button class="check" data-do="meal-open" aria-expanded="${next && open}">${box(false)}<b>${name}</b></button>${next && open
    ? `<form class="line" data-form="meal"><label class="sr" for="meal">食べたもの</label><input id="meal" data-draft="meal" placeholder="食べたものをひとこと" autocomplete="off" maxlength="${CONFIG.limits.meal}" enterkeyhint="done"><button class="hot keep">記録</button></form><button class="skip-meal keep" data-do="meal-skip">食べてない</button>` : ''}${oddsHtml(v, id, false)}</section>`;
}
