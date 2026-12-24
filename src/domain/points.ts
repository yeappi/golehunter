import { CONFIG } from '../config.js';

export type ApSource = keyof typeof CONFIG.apPerAction;
/** 付与の鍵。同じ人・同じ日・同じ行動は1回だけ（回数や量では増えない） */
export const grantKey = (userId: string, day: string, source: ApSource) => `${userId}:${day}:${source}`;
