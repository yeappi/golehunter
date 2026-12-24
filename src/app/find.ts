// 状態の中を探す小さな関数。world.ts と subs.ts の両方から使う
import { emptyWallet, type Wallet } from '../domain/items.js';
import type { StoredRecord, World } from './world.js';

export const newId = (w: World, prefix: string) => `${prefix}${w.nextId++}`;
export const groupsOf = (w: World, userId: string) => w.members.filter(m => m.userId === userId).map(m => m.groupId);
/** その記録がグループに届いているか。参加する前の記録は、後から入ったグループには出さない */
export const reaches = (w: World, r: StoredRecord, groupId: string) =>
  r.shared && w.members.some(m => m.groupId === groupId && m.userId === r.userId && r.at >= m.joinedAt);
export const questOf = (w: World, groupId: string) => w.quests.filter(q => q.groupId === groupId).at(-1) ?? null;
export const walletOf = (w: World, userId: string): Wallet => w.wallets[userId] ?? emptyWallet();
