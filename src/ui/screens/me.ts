import type { AppView } from '../../app/view.js';
import type { StoredRecord } from '../../app/world.js';
import { ACTIVITY_LEVELS, EXERCISE_LEVELS } from '../../config.js';
import { formatDelta, KIND_LABEL } from '../../domain/records.js';
import { byDay, esc, icon, time } from '../html.js';
import { spriteSvg } from '../sprites.js';

const ownText = (r: StoredRecord) => {
  const i = r.input;
  if (i.kind === 'meal') return i.text;
  if (i.kind === 'activity') return ACTIVITY_LEVELS[i.level]!;
  if (i.kind === 'exercise') return `${EXERCISE_LEVELS[i.level]}${i.minutes ? ` ${i.minutes}分` : ''}`;
  return `${i.kg}kg`;
};

function weightHtml(v: AppView): string {
  const list = v.records.flatMap(r => r.input.kind === 'weight' ? [{ kg: r.input.kg, delta: r.deltaKg }] : []).slice(-14);
  const last = list.at(-1);
  if (!last) return '<p class="hint">測った日に記録すると、ここに線が伸びていきます</p>';
  const kgs = list.map(x => x.kg), min = Math.min(...kgs), span = Math.max(1, Math.max(...kgs) - min);
  const pts = list.map((x, i) => [list.length > 1 ? 6 + (i * 288) / (list.length - 1) : 150, 56 - ((x.kg - min) / span) * 44] as const);
  return `<div class="now-kg"><b>${last.kg}<small>kg</small></b>${last.delta === null ? '' : `<span>前回から ${formatDelta(last.delta)}</span>`}</div>
    <svg class="chart" viewBox="0 0 300 64" role="img" aria-label="体重の推移 ${kgs.join('、')}"><polyline points="${pts.map(p => p.join()).join(' ')}"/>${pts.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="4"/>`).join('')}</svg>`;
}

export function meBody(v: AppView, openId: string | null, note: string): string {
  const list = [...v.records].reverse().slice(0, 60);
  return `<div class="me"><section class="who"><span>${spriteSvg('hero', 4, v.me.color)}</span><b>${esc(v.me.name)}</b><button data-do="rename" aria-label="なまえを変える">${icon.pen}</button></section>
    <section><h2>体重の推移</h2>${weightHtml(v)}</section>
    <button class="ask" data-do="hunger"><span><b>おなかすいた？</b><small>押すと、食べたいか確かめられる</small></span>${icon.next}</button>
    <section><h2>記録</h2>${list.length ? byDay(list, r => r.day, v.today, r => `<button class="own" data-do="open" data-id="${r.id}" aria-expanded="${openId === r.id}"><span class="tag">${KIND_LABEL[r.input.kind]}</span><span>${esc(ownText(r))}${r.shared ? '' : '<small>仲間には見せていない</small>'}</span><time>${time(r.at)}</time></button>
      ${openId === r.id ? `<div class="own-tools"><button data-do="share" data-id="${r.id}" data-value="${r.shared ? '' : '1'}">${r.shared ? '仲間から隠す' : '仲間に見せる'}</button><button data-do="delete" data-id="${r.id}">消す</button></div>` : ''}`) : '<p class="hint">まだありません。食べたもの1つからでOK</p>'}</section>
    <section class="test"><h2>試作版の道具</h2><p class="hint">${note}</p><div class="two"><button data-do="skip-day">1日進める</button><button data-do="reset">最初からやり直す</button></div></section></div>`;
}
