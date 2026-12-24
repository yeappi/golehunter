import { CONFIG } from '../config.js';

export const DAY_MS = 86400_000;
const SHIFT = (9 - CONFIG.dayStartHour) * 3600_000;

/** ゲーム内の日付（日本時間、午前4時切替） */
export const dayKey = (now: number): string => new Date(now + SHIFT).toISOString().slice(0, 10);
/** その日が始まる時刻 */
export const dayStart = (key: string): number => Date.parse(key + 'T00:00:00Z') - SHIFT;
export const addDays = (key: string, n: number): string => new Date(Date.parse(key + 'T00:00:00Z') + n * DAY_MS).toISOString().slice(0, 10);
export const diffDays = (from: string, to: string): number => Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS);
