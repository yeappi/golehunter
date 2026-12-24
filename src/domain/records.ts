import { ACTIVITY_LEVELS, CONFIG, EXERCISE_LEVELS, MEAL_SIZES } from '../config.js';

export type RecordInput =
  | { kind: 'meal'; text: string; size?: number | null }   // size は MEAL_SIZES の番号。食べてない時と昔の記録にはない
  | { kind: 'activity'; level: number }
  | { kind: 'exercise'; level: number; minutes: number | null; text?: string }
  | { kind: 'weight'; kg: number };
export type RecordKind = RecordInput['kind'];
export const KIND_LABEL: Record<RecordKind, string> = { meal: '食事', activity: '動き', exercise: '運動', weight: '体重' };

/** 問題があれば理由を返す */
export function problemOf(r: RecordInput): string | null {
  const L = CONFIG.limits;
  switch (r.kind) {
    case 'meal':
      if (r.size != null && !MEAL_SIZES[r.size]) return '選び直してね';
      if (r.size == null && !r.text.trim()) return '食べた量を選んでね';
      return r.text.length > L.meal ? `${L.meal}文字までで書いてね` : null;
    case 'activity': return ACTIVITY_LEVELS[r.level] ? null : '選び直してね';
    case 'exercise':
      if (!EXERCISE_LEVELS[r.level]) return 'きつさを選んでね';
      if ((r.text ?? '').length > L.memo) return `${L.memo}文字までで書いてね`;
      return r.minutes !== null && !(r.minutes > 0 && r.minutes <= L.minutes) ? '分数を確かめてね' : null;
    case 'weight': return r.kg >= L.kgMin && r.kg <= L.kgMax ? null : `体重は${L.kgMin}〜${L.kgMax}で入力してね`;
  }
}

/** 仲間に見せてよい文章。実体重は決して含めない */
export function publicText(r: RecordInput, deltaKg: number | null): string {
  switch (r.kind) {
    case 'meal': { const s = r.size == null ? null : MEAL_SIZES[r.size]!; return !s ? r.text : r.text ? `${r.text}（${s[0]}）` : `${s[0]}（${s[1]}くらい）`; }
    case 'activity': return ACTIVITY_LEVELS[r.level]!;
    case 'exercise': return `${EXERCISE_LEVELS[r.level]}${r.minutes ? ` ${r.minutes}分` : ''}${r.text ? `・${r.text}` : ''}`;
    case 'weight': return deltaKg === null ? '体重を測った' : `前回から ${formatDelta(deltaKg)}`;
  }
}
/** 一言を添えた記録か */
export const hasMemo = (r: RecordInput) => r.kind === 'meal' ? r.size != null && !!r.text.trim() : r.kind === 'exercise' && !!r.text?.trim();
export const formatDelta = (d: number) => `${d > 0 ? '+' : d < 0 ? '−' : '±'}${Math.abs(d).toFixed(1)}kg`;
