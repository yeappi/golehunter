// サブクエスト。モンスターごとに1枚で、行を押すとすぐ達成できる場所へ飛ぶ
import type { AppView, GroupView, SubView } from '../../app/view.js';
import { CONFIG } from '../../config.js';
import { coin, esc, icon } from '../html.js';
import { spriteSvg } from '../sprites.js';

export function subName(g: GroupView, s: SubView): string {
  const who = g.sleeper ? g.sleeper.name : '仲間';
  switch (s.id) {
    case 'cheer': return `${who}を応援する`; case 'poke': return `${who}を煽る`;
    case 'like': return '仲間の記録にいいね'; case 'reply': return s.got === null && g.reply ? `${g.reply.from.name}の記録に一言返す` : '仲間の記録に一言返す';
    case 'say': return '今日の意気込みを書く'; case 'memo': return '食事か運動に一言を添える';
    case 'attack': return `モンスターを${s.need}回攻撃`; case 'useup': return '今日の力を使い切る';
    case 'all': return '全員が1回は記録する'; case 'hits': return `全員で${s.need}回攻撃`; case 'meals': return `全員で食事を${s.need}回記録`;
  }
}
export const coinRange = `${CONFIG.subs.coins[0]}〜${CONFIG.subs.coins[1]}`;
const rowHtml = (g: GroupView, s: SubView) => { const done = s.got !== null, name = esc(subName(g, s));
  const prize = s.team ? `${icon.ticket}${done ? '+1枚' : 'ガチャ券'}` : `${coin}${done ? `+${s.got}` : coinRange}`;
  return `<button class="sq ${done ? 'ok' : ''}" data-do="sub-go" data-value="${s.id}" data-id="${g.id}" ${done ? 'disabled' : ''}><i class="bx">${done ? icon.check : ''}</i><span class="sn"><span>${name}</span>${s.need > 1 && !done ? `<em>${s.now}/${s.need}${s.id === 'all' ? '人' : ''}</em>` : ''}</span><span class="rw">${prize}</span>${icon.next}</button>`; };
export const subsHtml = (v: AppView) => v.groups.filter(g => g.quest && g.subs.length).map(g =>
  `<section class="q sub"><header>${spriteSvg(g.quest!.enemyId, 2)}<b>${esc(g.quest!.enemyName)}</b><small>${esc(g.name)}</small></header>${g.subs.map(s => rowHtml(g, s)).join('')}</section>`).join('');
