import { CONFIG } from '../config.js';

/** ゲーム内の日付（日本時間、午前4時切替） */
export function dayKey(now: number): string {
  return new Date(now + (9 - CONFIG.dayStartHour) * 3600_000).toISOString().slice(0, 10);
}
export function addDays(key: string, n: number): string {
  return new Date(Date.parse(key + 'T00:00:00Z') + n * 86400_000).toISOString().slice(0, 10);
}
export function diffDays(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / 86400_000);
}
