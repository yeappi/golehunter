import { CONFIG } from '../config.js';
import type { ActionKind } from './records.js';

/** 同じ日の同じ行動は1回だけ付与する */
export function grantFor(granted: readonly string[], day: string, kind: ActionKind) {
  const key = `${day}:${kind}`;
  return granted.includes(key) ? { key, ap: 0 } : { key, ap: CONFIG.apPerAction[kind] };
}
