// 討伐の「クエスト」。今日のタスクが並び、カードがそのまま記録ボタンになる
import type { AppView } from '../../app/view.js';
import { ACTIVITY_LEVELS, CONFIG, EXERCISE_LEVELS, MEAL_SIZES, NO_MEAL } from '../../config.js';
import type { TaskId } from '../../domain/cards.js';
import { formatDelta, type RecordInput } from '../../domain/records.js';
import { coin, esc, icon, sword } from '../html.js';
import { soundOn } from '../sound.js';
import { spriteSvg } from '../sprites.js';
import { badge } from './shell.js';

export type SlideKind = 'meal' | 'activity' | 'exercise';
export type SlotId = SlideKind | 'weight';
/** 上から並ぶ順。何度も記録する物が上、1日1回の物が下 */
export const SLOTS: readonly SlotId[] = ['meal', 'exercise', 'activity', 'weight'];
const NAME: Record<SlotId, string> = { meal: '食事', exercise: '追加の運動', activity: '生活の動き', weight: '体重' };
const LEVELS: Record<SlideKind, readonly string[]> = { meal: MEAL_SIZES.map(m => m[0]), activity: ACTIVITY_LEVELS, exercise: EXERCISE_LEVELS };
const MEALS = ['meal', 'meal2', 'meal3'] as const;
/** 期待度の低い順に 0〜3。色と光り方はこれで決まる */
export const rankOf = (expect: number) => CONFIG.cards.findIndex(c => c.expect === expect);
const cardIn = (v: AppView, id: TaskId) => v.cards.find(x => x.id === id)!;
const todays = (v: AppView, kind: SlotId) => v.records.filter(r => r.day === v.today && r.input.kind === kind);
/** その枠がいま出しているカード。食事は食べた回数で次へ進む */
export const taskOf = (v: AppView, slot: SlotId): TaskId => slot === 'meal' ? MEALS[Math.min(todays(v, 'meal').length, 2)]! : slot;
export const slotOf = (id: TaskId): SlotId => id === 'meal2' || id === 'meal3' ? 'meal' : id;

/** 入力中のカードを作り直さないよう、枠を分けてカードごとに描き替える */
export const tasksFrame = `<div class="tasks"><div id="q-head"></div>${SLOTS.map(t => `<div id="task-${t}" class="slot is-${t}"></div>`).join('')}<div id="subs"></div><canvas id="sparks" aria-hidden="true"></canvas></div>`;

/** 上の切り替え。クエストを見ている間の敵の動きは、モンスター側の数字で知らせる */
export function subHtml(v: AppView, sub: 'quest' | 'monster'): string {
  const unread = v.groups.reduce((s, g) => s + g.unread.battle, 0), { coins, tickets } = v.wallet;
  const tab = (id: 'quest' | 'monster', name: string, mark = '') => `<button data-do="sub" data-value="${id}" aria-pressed="${sub === id}">${name}${mark}</button>`;
  return `<div class="subs">${tab('quest', 'クエスト')}${tab('monster', 'モンスター', sub === 'quest' ? badge(unread) : '')}</div>
    <button class="sound" data-do="sound" aria-label="効果音" aria-pressed="${soundOn()}">${soundOn() ? icon.sound : icon.mute}</button>
    <button class="gacha-key ${tickets || coins >= CONFIG.gacha.cost ? 'can' : ''}" data-do="gacha" aria-label="ガチャ。コイン${coins}、券${tickets}枚">ガチャ<span>${coin}${coins}${tickets ? `<i>${icon.ticket}${tickets}</i>` : ''}</span></button>`;
}

/** 同じタスクを抱えるモンスター達。いまは全グループが減量のテンプレなので1まとまり */
export const questHeadHtml = (v: AppView) => `<header class="foes">${v.groups.flatMap(g => g.quest ? [`<p>${spriteSvg(g.quest.enemyId, 2)}<span><b>${esc(g.quest.enemyName)}</b><small>${esc(g.name)}</small></span>${sword(g.members.find(m => m.id === v.me.id)!.ap)}</p>`] : []).join('')}</header>`;

/** 今日その動きを記録した段階。まだなら null */
export function recordedLevel(v: AppView, kind: SlideKind): number | null {
  const i = todays(v, kind).at(-1)?.input;
  return i && (i.kind === 'activity' || i.kind === 'exercise') ? i.level : null;
}
/** 0（左端のまだ選んでいない位置）を持つつまみ。食べた量と追加の運動は、動かすまで記録できない */
const minOf = (kind: SlideKind) => kind === 'activity' ? 0 : -1;
/** つまみの最初の位置。食事と追加の運動は0。生活の動きは前回と同じ、初めてなら下から2番目 */
export function startLevel(v: AppView, kind: SlideKind): number {
  if (minOf(kind) < 0) return -1;
  const i = v.records.filter(r => r.input.kind === kind).at(-1)?.input;
  return i && (i.kind === 'activity' || i.kind === 'exercise') ? i.level : 1;
}
export const slideInput = (kind: SlideKind, level: number, memo: string): RecordInput =>
  kind === 'meal' ? { kind, size: level, text: memo } : kind === 'activity' ? { kind, level } : { kind, level, minutes: null, ...(memo ? { text: memo } : {}) };
export const levelName = (kind: SlideKind, level: number) => level < 0 ? '0' : LEVELS[kind][level]!;
/** つまみの下に出す文字。食事は量の例も添える */
export const levelHtml = (kind: SlideKind, level: number) => `${levelName(kind, level)}${kind === 'meal' && level >= 0 ? `<i>（${MEAL_SIZES[level]![1]}）</i>` : ''}`;

const resultText = (got: number) => got ? `<b class="ap">+${got}AP</b>` : '<b class="ap no-ap">ハズレ</b>';
/** 下の帯。左が達成、右が未達成。上の細い線は今日の残り時間 */
const bandHtml = (expect: number, mark: string) => `<div class="g"><i></i></div><div class="v"><span class="yes"><b>達成</b>🎁<small>期待度</small><em>${expect}%</em></span><span class="no"><b>未達成</b><small>敵活性化</small><em>${mark}pt</em></span></div>`;
const freeBand = (text: string) => `<div class="g"><i></i></div><div class="v free">${text}</div>`;

/** open: 一言の欄を開いている／redo: 1日1回の物を直している */
export function slotHtml(v: AppView, slot: SlotId, open: boolean, redo: boolean): string {
  const id = taskOf(v, slot), c = cardIn(v, id), list = todays(v, slot), name = NAME[slot], once = slot === 'activity' || slot === 'weight';
  const drawn = c.got !== null;                                       // このカードの報酬は受け取りずみ
  if (once && list.length && !redo) return doneHtml(v, slot, c.got);
  const free = drawn || slot === 'meal' && list.length >= 3;
  const label = `${name}を記録、${free ? '報酬は受け取りずみ' : `期待度${c.expect}%、未達成なら敵活性化${c.mark}pt`}`;
  const count = slot === 'meal' ? `<span class="count">${Math.min(3, list.length + (list.length < 3 ? 1 : 0))}/3</span>` : '';
  const band = !free ? bandHtml(c.expect, c.mark) : freeBand(once ? '直しても報酬はそのまま' : '追記できる（報酬なし）');
  const check = `<i class="bx">${free ? icon.check : ''}</i>`, look = `q r${rankOf(c.expect)} ${free ? 'open' : ''} ${slot === 'meal' || slot === 'exercise' ? 'zero' : ''}`;
  if (slot === 'weight') { const last = v.records.flatMap(r => r.input.kind === 'weight' ? [r.input.kg] : []).at(-1);
    return `<form class="${look}" data-form="weight"><div class="m"><button class="tap keep" aria-label="${label}"></button>${check}<label class="n" for="kg"><b>${name}</b></label><span class="kg"><input id="kg" data-draft="kg" inputmode="decimal" autocomplete="off" placeholder="${last ?? ''}"><small>kg</small></span></div>${band}</form>`; }
  const memo = slot === 'activity' ? '' : `<button class="chip keep" data-do="memo" data-value="${slot}" aria-expanded="${open}">＋一言</button>`;
  const skip = slot === 'meal' && !free ? `<button class="chip" data-do="meal-skip">${NO_MEAL}</button>` : '';
  return `<section class="${look}"><div class="m"><button class="tap keep" data-do="task" data-value="${slot}" aria-label="${label}"></button>${check}
    <span class="n"><span><b>${name}</b>${count}${skip}</span><span><small id="v-${slot}"></small>${drawn && slot === 'exercise' ? resultText(c.got!) : ''}${memo}</span></span>
    <input type="range" id="slide-${slot}" data-slide="${slot}" class="n${LEVELS[slot].length - minOf(slot)}" min="${minOf(slot)}" max="${LEVELS[slot].length - 1}" step="1" aria-label="${name}"></div>
    ${open ? `<form class="memo" data-form="memo-${slot}"><label class="sr" for="memo-${slot}">${name}の一言</label><input id="memo-${slot}" data-draft="memo-${slot}" placeholder="${slot === 'meal' ? '何を食べた？' : '何をした？'}" autocomplete="off" maxlength="${CONFIG.limits.memo}" enterkeyhint="done"><button class="hot keep">記録</button></form>` : ''}${band}</section>`;
}
/** 1日1回の物が終わった姿。高さは終わる前と同じ。押すと直せる */
function doneHtml(v: AppView, slot: SlotId, got: number | null): string {
  const r = todays(v, slot).at(-1)!, i = r.input;
  const text = i.kind === 'weight' ? `${i.kg}kg${r.deltaKg === null ? '' : `（${formatDelta(r.deltaKg)}）`}` : i.kind === 'activity' ? ACTIVITY_LEVELS[i.level]! : '';
  return `<section class="q ${got ? 'hit' : 'dud'}"><div class="m"><button class="tap" data-do="redo" data-value="${slot}" aria-label="${NAME[slot]}、${text}、${got ? `${got}AP獲得` : 'ハズレ'}。押すと直せる"></button><i class="bx">${icon.check}</i>
    <span class="n"><b>${NAME[slot]}</b><small>${text}</small></span><b class="got">${got ? `+${got}<small>AP</small>` : 'ハズレ'}</b></div></section>`;
}
