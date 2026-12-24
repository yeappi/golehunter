import type { State } from '../app/game.js';

const KEY = 'diet-quest-v1';

export function load(): State | null {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    return s && s.version === 1 ? (s as State) : null;
  } catch { return null; }
}
export function save(s: State): boolean {
  try { localStorage.setItem(KEY, JSON.stringify(s)); return true; } catch { return false; }
}
export function clear(): void {
  try { localStorage.removeItem(KEY); } catch { /* 保存できない環境 */ }
}
