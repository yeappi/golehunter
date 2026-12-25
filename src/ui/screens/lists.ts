// 討伐の入口。クエストボードから1枚選んで中に入る
import type { AppView } from '../../app/view.js';
import { avatar, dayLabel, esc, sword } from '../html.js';
import { spriteSvg } from '../sprites.js';
import { badge, questState } from './shell.js';

const FACES = 5;
const stamp = (status: string) => status === 'won' ? '<i class="stamp won">討伐</i>' : status === 'lost' ? '<i class="stamp">失敗</i>' : '';

/** canInvite: 1人のチームに、仲間募集の貼り紙を出す */
export function questList(v: AppView, canInvite: boolean): string {
  const cards = v.groups.map(g => {
    const q = g.quest; if (!q) return '';
    const ap = g.members.find(m => m.id === v.me.id)!.ap, left = Math.ceil((100 * q.hp) / q.maxHp), asleep = g.members.filter(m => !m.active).map(m => m.name);
    const shown = g.members.length > FACES ? g.members.slice(0, FACES - 1) : g.members;
    return `<button class="quest is-${q.status} ${q.menace ? 'menace' : ''}" data-do="enter" data-value="battle" data-id="${g.id}"
      aria-label="${esc(q.enemyName)}、${esc(g.name)}、${questState(g)}、残りHP ${left}%、のこりの力 ${ap}、${asleep.length ? `まだの人 ${esc(asleep.join('、'))}` : '全員起きてる'}">
      <span class="paper"><span class="row"><b>${esc(q.enemyName)}</b><small class="left">${q.status === 'active' ? questState(g) : ''}</small></span><small class="team-name">${esc(g.name)}</small>
      <span class="mid"><span class="foe-pic">${spriteSvg(q.enemyId, 3)}<small class="stars">${'★'.repeat(q.stars)}</small></span>
        <span class="info"><small>HP <b>${left}%</b></small><span class="hp"><i style="width:${left}%"></i></span>${sword(ap)}</span></span>
      <span class="party">${shown.map(m => avatar(m, m.active ? '' : 'zzz')).join('')}${g.members.length > shown.length ? `<small>+${g.members.length - shown.length}</small>` : ''}</span>${stamp(q.status)}</span>
      ${badge(g.unread.battle)}</button>`;
  }).join('');
  const recruit = !canInvite ? '' : v.groups.filter(g => g.members.length === 1).map(g => `<button class="quest recruit" data-do="invite" data-id="${g.id}"><span class="paper"><b class="big">仲間募集</b><small class="team-name">${esc(g.name)}</small>
      <span class="crew">${['#2f8f83', '#c8862c', '#6b5fb5'].map(c => spriteSvg('hero', 2, c)).join('')}</span><span class="call">呼ぶ</span></span></button>`).join('');
  const now = new Set(v.groups.map(g => g.quest?.id));   // 上のカードに出ている戦いは重ねて出さない
  const past = v.career.results.filter(r => !now.has(r.questId)).slice(0, 9).map(r => {
    const who = r.kind === 'won' ? (r.mvps.length ? `MVP ${r.mvps.join('・')}` : '') : r.culprits.length ? `戦犯 ${r.culprits.join('・')}` : r.slept ? '戦犯なし' : '';
    return `<button class="old" data-do="report" data-id="${r.id}" data-value="${r.groupId}"><span class="paper">${spriteSvg(r.enemyId, 2)}<b>${esc(r.enemyName)}</b><small>${esc(who)}</small><small class="when">${esc(r.groupName)}・${dayLabel(r.day, v.today)}</small>${stamp(r.kind)}</span></button>`;
  }).join('');
  return `<div class="board">${cards ? `<div class="quests">${cards}${recruit}</div>` : '<div class="empty"><p>チームに入っていません</p><button class="hot" data-do="new-group">チームを作る</button></div>'}${past ? `<h2>終わった戦い</h2><div class="olds">${past}</div>` : ''}</div>`;
}
