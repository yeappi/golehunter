// Vercel のサーバー側。ログインを確かめ、状態を読んで、ルールを通して、書き戻す
import { serve, type Request as Body } from '../src/app/online.js';
import { liveTopic, SUPABASE } from '../src/config.js';

declare const process: { env: Record<string, string | undefined> };
const secret = () => process.env.SUPABASE_SERVICE_ROLE_KEY;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

async function rpc(name: string, args: object): Promise<unknown> {
  const key = secret()!;
  const r = await fetch(`${SUPABASE.url}/rest/v1/rpc/${name}`, { method: 'POST', body: JSON.stringify(args),
    headers: { apikey: key, 'content-type': 'application/json', ...(key.startsWith('sb_') ? {} : { authorization: `Bearer ${key}` }) } });
  if (!r.ok) throw new Error(`${name} ${r.status}`);
  return r.json();
}
/** 「変わった」とだけ知らせる。中身は送らず、受け取った画面が自分の分を取りに来る。失敗しても保存は済んでいる */
async function tell(codes: string[], from: unknown): Promise<void> {
  try {
    const r = await fetch(`${SUPABASE.url}/realtime/v1/api/broadcast`, { method: 'POST', signal: AbortSignal.timeout(1500), headers: { apikey: secret()!, 'content-type': 'application/json' },
      body: JSON.stringify({ messages: codes.map(c => ({ topic: liveTopic(c), event: 'changed', payload: { from: typeof from === 'string' ? from.slice(0, 40) : '' } })) }) });
    if (!r.ok) console.error(`tell ${r.status}`);
  } catch (e) { console.error('tell', String(e)); }
}
/** 招待や引き継ぎのコードにも使うので、予想できない乱数にする */
const rng = () => crypto.getRandomValues(new Uint32Array(1))[0]! / 2 ** 32;
/** 鍵があって、匿名ログインが有効な時だけ、本物のサーバーとして動く */
export async function GET(): Promise<Response> {
  if (!secret()) return json({ online: false });
  try {
    const r = await fetch(`${SUPABASE.url}/auth/v1/settings`, { headers: { apikey: SUPABASE.key } });
    const s = await r.json() as { external?: { anonymous_users?: boolean } };
    return json({ online: !!s.external?.anonymous_users });
  } catch { return json({ online: false }); }
}
export async function POST(request: Request): Promise<Response> {
  if (!secret()) return json({ error: 'offline' }, 503);
  const auth = request.headers.get('authorization') ?? '';
  const who = await fetch(`${SUPABASE.url}/auth/v1/user`, { headers: { apikey: SUPABASE.key, authorization: auth } });
  if (who.status >= 500 || who.status === 429) return json({ error: 'busy' }, 503);
  if (!who.ok) return json({ error: 'login' }, 401);
  const userId = (await who.json() as { id: string }).id;
  const { v, tab, ...body } = await request.json() as Body & { v?: string; tab?: string };
  const now = process.env.VERCEL_GIT_COMMIT_SHA;
  if (now && v && v !== now) return json({ error: 'stale' }, 409);
  for (let i = 0; i < 5; i++) {                  // 同時に書いた時は、読み直してやり直す
    const saved = await rpc('golehunter_load', {}) as { version: number; world: never } | null;
    const out = serve(saved?.world ?? null, userId, body as Body, Date.now(), rng);
    if (!out.changed || await rpc('golehunter_save', { expected: saved?.version ?? 0, next: out.world })) {
      if (out.changed && out.tell.length) await tell(out.tell, tab);
      return json(out.answer);
    }
  }
  return json({ error: 'busy' }, 503);
}
