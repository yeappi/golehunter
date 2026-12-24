// 討伐の入口。ここで1体選んでから中に入る
import type { AppView } from '../../app/view.js';
import { esc, sword } from '../html.js';
import { spriteSvg } from '../sprites.js';
import { badge, questState } from './shell.js';

/** 討伐中のモンスター */
export const questList = (v: AppView) => `<div class="quests">${v.groups.map(g => {
  const q = g.quest; if (!q) return '';
  const ap = g.members.find(m => m.id === v.me.id)!.ap, asleep = g.members.filter(m => !m.active).map(m => m.id === v.me.id ? 'じぶん' : esc(m.name));
  return `<button class="quest is-${q.status} ${q.menace ? 'menace' : ''}" data-do="enter" data-value="battle" data-id="${g.id}"
    aria-label="${esc(q.enemyName)}、${esc(g.name)}、${questState(g)}、HP ${q.hp} / ${q.maxHp}、のこりの力 ${ap}">${badge(g.unread.battle)}
    <span class="den">${spriteSvg(q.enemyId, 6)}</span>
    <b>${esc(q.enemyName)}</b><small>${esc(g.name)}</small>
    <span class="hp"><i style="width:${(100 * q.hp) / q.maxHp}%"></i></span>
    <span class="row"><span class="left">${questState(g)}</span>${sword(ap)}</span>
    <small>${asleep.length ? `寝てる: ${asleep.join('、')}` : '全員起きてる'}</small></button>`;
}).join('')}</div>`;
