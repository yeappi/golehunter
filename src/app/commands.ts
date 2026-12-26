import type { ItemKind, ReadId } from '../config.js';
import type { Item } from '../domain/items.js';
import type { RecordInput } from '../domain/records.js';
import type { Attack } from './world.js';

/** 利用者ができる操作の一覧。サーバーに移す時も、この形のまま送る */
export type Command = { id: string } & (
  | { type: 'profile.rename'; name: string }
  | { type: 'goal.set'; kg: number | null; text: string }
  | { type: 'body.set'; sex: 'm' | 'f'; cm: number; age: number; kg: number }
  | { type: 'plan.set'; kcal: number; sure: boolean }     // 今日の食べる量。sure は、少なすぎる量のチェックを入れたか
  | { type: 'plan.done'; done: boolean }
  | { type: 'group.create'; name: string }
  | { type: 'group.invite'; groupId: string }
  | { type: 'group.join'; code: string }
  | { type: 'group.leave'; groupId: string }
  | { type: 'vote.start'; groupId: string; to: string }   // 追放投票。始めた人は賛成に入る
  | { type: 'vote.agree'; voteId: string }
  | { type: 'record.add'; input: RecordInput }
  | { type: 'record.share'; recordId: string; shared: boolean }
  | { type: 'record.delete'; recordId: string }
  | { type: 'message.send'; groupId: string; text: string; to?: string; re?: string }
  | { type: 'message.react'; messageId: string; reaction: string }
  | { type: 'like.toggle'; recordId: string }
  | { type: 'member.poke'; groupId: string; to: string; line: number }
  | { type: 'quest.attack'; groupId: string }
  | { type: 'quest.bet'; groupId: string; go: boolean }   // 倍プッシュ。go が false なら今の威力で止める
  | { type: 'strong.approve'; strongId: string }
  | { type: 'quest.next'; groupId: string }
  | { type: 'gacha.draw' }
  | { type: 'item.merge'; grade: number; kind: ItemKind }
  | { type: 'item.use'; groupId: string; itemId: string }
  | { type: 'tab.read'; groupId: string; tab: ReadId }
  | { type: 'notice.read' }
  | { type: 'test.ap'; groupId: string; by: number }     // 動作確認用。最初に登録した人だけ
);
export type Result =
  | { type: 'done' }
  | { type: 'ap'; gained: number; drawn?: boolean; pillow?: number; expect?: number }   // drawn: この操作でカードを引いた。expect: そのカードの期待度。pillow: 枕元に置かれていた力
  | { type: 'group'; groupId: string }
  | { type: 'invite'; code: string }
  | { type: 'prize'; kind: ItemKind; item: Item } | { type: 'prize'; kind: 'seal'; enemyId: string }
  | { type: 'use'; ok: boolean }
  | { type: 'approve'; attack: Attack | null; hpBefore: number }   // attack: そろって発動した時の結果
  | { type: 'attack'; attack: Attack; more: Attack[]; hpBefore: number }   // more: 連チャンとリレーで続いた分。倍プッシュの時は、まだ当てていない
  | { type: 'bet'; die: number; now: number; attack: Attack | null; hpBefore: number };   // die: 勝負した時の目。attack: 終わって当てた（外した）結果

/** 利用者に見せてよい理由で断る */
export class Rejected extends Error {}
