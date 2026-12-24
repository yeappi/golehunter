import { ACTIVITY_LEVELS, CONFIG, EXERCISE_LEVELS } from '../config.js';

export type RecordInput =
  | { kind: 'meal'; text: string }
  | { kind: 'activity'; level: number }
  | { kind: 'exercise'; level: number; minutes: number | null }
  | { kind: 'weight'; kg: number };
export type RecordKind = RecordInput['kind'];
export const KIND_LABEL: Record<RecordKind, string> = { meal: '食事', activity: '動き', exercise: '運動', weight: '体重' };

/** 問題があれば理由を返す */
export function problemOf(r: RecordInput): string | null {
  const L = CONFIG.limits;
  switch (r.kind) {
    case 'meal':
      if (!r.text.trim()) return '食べたものを書いてね';
      return r.text.length > L.meal ? `${L.meal}文字までで書いてね` : null;
    case 'activity': return ACTIVITY_LEVELS[r.level] ? null : '選び直してね';
    case 'exercise':
      if (!EXERCISE_LEVELS[r.level]) return 'きつさを選んでね';
      return r.minutes !== null && !(r.minutes > 0 && r.minutes <= L.minutes) ? '分数を確かめてね' : null;
    case 'weight': return r.kg >= L.kgMin && r.kg <= L.kgMax ? null : `体重は${L.kgMin}〜${L.kgMax}で入力してね`;
  }
}

/** 仲間に見せてよい文章。実体重は決して含めない */
export function publicText(r: RecordInput, deltaKg: number | null): string {
  switch (r.kind) {
    case 'meal': return r.text;
    case 'activity': return ACTIVITY_LEVELS[r.level]!;
    case 'exercise': return `${EXERCISE_LEVELS[r.level]}${r.minutes ? ` ${r.minutes}分` : ''}`;
    case 'weight': return deltaKg === null ? '体重を測った' : `前回から ${formatDelta(deltaKg)}`;
  }
}
export const formatDelta = (d: number) => `${d > 0 ? '+' : d < 0 ? '−' : '±'}${Math.abs(d).toFixed(1)}kg`;
