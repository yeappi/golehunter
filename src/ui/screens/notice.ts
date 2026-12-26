import type { AppView, NoticeView } from '../../app/view.js';
import { dayKey } from '../../domain/day.js';
import { avatar, byDay, esc, icon, time } from '../html.js';
import { spriteSvg } from '../sprites.js';
import { turnText } from './battle.js';

const parts = (n: NoticeView): [face: string, title: string, text: string] => {
  if (n.kind === 'poke') return [avatar(n.from), `${esc(n.from.name)}に煽られた`, `「${esc(n.text)}」`];
  if (n.kind === 'mention') return [avatar(n.from), `${esc(n.from.name)}${n.reply ? 'から返事' : 'が応援してる'}`, esc(n.text)];
  if (n.kind === 'strong') { const s = n.strong, who = esc(n.from.name);
    return [avatar(n.from), s.status === 'fired' ? `${s.mine ? 'じぶん' : who}の承認攻撃が決まった` : s.status === 'missed' ? `${s.mine ? 'じぶん' : who}の承認攻撃が不発` : `${who}が承認攻撃を引いた`,
      s.status === 'fired' ? `${s.total}ダメージ` : s.status === 'missed' ? `${esc(n.waited)}の承認待ちだった` : s.todo ? `あと${s.left}人。承認しよう` : `承認ずみ。あと${s.left}人`]; }
  if (n.kind === 'heal') return [avatar(n.from), `${esc(n.from.name)}から 力 +${n.n}`, n.later ? '枕元に置いてある。今日のうちに記録すると受け取れる' : 'もう殴れる'];
  if (n.kind === 'gift') return [avatar(n.from), `${esc(n.from.name)}の置き土産`, '次の攻撃は、最低でも「強」'];
  if (n.kind === 'vote') return [avatar(n.from), n.vote.onMe ? 'あなたの追放投票が始まった' : `${esc(n.vote.target.name)}の追放投票`, `賛成 ${n.vote.yes} / ${n.vote.need}`];
  if (n.kind === 'kicked') return [`<span class="foe-face">${icon.people}</span>`, '追放された', 'チームの過半数が賛成した'];
  if (n.kind === 'team') return [`<span class="foe-face gold">${icon.ticket}</span>`, 'みんなのサブクエスト達成', 'ガチャ券を1枚もらった'];
  if (n.kind === 'expire') return [`<span class="foe-face gold">${icon.bag}</span>`, 'アイテムが今夜で消える', `${esc(n.text)}。使うか、合成しよう`];
  if (n.kind !== 'report') return [`${avatar(n.from)}<i>${n.kind === 'like' ? icon.heart : ''}</i>`, `${esc(n.from.name)}が${n.kind === 'like' ? 'いいね' : `「${esc(n.reaction)}」`}`, esc(n.text)];
  const r = n.report, face = `<span class="foe-face">${spriteSvg(r.enemyId, 2)}</span>`;
  return r.kind === 'day' ? [face, esc(r.enemyName), turnText(r)] : [face, `${esc(r.enemyName)}の${r.kind === 'won' ? '討伐成功' : '討伐失敗'}`, r.kind === 'won' ? 'みんなで倒した' : r.culprits.length ? `戦犯は${r.culprits.map(esc).join('と')}` : '時間切れ。溜めた力は消えた'];
};

/** ask: 通知をオンにしていない人に、入口を出す。since より後に届いたものを光らせる。押すと、その場所へ移る */
export const noticeBody = (v: AppView, since: number, ask = false) => `${ask ? '<div class="push-ask"><button class="ask" data-do="push"><b>閉じていても届くようにする</b>' + icon.next + '</button></div>' : ''}` + (v.notices.length ? `<div class="notices">${byDay(v.notices, n => dayKey(n.at), v.today, n => {
  const [face, title, text] = parts(n);
  return `<button class="notice ${n.at > since ? 'new' : ''} ${n.kind === 'report' ? `is-${n.report.kind}` : `is-${n.kind}`}" data-do="${n.kind === 'poke' || n.kind === 'mention' && !n.reply || n.kind === 'team' || n.kind === 'heal' && n.later ? 'record' : n.kind === 'report' || n.kind === 'expire' || n.kind === 'strong' || n.kind === 'heal' || n.kind === 'gift' || n.kind === 'kicked' ? 'enter' : 'talk'}" data-value="battle" data-id="${n.groupId}">
    <span class="face">${face}</span><span class="talk"><b>${title}</b><small>${text}</small><small class="where">${esc(n.groupName)}・${time(n.at)}</small></span></button>`;
})}</div>` : '<div class="empty"><p>まだ何も届いていません。いいねや敵の動きが、ここに届きます。</p></div>');
