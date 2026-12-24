import type { AppView } from '../../app/view.js';
import type { StoredRecord } from '../../app/world.js';
import { ACTIVITY_LEVELS, CONFIG, EXERCISE_LEVELS } from '../../config.js';
import { formatDelta, KIND_LABEL, type RecordKind } from '../../domain/records.js';
import { byDay, esc, icon, sword, time } from '../html.js';

export type Tray = Exclude<RecordKind, 'meal'> | null;

const ownText = (r: StoredRecord) => {
  const i = r.input;
  if (i.kind === 'meal') return i.text;
  if (i.kind === 'activity') return ACTIVITY_LEVELS[i.level]!;
  if (i.kind === 'exercise') return `運動 ${EXERCISE_LEVELS[i.level]}${i.minutes ? ` ${i.minutes}分` : ''}`;
  return `${i.kg}kg`;
};
const reply = (r: StoredRecord & { reach: number }) => {
  const groups = r.reach;
  const reach = !r.shared ? '仲間には見せていない' : groups > 1 ? `${groups}グループに届いた` : groups ? 'グループに届いた' : '記録した';
  return `${reach}${r.input.kind === 'weight' ? `<br>仲間に見えるのは${r.deltaKg === null ? '「測った」ことだけ' : `${formatDelta(r.deltaKg)}だけ`}` : ''}`;
};

export function roomBody(v: AppView, openId: string | null): string {
  if (!v.records.length) return `<div class="empty"><b>じぶんの部屋</b><p>食べたものや今日の動きを、ここに書くだけ。<br>1回書けば、入っている全グループに届いて<br>みんなで使う攻撃の力になります。</p></div>`;
  return `<div class="room">${byDay(v.records.slice(-60), r => r.day, v.today, r => `
    <button class="mine" data-do="open" data-id="${r.id}" aria-expanded="${openId === r.id}">${esc(ownText(r))}</button>
    ${openId === r.id ? `<div class="own-tools"><button data-do="share" data-id="${r.id}" data-value="${r.shared ? '' : '1'}">${r.shared ? '仲間から隠す' : '仲間に見せる'}</button><button data-do="delete" data-id="${r.id}">消す</button></div>` : ''}
    <div class="reply">${r.gained ? sword(r.gained, '+') : ''}<span>${reply(r)}</span><time>${time(r.at)}</time></div>`)}</div>`;
}

export function roomDock(v: AppView, tray: Tray, level: number | null, draft: (k: string) => string): string {
  const last = [...v.records].reverse().find(r => r.input.kind === 'activity')?.input;
  const tab = (k: RecordKind) => `<button class="chip" data-do="tray" data-value="${k}" aria-expanded="${tray === k}">${v.earned.includes(k) ? `<i class="ok">${icon.check}</i>` : ''}${KIND_LABEL[k]}</button>`;
  const trays = {
    activity: `<p class="hint">きょうの動きは？ 押すだけ</p><div class="levels">${ACTIVITY_LEVELS.map((a, i) =>
      `<button data-do="activity" data-value="${i}" class="${last?.kind === 'activity' && last.level === i ? 'prev' : ''}">${a}</button>`).join('')}</div>`,
    exercise: `<p class="hint">追加の運動は、1日分をまとめて</p><div class="levels three">${EXERCISE_LEVELS.map((a, i) =>
      `<button data-do="level" data-value="${i}" aria-pressed="${level === i}">${a}</button>`).join('')}</div>
      <form class="line" data-form="exercise"><label class="sr" for="minutes">合計の分数</label><input id="minutes" data-draft="minutes" value="${esc(draft('minutes'))}" inputmode="numeric" placeholder="合計の分数（なくてもOK）"><button class="hot">記録</button></form>`,
    weight: `<p class="hint">数字はじぶんだけに見えます</p><form class="line" data-form="weight"><label class="sr" for="kg">体重</label><input id="kg" data-draft="kg" value="${esc(draft('kg'))}" inputmode="decimal" placeholder="kg（測った日だけ）"><button class="hot">記録</button></form>`,
  };
  return `<div class="tray">${tray ? trays[tray] : ''}<div class="chips">${tab('activity')}${tab('exercise')}${tab('weight')}</div>
    <form class="composer" data-form="meal"><label class="sr" for="meal">食べたもの</label>
    <input id="meal" data-draft="meal" value="${esc(draft('meal'))}" placeholder="食べたもの（1日分まとめてもOK）" autocomplete="off" maxlength="${CONFIG.limits.meal}" enterkeyhint="send"><button class="round hot" aria-label="食事を記録">${icon.send}</button></form></div>`;
}
