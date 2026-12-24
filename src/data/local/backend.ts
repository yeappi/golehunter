import { Rejected, type Command } from '../../app/commands.js';
import { viewFor, type AppView } from '../../app/view.js';
import { advance, apply, emptyWorld, upgrade, type World } from '../../app/world.js';
import { DAY_MS, dayKey, dayStart } from '../../domain/day.js';
import type { Rng } from '../../domain/rng.js';
import type { Backend, Reply, TestTools } from '../backend.js';
import { MATES, runMates } from './mates.js';

const KEY = 'golehunter-v2';
const ME = 'me';
interface Saved { world: World; offsetDays: number }
export interface Storage { getItem(k: string): string | null; setItem(k: string, v: string): void }

export function seedWorld(now: number, rng: Rng): World {
  const start = dayStart(dayKey(now));
  const w = emptyWorld(start - DAY_MS / 2);   // 前日の昼から始め、会話と記録が少しある状態にする
  const day = dayKey(w.advancedAt);
  w.users = [{ id: ME, name: 'じぶん', color: '#b8322a' }, ...MATES.map(({ id, name, color }) => ({ id, name, color }))];
  w.groups = [{ id: 'night', name: '深夜の四人組', createdDay: day }, { id: 'work', name: '会社の有志', createdDay: day }];
  w.members = [[ 'night', ME, 'ken', 'mio', 'riku' ], [ 'work', ME, 'sato' ]].flatMap(([groupId, ...ids]) => ids.map(userId => ({ groupId: groupId!, userId, ap: 0, joinedAt: userId === ME ? start : 0 })));
  const mates = (x: World, a: number, b: number) => runMates(x, a, b, rng);
  advance(w, start, rng, mates);
  for (const m of w.members) m.ap = 0;
  advance(w, now, rng, mates);
  for (const g of w.groups) w.reads[`${ME}:${g.id}:chat`] = start;
  w.reads[`${ME}::notice`] = start;
  return w;
}

/** ブラウザ内だけで動く仮のサーバー。抽選も権限も端末内なので、本番では使わない */
export class LocalBackend implements Backend, TestTools {
  private memory: Saved | null = null;
  private listeners = new Set<(v: AppView) => void>();
  isNew = false;
  persistent = true;

  constructor(private storage: Storage | null, private rng: Rng = Math.random, private clock: () => number = Date.now) {}

  /** 毎回保存先から読み直すので、別のタブの変更を上書きしない */
  private read(): Saved {
    try {
      const s = JSON.parse(this.storage?.getItem(KEY) ?? 'null') as Saved | null;
      if (s?.world?.version === 2) { upgrade(s.world); return s; }
    } catch { /* 壊れていたら作り直す */ }
    if (this.memory) return this.memory;
    this.isNew = true;
    return { world: seedWorld(this.clock(), this.rng), offsetDays: 0 };
  }
  private write(s: Saved) {
    this.memory = s;
    try { if (!this.storage) throw 0; this.storage.setItem(KEY, JSON.stringify(s)); this.persistent = true; } catch { this.persistent = false; }
  }
  private open() {
    const s = this.read(), now = Math.max(this.clock() + s.offsetDays * DAY_MS, s.world.advancedAt);
    advance(s.world, now, this.rng, (w, a, b) => runMates(w, a, b, this.rng));
    this.write(s);
    return { s, now };
  }
  async view() { const { s, now } = this.open(); return viewFor(s.world, ME, now); }

  async send(cmd: Command): Promise<Reply> {
    const { s, now } = this.open();
    const draft = structuredClone(s.world);   // 途中で断られたら丸ごと捨てる
    try {
      const result = apply(draft, ME, cmd, now, this.rng);
      this.write({ ...s, world: draft });
      return { ok: true, result, view: viewFor(draft, ME, now) };
    } catch (e) {
      if (!(e instanceof Rejected)) throw e;
      return { ok: false, reason: e.message, view: viewFor(s.world, ME, now) };
    }
  }
  subscribe(fn: (v: AppView) => void) {
    this.listeners.add(fn);
    const timer = setInterval(async () => { const v = await this.view(); this.listeners.forEach(l => l(v)); }, 20_000);
    return () => { clearInterval(timer); this.listeners.delete(fn); };
  }
  async skipDay() { const s = this.open().s; this.write({ ...s, offsetDays: s.offsetDays + 1 }); return this.view(); }
  async reset() { this.write({ world: seedWorld(this.clock(), this.rng), offsetDays: 0 }); return this.view(); }
}
