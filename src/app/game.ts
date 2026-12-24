import { CONFIG } from '../config.js';
import { dayKey } from '../domain/day.js';
import { grantFor } from '../domain/points.js';
import { attack, newQuest, settle, type Attack, type DayEvent, type Quest } from '../domain/quest.js';
import type { ActionKind, HealthRecord } from '../domain/records.js';
import type { Rng } from '../domain/rng.js';

export interface State {
  version: 1;
  ap: number;
  records: HealthRecord[];
  granted: string[];
  quest: Quest;
  unseen: DayEvent[];      // まだ画面で見せていない日締め結果
  history: DayEvent[];
  wins: number;
  losses: number;
  nextId: number;
  dayOffset: number;       // テスト用の日付送り
}

export const todayOf = (s: State, now: number) => dayKey(now + s.dayOffset * 86400_000);

export function createState(now: number, rng: Rng): State {
  return { version: 1, ap: 0, records: [], granted: [], quest: newQuest(dayKey(now), rng),
    unseen: [], history: [], wins: 0, losses: 0, nextId: 1, dayOffset: 0 };
}

/** どの操作の前にも呼ぶ */
export function advance(s: State, now: number, rng: Rng): State {
  const { quest, events } = settle(s.quest, todayOf(s, now), rng);
  const lost = s.quest.status === 'active' && quest.status === 'lost';
  return { ...s, quest, losses: s.losses + (lost ? 1 : 0), ap: lost ? 0 : s.ap,
    unseen: [...s.unseen, ...events], history: [...s.history, ...events].slice(-30) };
}

export function addRecord(s: State, now: number, kind: ActionKind, text: string, kg?: number) {
  const day = todayOf(s, now);
  const grant = grantFor(s.granted, day, kind);
  const record: HealthRecord = { id: s.nextId, kind, day, text, ...(kg === undefined ? {} : { kg }) };
  return {
    gained: grant.ap,
    state: { ...s, nextId: s.nextId + 1, ap: s.ap + grant.ap, records: [...s.records, record],
      granted: grant.ap ? [...s.granted, grant.key] : s.granted } as State,
  };
}

export function doAttack(s: State, now: number, rng: Rng): { state: State; result: Attack } | null {
  if (s.quest.status !== 'active' || s.ap < CONFIG.attackCost) return null;
  const { quest, result } = attack(s.quest, todayOf(s, now), rng);
  const won = quest.status === 'won';
  return { result, state: { ...s, quest, wins: s.wins + (won ? 1 : 0), ap: won ? 0 : s.ap - CONFIG.attackCost } };
}

export function nextQuest(s: State, now: number, rng: Rng): State {
  if (s.quest.status === 'active') return s;
  return { ...s, quest: newQuest(todayOf(s, now), rng), unseen: [] };
}
