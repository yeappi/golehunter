import type { AppView, GroupView } from '../../app/view.js';
import { ACTIVITY_LEVELS, CONFIG, EXERCISE_LEVELS } from '../../config.js';
import type { RecordKind } from '../../domain/records.js';
import { esc, icon } from '../html.js';
import { spriteSvg } from '../sprites.js';

export type Tray = 'exercise' | 'weight' | null;

/** 入力欄を打っている途中で作り直さないよう、枠は1回だけ作る */
export const recordFrame = `<div class="record"><div id="power"></div><div class="sheet">
  <form data-form="meal"><label for="meal" id="meal-label"></label><div class="line"><input id="meal" data-draft="meal" placeholder="1日分まとめてもOK" autocomplete="off" maxlength="${CONFIG.limits.meal}" enterkeyhint="done"><button class="hot keep">記録</button></div></form>
  <div id="activity"></div><div id="more"></div><div id="strike"></div></div></div>`;

const done = (v: AppView, k: RecordKind) => v.earned.includes(k) ? `<i class="ok" aria-label="今日は記録ずみ">${icon.check}</i>` : '';

export const mealLabel = (v: AppView) => `食べたもの${done(v, 'meal')}`;

export function powerHtml(v: AppView, g: GroupView, gained: number): string {
  const ap = g.members.find(m => m.id === v.me.id)!.ap;
  return `<span class="hero ${gained ? 'gain' : ''}" style="--p:${Math.min(ap, 10)}">${spriteSvg('hero', 6, v.me.color)}</span>
    <div><small>${esc(g.name)}での力</small><b class="${gained ? 'gain' : ''}">${ap}</b><small>${gained ? `+${gained} みんなの力になった` : '記録するとたまる'}</small></div>`;
}

export function activityHtml(v: AppView): string {
  const last = [...v.records].reverse().find(r => r.input.kind === 'activity');
  const level = last?.input.kind === 'activity' ? last.input.level : -1, today = last?.day === v.today;
  return `<h2>きょうの動き${done(v, 'activity')}</h2><div class="levels">${ACTIVITY_LEVELS.map((a, i) =>
    `<button data-do="activity" data-value="${i}" class="${level === i ? (today ? 'now' : 'prev') : ''}" ${level === i && today ? 'aria-pressed="true"' : ''}>${a}</button>`).join('')}</div>`;
}

export function moreHtml(v: AppView, tray: Tray, level: number | null): string {
  const open = (k: 'exercise' | 'weight', name: string) => `<button data-do="tray" data-value="${k}" aria-expanded="${tray === k}">${name}${done(v, k)}</button>`;
  return `<div class="two">${open('exercise', '追加の運動')}${open('weight', '体重')}</div>${tray === 'exercise' ? `<div class="levels three">${EXERCISE_LEVELS.map((a, i) =>
    `<button data-do="level" data-value="${i}" aria-pressed="${level === i}" class="${level === i ? 'now' : ''}">${a}</button>`).join('')}</div>
    <form class="line" data-form="exercise"><label class="sr" for="minutes">合計の分数</label><input id="minutes" data-draft="minutes" inputmode="numeric" placeholder="1日の合計分数（なくてもOK）"><button class="hot keep">記録</button></form>`
    : tray === 'weight' ? `<form class="line" data-form="weight"><label class="sr" for="kg">体重</label><input id="kg" data-draft="kg" inputmode="decimal" placeholder="kg"><button class="hot keep">記録</button></form><p class="hint">仲間に見えるのは、前回からの増減だけ</p>` : ''}`;
}

export function strikeHtml(v: AppView, g: GroupView): string {
  const ap = g.members.find(m => m.id === v.me.id)!.ap;
  return ap && g.quest?.status === 'active' ? `<button class="hot wide" data-do="tab" data-value="battle">${icon.sword}この力で攻撃する</button>` : '';
}
