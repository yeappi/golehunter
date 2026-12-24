import type { ChatChannelId, ChannelId } from '../config.js';
import type { RecordInput } from '../domain/records.js';
import type { Attack } from './world.js';

/** 利用者ができる操作の一覧。サーバーに移す時も、この形のまま送る */
export type Command = { id: string } & (
  | { type: 'profile.rename'; name: string }
  | { type: 'group.create'; name: string }
  | { type: 'record.add'; input: RecordInput }
  | { type: 'record.share'; recordId: string; shared: boolean }
  | { type: 'record.delete'; recordId: string }
  | { type: 'message.send'; groupId: string; channel: ChatChannelId; text: string }
  | { type: 'message.react'; messageId: string; reaction: string }
  | { type: 'like.toggle'; groupId: string; recordId: string }
  | { type: 'quest.attack'; groupId: string }
  | { type: 'quest.next'; groupId: string }
  | { type: 'channel.read'; groupId: string; channel: ChannelId }
);
export type Result =
  | { type: 'done' }
  | { type: 'ap'; gained: number }
  | { type: 'group'; groupId: string }
  | { type: 'attack'; attack: Attack; hpBefore: number };

/** 利用者に見せてよい理由で断る */
export class Rejected extends Error {}
