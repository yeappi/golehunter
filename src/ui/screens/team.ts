// チームの入口と、そこから開くメンバー・これまでの戦い
import type { AppView, GroupView } from '../../app/view.js';
import { PAGES, type PageId } from '../../config.js';
import { dayKey } from '../../domain/day.js';
import { KIND_LABEL } from '../../domain/records.js';
import { avatar, dayLabel, esc, icon, sword, time } from '../html.js';
import { spriteSvg } from '../sprites.js';
import { reportHtml } from './battle.js';
import { badge, questState, sleepersHtml } from './shell.js';

const ICON: Record<PageId, string> = { talk: icon.chat, log: icon.log, members: icon.people, history: icon.stats };

export function teamBody(v: AppView, g: GroupView, canInvite = false): string {
  const name = (id: string) => id === v.me.id ? 'じぶん' : g.members.find(m => m.id === id)?.name ?? '退出した人';
  const when = (at: number) => dayKey(at) === v.today ? time(at) : dayLabel(dayKey(at), v.today);
  const said = g.messages.at(-1), did = g.feed.at(-1), c = v.career.groups.find(x => x.id === g.id)!, q = g.quest;
  const item = (page: PageId, text: string, side = '') => `<button class="item is-${page}" data-do="page" data-value="${page}"><span class="mark">${ICON[page]}</span>
    <span class="talk"><b>${PAGES[page]}</b><small>${text}</small></span><span class="side">${side}</span></button>`;
  return `<div class="home">${q ? `<button class="target ${q.menace ? 'menace' : ''}" data-do="enter" data-value="battle" data-id="${g.id}" aria-label="討伐へ。${esc(q.enemyName)}、残りHP ${Math.ceil(100 * q.hp / q.maxHp)}%">
      ${spriteSvg(q.enemyId, 4)}<span><span class="row"><b>${esc(q.enemyName)}</b><small class="left">${questState(g)}</small></span><span class="hp"><i style="width:${(100 * q.hp) / q.maxHp}%"></i></span>
      <span class="row end">${sword(g.members.find(m => m.id === v.me.id)!.ap)}</span></span></button>` : ''}
    ${sleepersHtml(g, v.me.id)}
    <div class="items">${item('talk', said ? `${esc(name(said.userId))}: ${esc(said.text)}` : 'まだ誰も話していません', `${said ? `<time>${when(said.at)}</time>` : ''}${badge(g.unread.chat)}`)}
      ${item('log', did ? `${esc(name(did.userId))}: ${KIND_LABEL[did.kind]} ${esc(did.text)}` : 'まだ記録がありません', `${did ? `<time>${when(did.at)}</time>` : ''}${badge(0, g.unread.moved)}`)}
      ${item('members', `${g.members.length}人、今日うごいたのは${g.members.filter(m => m.active).length}人`)}
      ${item('history', c.won + c.lost ? `${c.won}勝 ${c.lost}敗` : 'まだ決着はありません')}</div>${canInvite ? '<button class="hot invite" data-do="invite">仲間を呼ぶ</button>' : ''}</div>`;
}

/** 自分の欄は抜けるボタン、仲間の欄は追放投票 */
function kickHtml(v: AppView, g: GroupView, id: string): string {
  if (id === v.me.id) return '<button class="kick" data-do="leave">チームを抜ける</button>';
  const open = g.votes.find(x => x.to === id && x.status === 'open');
  return !open ? `<button class="kick" data-do="vote" data-id="${id}">追放投票</button>` : open.todo ? `<button class="kick on" data-do="vote-agree" data-id="${open.id}">追放に賛成（${open.yes} / ${open.need}）</button>`
    : `<p class="kick on">追放投票中　賛成 ${open.yes} / ${open.need}</p>`;
}
export const membersBody = (v: AppView, g: GroupView) => `<div class="people">${[...g.members].sort((a, b) => Number(a.active) - Number(b.active) || b.damageAll - a.damageAll).map(m => `<section>
  <div class="top">${avatar(m, m.active ? '' : 'zzz')}<span><b>${esc(m.name)}</b><small class="${m.active ? 'up' : ''}">${m.active ? '今日は起きてる' : '今日はまだ寝てる'}${m.plan ? `・${m.plan.name}${m.plan.done ? '、できた！' : ''}` : ''}</small></span>
    ${m.active ? '' : m.id === v.me.id ? '<button class="hot" data-do="record">記録する</button>' : `<button class="hot" data-do="poke" data-id="${m.id}">煽る</button>`}</div>
  <div class="facts"><div><b>${m.damageQuest}</b><small>今回</small></div><div><b>${m.damageAll}</b><small>通算</small></div><div><b>${m.mvp}</b><small>MVP</small></div><div class="${m.guilty ? 'bad' : ''}"><b>${m.guilty}</b><small>戦犯</small></div></div>${kickHtml(v, g, m.id)}</section>`).join('')}</div>`;

export function historyBody(v: AppView, g: GroupView): string {
  const c = v.career.groups.find(x => x.id === g.id)!, list = g.reports.filter(r => r.kind !== 'day').reverse().slice(0, 15);
  return `<div class="history"><p class="score"><b>${c.won}</b>勝 <b>${c.lost}</b>敗</p>${list.length ? list.map(r => `<article><header>${spriteSvg(r.enemyId, 2)}<b>${esc(r.enemyName)}</b><time>${dayLabel(r.day, v.today)}</time></header>${reportHtml(g, r, v.today)}</article>`).join('')
    : '<p class="hint">決着がつくと、ここに残ります</p>'}</div>`;
}
