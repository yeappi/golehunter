import type { ReadId } from '../config.js';
import type { RecordInput } from '../domain/records.js';
import type { Attack } from './world.js';

/** 利用者ができる操作の一覧。サーバーに移す時も、この形のまま送る */
export type Command = { id: string } & (
  | { type: 'profile.rename'; name: string }
  | { type: 'goal.set'; kg: number | null; text: string }
  | { type: 'group.create'; name: string }
  | { type: 'record.add'; input: RecordInput }
  | { type: 'record.share'; recordId: string; shared: boolean }
  | { type: 'record.delete'; recordId: string }
  | { type: 'message.send'; groupId: string; text: string }
  | { type: 'message.react'; messageId: string; reaction: string }
  | { type: 'like.toggle'; recordId: string }
  | { type: 'member.poke'; groupId: string; to: string; line: number }
  | { type: 'quest.attack'; groupId: string }
  | { type: 'quest.next'; groupId: string }
  | { type: 'tab.read'; groupId: string; tab: ReadId }
  | { type: 'notice.read' }
);
export type Result =
  | { type: 'done' }
  | { type: 'ap'; gained: number; drawn?: boolean }   // drawn: この操作でカードを引いた
  | { type: 'group'; groupId: string }
  | { type: 'attack'; attack: Attack; hpBefore: number };

/** 利用者に見せてよい理由で断る */
export class Rejected extends Error {}
