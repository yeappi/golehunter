// 討伐とチャットの入口。ここで1つ選んでから中に入る
import type { AppView } from '../../app/view.js';
import { CONFIG } from '../../config.js';
import { dayKey } from '../../domain/day.js';
import { dayLabel, esc, icon, sword, time } from '../html.js';
import { spriteSvg } from '../sprites.js';
import { badge, questState } from './shell.js';

/** 討伐中のモンスター */
export const questList = (v: AppView) => `<div class="quests">${v.groups.map(g => {
  const q = g.quest; if (!q) return '';
  const ap = g.members.find(m => m.id === v.me.id)!.ap, moved = g.members.filter(m => m.active).length;
  return `<button class="quest is-${q.status} ${q.menace ? 'menace' : ''}" data-do="enter" data-value="battle" data-id="${g.id}"
    aria-label="${esc(q.enemyName)}、${esc(g.name)}、${questState(g)}、HP ${q.hp} / ${q.maxHp}、のこりの力 ${ap}">${badge(g.unread.battle)}
    <span class="den">${spriteSvg(q.enemyId, 6)}</span>
    <b>${esc(q.enemyName)}</b><small>${esc(g.name)}</small>
    <span class="hp"><i style="width:${(100 * q.hp) / q.maxHp}%"></i></span>
    <span class="row"><span class="left">${questState(g)}</span>${sword(ap)}</span>
    <small>今日うごいた ${moved} / ${g.members.length}人</small></button>`;
}).join('')}</div>`;

/** トークルーム */
export const roomList = (v: AppView) => `<div class="rooms">${v.groups.map(g => {
  const m = g.messages.at(-1), who = m && (m.userId === v.me.id ? 'じぶん' : g.members.find(x => x.id === m.userId)?.name ?? '退出した人');
  const day = m && dayKey(m.at);
  return `<button class="room" data-do="enter" data-value="chat" data-id="${g.id}"><span class="crest">${esc([...g.name][0]!)}</span>
    <span class="talk"><b>${esc(g.name)}</b><small>${m ? `${esc(who!)}: ${esc(m.text)}` : 'まだ誰も話していません'}</small></span>
    <span class="side">${m ? `<time>${day === v.today ? time(m.at) : dayLabel(day!, v.today)}</time>` : ''}${badge(g.unread.chat)}</span></button>`;
}).join('')}${v.groups.length < CONFIG.groupSlots ? `<button class="room add" data-do="new-group"><span class="crest">${icon.plus}</span><b>グループを作る</b></button>` : ''}</div>`;
