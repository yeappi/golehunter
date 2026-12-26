import type { TaskId } from './cards.js';

/** done は目標の「できた」、low は間を空けずに記録した分 */
export type ApSource = TaskId | 'like' | 'goal' | 'done' | 'meal' | 'meal2' | 'meal3' | 'exercise' | 'exercise2' | 'exercise3' | 'low1' | 'low2' | 'low3';
/** 付与の鍵。同じ人・同じ日・同じ行動は1回だけ（回数や量では増えない） */
/** その日に何か記録したか。いいねだけでは「起きた」ことにしない */
export const isAwake = (grants: string[], userId: string, day: string) => grants.some(k => k.startsWith(`${userId}:${day}:`) && !k.endsWith(':like'));
export const grantKey = (userId: string, day: string, source: ApSource) => `${userId}:${day}:${source}`;
