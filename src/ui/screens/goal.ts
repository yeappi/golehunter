// 今日の目標のカード。朝は食べる量を決め、夜は「できた」を押す
import type { AppView } from '../../app/view.js';
import { CONFIG, type SlotId } from '../../config.js';
import { payOf, planName, posOf, riskOf, type Lines, type Risk } from '../../domain/goal.js';
import { formatDelta } from '../../domain/records.js';
import { esc, icon } from '../html.js';
import { bandHtml, freeBand } from './tasks.js';

const plates = (kcal: number) => (kcal / CONFIG.goal.meal).toFixed(1);
/** 量の言い方。大きく出すのは定食いくつ分かで、kcal は小さく */
export const amountHtml = (kcal: number, l: Lines) => `<b>${planName(kcal, l)}</b><em>定食 ${plates(kcal)}つ分</em><small>${kcal}kcal</small>`;
/** 線ごとの警告。文はここだけ直せばよい */
const WARN: Record<Risk, [string, string]> = {
  0: ['', ''],
  1: ['少なめ', '1か月続けると、体に負担が出てくる。'],
  2: ['危ない少なさ', '2週間続けるだけでも危ない。筋肉から落ちて、疲れが抜けなくなる。'],
  3: ['危険', '体が使う最低限より少ない。めまい、脱力、胆石、脈の乱れ。ごほうびも減っていく。'],
  4: ['ここから下は、医者がついてやる量', '自分だけでやると、脈が乱れて倒れることがある。ごほうびは出ない。'],
};
export function warnHtml(kcal: number, l: Lines): string {
  const r = riskOf(kcal, l), pay = Math.floor(payOf(kcal, l) * 100);
  return r ? `<p class="w${r}"><b>${WARN[r][0]}</b>${WARN[r][1]}${r > 2 ? `<span>ごほうび <strong>${pay}%</strong></span>` : ''}</p>` : '';
}
/** 今日はじめて開いた時のつまみの位置。昨日と同じなら1回押すだけ。危ない量は引き継がない */
export const firstKcal = (v: AppView) => { const p = v.plan!; return p.kcal ?? (p.last !== null && riskOf(p.last, p.lines) < 2 && p.last >= p.lines.low && p.last <= p.lines.high ? p.last : p.lines.mid); };

function diffHtml(v: AppView): string {
  const goal = v.goal?.kg ?? null, last = v.records.filter(r => r.input.kind === 'weight').at(-1);
  const rest = goal === null ? null : Math.round((v.body!.kg - goal) * 10) / 10;
  return `<div class="diff">${rest === null ? '<button class="chip" data-do="goal">目標の体重を決める</button>' : `<span>目標まで<b>${Math.abs(rest).toFixed(1)}</b>kg</span>`}${last?.deltaKg == null ? '' : `<span>前回から<b>${formatDelta(last.deltaKg).replace('kg', '')}</b>kg</span>`}</div>`;
}
/** edit: 決めた後に選び直している */
export function goalHtml(v: AppView, edit: boolean): string {
  const slot: SlotId = 'goal', c = v.cards.find(x => x.id === slot)!, p = v.plan;
  if (!p) return `<section class="q r2 goal-q"><button class="m setup" data-do="body"><i class="bx"></i><span class="n"><b>身長と体重を入れる</b><small>今日の目標が出せるようになる</small></span>${icon.next}</button>${bandHtml(slot, CONFIG.goal.expect, c.mark).replace('data-do="plan"', 'data-do="body"')}</section>`;
  const l = p.lines;
  if (p.kcal === null || edit) return `<section class="q r2 goal-q"><header><b>今日の目標</b>${diffHtml(v)}</header>
    <div class="amount" id="plan-amount"></div>
    <div class="dial"><i style="${bar(l)}"></i><input type="range" id="plan-slide" min="0" max="100" step="0.5" aria-label="今日の食べる量"></div>
    <div id="plan-warn" aria-live="polite"></div>
    <label class="sure" id="plan-sure-row"><input type="checkbox" id="plan-sure"><span>危ないのをわかった上で、もっと下げる</span></label>
    <button class="hot keep go" data-do="plan">${edit ? 'これに変える' : '今日はこれでいく'}</button>${c.expect === null ? freeBand(slot, '選び直しても報酬はそのまま') : bandHtml(slot, c.expect, c.mark)}</section>`;
  const eaten = Math.min(100, 100 * p.eaten / p.kcal), over = p.eaten > p.kcal, open = v.now >= p.doneFrom, risk = riskOf(p.kcal, l);
  const low = p.meals >= 3 && p.eaten <= l.none ? '<p class="w3"><b>食べた量がかなり少ない</b>ふらつき、動悸があれば、食べて休む。治まらなければ病院へ。</p>' : '';
  const foot = payOf(p.kcal, l) <= 0 ? '' : p.done === null ? open ? '<div class="two"><button class="hot keep" data-do="plan-done" data-value="1">できた</button><button class="keep" data-do="plan-done">できなかった</button></div>' : `<p class="later">夜${CONFIG.goal.doneHour - 12}時から「できた」${payOf(p.kcal, l) > 0 ? `で、今日の合計が<b>${Math.round(CONFIG.goal.top * payOf(p.kcal, l))}AP</b>まで届く` : ''}</p>`
    : `<p class="later">${p.done ? `できた！${p.add ? `<b>+${p.add}AP</b>` : ''}` : '今日はここまで。記録の分はそのまま'}</p>`;
  return `<section class="q goal-q set ${p.done ? 'cleared' : ''} ${risk > 2 ? 'risky' : ''}"><header><b>今日の目標</b>${diffHtml(v)}${p.done === null ? '<button class="chip" data-do="plan-edit">変える</button>' : ''}</header>
    <div class="amount">${amountHtml(p.kcal, l)}</div><div class="eaten ${over ? 'over' : ''}"><i style="width:${eaten}%"></i></div><p class="eaten-n">食べた分 ${plates(p.eaten)} / ${plates(p.kcal)}</p>
    ${warnHtml(p.kcal, l)}${low}${foot}</section>`;
}
/** 帯の色分け。左ほど赤い */
function bar(l: Lines): string {
  const at = (k: number) => `${Math.max(0, posOf(k, l)).toFixed(1)}%`;
  return `background:linear-gradient(90deg,#ff1f0f ${at(l.none)},#c2200f ${at(l.none)} ${at(l.stop)},#8a3218 ${at(l.stop)} ${at(l.check)},#6b5019 ${at(l.check)} ${at(l.warn)},#3a4a42 ${at(l.warn)})`;
}
/** 危険な量に決めようとした時に、画面いっぱいで止める */
export function dangerHtml(v: AppView, kcal: number): string {
  const l = v.plan!.lines, r = riskOf(kcal, l), pay = Math.floor(payOf(kcal, l) * 100), s = v.plan!.streak;
  return `<div class="danger"><h2>${r === 4 ? 'やめたほうがいい' : '本当に危ない'}</h2><p class="num">${kcal}<small>kcal</small></p>
    ${s ? `<p class="days"><b>${s}日続いてる。</b>もう止める所。</p>` : ''}
    <ul><li>筋肉と心臓が先にやせる</li><li>脈が乱れて、急に倒れることがある</li><li>胆石ができて、手術になることがある</li><li>集中できない、眠れない、イライラする</li></ul>
    <p class="now"><b>ふらつき、動悸、失神があれば、すぐ病院へ。</b></p>
    <p>${esc(r === 4 ? `${CONFIG.goal.none}kcal以下は、医者がついてやる量。` : '')}ごほうびは${pay ? `${pay}%に減る` : 'なし'}。</p></div>
    <button class="hot" data-do="plan-back">ふつうに戻す</button><button id="danger-go" data-do="plan-sure-go" disabled>それでも、この量にする</button>`;
}
export const bodyHtml = (v: AppView) => { const b = v.body, num = (id: string, name: string, unit: string, val: number | string | undefined, more = '') => `<label for="${id}">${name}</label><span class="unit"><input id="${id}" inputmode="decimal" autocomplete="off" value="${val ?? ''}" ${more}><small>${unit}</small></span>`;
  return `<h2>${b ? 'からだの情報' : 'まず、からだの情報'}</h2><form data-form="body" class="stack"><fieldset class="pick"><legend>性別（計算に使う）</legend><label><input type="radio" name="sex" value="m" ${b?.sex === 'm' ? 'checked' : ''}><span>男性</span></label><label><input type="radio" name="sex" value="f" ${b?.sex === 'f' ? 'checked' : ''}><span>女性</span></label></fieldset>
    ${num('b-cm', '身長', 'cm', b?.cm)}${num('b-kg', '体重', 'kg', b?.kg)}${num('b-age', '年齢', '歳', b?.age)}${num('b-goal', '目標の体重（あとでもOK）', 'kg', v.goal?.kg ?? '')}<button class="hot">決める</button></form><p class="hint">仲間には見えません。</p><button data-do="close">あとで</button>`; };
