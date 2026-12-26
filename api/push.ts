// LIFEBOOK が呼ぶ窓口。今送る通知を渡す。渡した分は送ったことにするので、同じ物は2度渡さない
import { dropSubs, nextLook, pushOf, pushTurn } from '../src/app/push.js';
import { advance, emptyWorld, upgrade, type World } from '../src/app/world.js';
import { same } from '../src/app/online.js';
import { SUPABASE } from '../src/config.js';
import { json, pushSecret, pushTopic, rng, rpc, secret } from './_store.js';

export async function POST(request: Request): Promise<Response> {
  const want = pushSecret(); if (!want || !secret()) return json({ error: 'offline' }, 503);
  const hash = async (s: string) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
  const [a, b] = await Promise.all([hash(request.headers.get('authorization') ?? ''), hash(`Bearer ${want}`)]);
  if (a.reduce((x, n, i) => x | (n ^ b[i]!), 0)) return json({ error: 'secret' }, 401);
  const body = await request.json() as { key?: unknown; gone?: unknown };
  for (let i = 0; i < 5; i++) {
    const saved = await rpc('golehunter_load', {}) as { version: number; world: World } | null, now = Date.now();
    if (!saved) return json({ out: [], next: nextLook(now) });
    const w = upgrade(structuredClone(saved.world)), at = Math.max(now, w.advancedAt), p = pushOf(w);
    advance(w, at, rng);
    if (typeof body.key === 'string' && /^[\w-]{80,100}$/.test(body.key)) p.key = body.key;
    if (Array.isArray(body.gone)) { const gone = new Set(body.gone); dropSubs(w, x => gone.has(x.sub.endpoint)); }   // もう使われていない端末
    const out = pushTurn(w, at);
    if (same({ ...saved.world, advancedAt: 0 }, { ...w, advancedAt: 0 }) || await rpc('golehunter_save', { expected: saved.version, next: w }))
      return json({ out, next: nextLook(now), live: { url: SUPABASE.url, key: SUPABASE.key, topic: await pushTopic() } });
  }
  return json({ error: 'busy' }, 503);
}
