import type { AppView } from '../../app/view.js';
import type { PushKind } from '../../app/push.js';
import type { StoredRecord } from '../../app/world.js';
import { formatDelta, KIND_LABEL, publicText } from '../../domain/records.js';
import { CONFIG } from '../../config.js';
import type { PushMode } from '../../data/remote/push.js';
import { byDay, esc, icon, time } from '../html.js';
import { soundOn } from '../sound.js';
import { spriteSvg } from '../sprites.js';

const ownText = (r: StoredRecord) => {
  const i = r.input;
  return i.kind === 'weight' ? `${i.kg}kg` : publicText(i, null);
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

/** 目標は本人だけが見る。どちらも任意 */
function goalHtml(v: AppView): string {
  const g = v.goal, last = v.records.flatMap(r => r.input.kind === 'weight' ? [r.input.kg] : []).at(-1);
  if (!g || (g.kg === null && !g.text)) return `<button class="ask" data-do="goal"><span><b>目標を決める</b><small>体重でも、ひとことでも</small></span>${icon.next}</button>`;
  const rest = g.kg === null || last === undefined ? null : Math.round(Math.abs(last - g.kg) * 10) / 10;
  const reached = rest !== null && (rest === 0 || g.from !== null && (last! - g.kg!) * (g.from - g.kg!) < 0);
  return `<section class="goal"><div class="row"><h2>目標</h2><button data-do="goal" aria-label="目標を変える">${icon.pen}</button></div>${g.text ? `<p>${esc(g.text)}</p>` : ''}
    ${g.kg === null ? '' : `<div class="now-kg"><b>${g.kg}<small>kg</small></b><span>${rest === null ? '体重を記録すると、あとどれくらいか出ます' : reached ? '届いた！' : `あと ${rest.toFixed(1)}kg`}</span></div>`}</section>`;
}

/** 動作確認用。apAdd は、押したけれどまだ送っていない分 */
function apHtml(v: AppView, apAdd: Map<string, number>): string {
  const key = (g: string, by: number, n: number) => `<button data-do="ap" data-id="${g}" data-value="${by}" aria-label="APを${Math.abs(by)}${by > 0 ? '増やす' : '減らす'}" ${by > 0 ? n >= CONFIG.testApMax ? 'disabled' : '' : n <= 0 ? 'disabled' : ''}>${by > 0 ? '+' : '−'}${Math.abs(by)}</button>`;
  return `<section class="ap-tool"><h2>AP（テスト用）</h2>${v.groups.map(g => { const n = apNow(v, g.id, apAdd); return `<div><small>${esc(g.name)}</small><span>${key(g.id, -10, n)}${key(g.id, -1, n)}<b>${n}</b>${key(g.id, 1, n)}${key(g.id, 10, n)}</span></div>`; }).join('')}</section>`;
}
export const apNow = (v: AppView, id: string, apAdd: Map<string, number>) => v.groups.find(g => g.id === id)!.members.find(m => m.id === v.me.id)!.ap + (apAdd.get(id) ?? 0);

/** note は試作版の説明。本物のサーバーにつないでいる時は null */
export function meBody(v: AppView, openId: string | null, note: string | null, apAdd: Map<string, number>): string {
  const list = [...v.records].reverse().slice(0, 60);
  return `<div class="me"><section class="who"><span>${spriteSvg('hero', 4, v.me.color)}</span><b>${esc(v.me.name)}</b><button data-do="rename" aria-label="なまえを変える">${icon.pen}</button></section>
    ${v.owner && v.groups.length ? apHtml(v, apAdd) : ''}
    ${goalHtml(v)}
    <section><h2>体重の推移</h2>${weightHtml(v)}</section>
    <section><h2>じぶんの記録</h2>${list.length ? byDay(list, r => r.day, v.today, r => `<button class="own" data-do="open" data-id="${r.id}" aria-expanded="${openId === r.id}"><span class="tag">${KIND_LABEL[r.input.kind]}</span><span>${esc(ownText(r))}${r.shared ? '' : '<small>仲間には見せていない</small>'}</span><time>${time(r.at)}</time></button>
      ${openId === r.id ? `<div class="own-tools"><button data-do="share" data-id="${r.id}" data-value="${r.shared ? '' : '1'}">${r.shared ? '仲間から隠す' : '仲間に見せる'}</button><button data-do="delete" data-id="${r.id}">消す</button></div>` : ''}`) : '<p class="hint">まだありません。食べたもの1つからでOK</p>'}</section>
    ${note === null ? '' : `<section class="test"><h2>試作版の道具</h2><p class="hint">${note}</p><div class="two"><button data-do="skip-day">1日進める</button><button data-do="reset">最初からやり直す</button></div></section>`}</div>`;
}

/** 歯車の中。saved は引き継ぎコードを控えたか */
export const settingsHtml = (remote: boolean, saved: boolean, push: PushMode | null) => `<h2>設定</h2><div class="settings">
  <button class="ask" data-do="sound" aria-pressed="${soundOn()}"><b>効果音</b><span class="now">${soundOn() ? 'オン' : 'オフ'}${soundOn() ? icon.sound : icon.mute}</span></button>
  ${push ? `<button class="ask" data-do="push"><b>通知</b><span class="now">${push === 'on' ? 'オン' : 'オフ'}${icon.next}</span></button>` : ''}
  <button class="ask" data-do="body"><b>からだの情報</b>${icon.next}</button>
  <button class="ask install" data-do="install"><b>ホーム画面に追加</b>${icon.next}</button>
  ${remote ? `<button class="ask" data-do="code"><span><b>引き継ぎコード</b>${saved ? '' : '<small>まだ控えていない。データが消えると戻れない</small>'}</span>${icon.next}</button><button class="ask" data-do="logout"><b>ログアウト</b>${icon.next}</button>` : ''}</div><button data-do="close">閉じる</button>`;

/** 通知の設定。使えない端末には、使えるようにする方法を出す */
export function pushHtml(v: AppView, mode: PushMode, ios: boolean): string {
  const end = '<button data-do="close">閉じる</button>';
  if (mode === 'none') return `<h2>通知</h2><p>${ios ? 'iPhone は、<b>ホーム画面に追加した版</b>で使えます。' : 'このブラウザでは使えません。'}</p>${ios ? '<button class="hot" data-do="install">ホーム画面に追加</button>' : ''}${end}`;
  if (mode === 'denied') return `<h2>通知</h2><p>端末の設定で止められています。設定アプリから、golehunter の通知を許可してね。</p>${end}`;
  if (mode === 'off') return `<h2>通知</h2><p>煽り、承認待ち、勝敗が、閉じていても届く。</p><button class="hot" data-do="push-on">オンにする</button>${end}`;
  return `<h2>通知</h2><div class="settings">${(Object.keys(CONFIG.push.kinds) as PushKind[]).map(k => { const on = !v.push.off.includes(k); return `<button class="ask" data-do="push-kind" data-value="${k}" data-id="${on ? '' : '1'}" aria-pressed="${on}"><b>${CONFIG.push.kinds[k]}</b><span class="now">${on ? 'オン' : 'オフ'}</span></button>`; }).join('')}</div><p class="hint">0時から7時までは鳴らしません。</p><button data-do="push-off">この端末の通知を切る</button>${end}`;
}
