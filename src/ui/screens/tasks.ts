// 討伐の「クエスト」。今日のタスクが並び、カードがそのまま記録ボタンになる
import type { AppView } from '../../app/view.js';
import { ACTIVITY_LEVELS, CONFIG, EXERCISE_LEVELS, TASKS } from '../../config.js';
import type { TaskId } from '../../domain/cards.js';
import type { RecordInput } from '../../domain/records.js';
import { esc, icon, sword } from '../html.js';
import { soundOn } from '../sound.js';
import { spriteSvg } from '../sprites.js';
import { badge } from './shell.js';

export type SlideKind = 'activity' | 'exercise';
const LEVELS: Record<SlideKind, readonly string[]> = { activity: ACTIVITY_LEVELS, exercise: EXERCISE_LEVELS };
/** 期待度の低い順に 0〜3。色と光り方はこれで決まる */
export const rankOf = (expect: number) => CONFIG.cards.findIndex(c => c.expect === expect);
const cardIn = (v: AppView, id: TaskId) => v.cards.find(x => x.id === id)!;
/** カードの色。引いた後は当たり／ガセの見た目になる */
const look = (v: AppView, id: TaskId, done: boolean) => { const c = cardIn(v, id); return `card r${rankOf(c.expect)} ${c.got === null ? done ? 'past' : 'fresh' : c.got ? 'hit' : 'dud'}`; };
/** 真ん中の封。押すと割れる。引いた後は結果が残る */
function sealHtml(v: AppView, id: TaskId, done: boolean): string {
  const c = cardIn(v, id);
  if (c.got === null) return done ? `<span class="seal">${icon.check}</span>` : `<span class="seal"><small>期待度</small><b>${c.expect}<i>%</i></b></span>`;
  return `<span class="seal">${c.got ? `<b>+${c.got}</b><small>AP</small>` : '<b>ガセ</b>'}</span>`;
}
/** やらなかった時に敵へたまる分。？が多いほど目が光る */
const threatHtml = (v: AppView, id: TaskId, done: boolean) => done || cardIn(v, id).got !== null ? '' : `<span class="threat t${cardIn(v, id).mark.length}"><i></i><i></i><small>未達成</small><b>${cardIn(v, id).mark}pt</b></span>`;
const oddsText = (v: AppView, id: TaskId, done: boolean) => { const c = cardIn(v, id); return c.got !== null ? c.got ? `${c.got}AP獲得` : 'ガセ' : done ? '記録ずみ' : `期待度${c.expect}%、未達成なら敵活性化${c.mark}pt`; };

/** 入力中のカードを作り直さないよう、枠を分けてカードごとに描き替える */
export const tasksFrame = `<div class="tasks"><div id="q-head"></div>${TASKS.map(t => `<div id="task-${t.id}" class="slot is-${t.id}"></div>`).join('')}<div id="meal-form"></div></div>`;

/** 上の切り替え。クエストを見ている間の敵の動きは、モンスター側の数字で知らせる */
export function subHtml(v: AppView, sub: 'quest' | 'monster'): string {
  const unread = v.groups.reduce((s, g) => s + g.unread.battle, 0);
  const tab = (id: 'quest' | 'monster', name: string, mark = '') => `<button data-do="sub" data-value="${id}" aria-pressed="${sub === id}">${name}${mark}</button>`;
  return `<div class="subs">${tab('quest', 'クエスト')}${tab('monster', 'モンスター', sub === 'quest' ? badge(unread) : '')}</div>
    <button class="sound" data-do="sound" aria-label="効果音" aria-pressed="${soundOn()}">${soundOn() ? icon.sound : icon.mute}</button>`;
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
  return `<section class="${look(v, kind, done)}"><button class="tap" data-do="task" data-value="${kind}" aria-label="${name}を記録、${oddsText(v, kind, done)}"></button>
    <h2>${name}</h2>${sealHtml(v, kind, done)}<span class="level" id="v-${kind}"></span>
    <input type="range" id="slide-${kind}" data-slide="${kind}" min="0" max="${LEVELS[kind].length - 1}" step="1" aria-label="${name}">${threatHtml(v, kind, done)}</section>`;
}
export function weightHtml(v: AppView): string {
  const all = v.records.flatMap(r => r.input.kind === 'weight' ? [{ kg: r.input.kg, day: r.day }] : []), last = all.at(-1), done = last?.day === v.today;
  return `<section class="${look(v, 'weight', done)}"><form data-form="weight"><label for="kg"><h2>体重</h2>${threatHtml(v, 'weight', done)}</label><span class="kg"><input id="kg" data-draft="kg" inputmode="decimal" autocomplete="off" placeholder="${last ? last.kg : ''}"><small>kg</small></span><button class="keep" aria-label="体重を記録、${oddsText(v, 'weight', done)}">${sealHtml(v, 'weight', done)}</button></form></section>`;
}
const mealsOf = (v: AppView) => todays(v).flatMap(r => r.input.kind === 'meal' ? [r.input.text] : []);
/** 食事は順番に埋まる。slot は0から */
export function mealHtml(v: AppView, id: TaskId, slot: number, name: string, open: boolean): string {
  const meals = mealsOf(v), text = meals[slot], done = text !== undefined, on = open && slot === meals.length;
  return `<section class="${look(v, id, done)} ${on ? 'on' : ''}">${done ? '' : `<button class="tap" data-do="meal-open" aria-expanded="${on}" aria-label="${name}、${oddsText(v, id, done)}"></button>`}<h2>${name}</h2>${sealHtml(v, id, done)}${done ? `<span class="level">${esc(text)}</span>` : ''}${threatHtml(v, id, done)}</section>`;
}
/** 3枚の下に開く入力欄 */
export const mealFormHtml = (v: AppView, open: boolean) => open && mealsOf(v).length < 3 ? `<form class="line" data-form="meal"><label class="sr" for="meal">食べたもの</label><input id="meal" data-draft="meal" placeholder="食べたものをひとこと" autocomplete="off" maxlength="${CONFIG.limits.meal}" enterkeyhint="done"><button class="hot keep">記録</button></form><button class="skip-meal keep" data-do="meal-skip">食べてない</button>` : '';
