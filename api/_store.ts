// サーバー側の共通部分。保存場所の読み書きと、「変わった」の知らせ（名前が _ で始まるファイルは、外から呼べない）
import { SUPABASE } from '../src/config.js';

declare const process: { env: Record<string, string | undefined> };
export const secret = () => process.env.SUPABASE_SERVICE_ROLE_KEY;
export const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

export async function rpc(name: string, args: object): Promise<unknown> {
  const key = secret()!;
  const r = await fetch(`${SUPABASE.url}/rest/v1/rpc/${name}`, { method: 'POST', body: JSON.stringify(args),
    headers: { apikey: key, 'content-type': 'application/json', ...(key.startsWith('sb_') ? {} : { authorization: `Bearer ${key}` }) } });
  if (!r.ok) throw new Error(`${name} ${r.status}`);
  return r.json();
}
/** 「変わった」とだけ知らせる。中身は送らず、受け取った側が自分の分を取りに来る。失敗しても保存は済んでいる */
export async function tell(topics: string[], from: unknown): Promise<void> {
  try {
    const r = await fetch(`${SUPABASE.url}/realtime/v1/api/broadcast`, { method: 'POST', signal: AbortSignal.timeout(1500), headers: { apikey: secret()!, 'content-type': 'application/json' },
      body: JSON.stringify({ messages: topics.map(topic => ({ topic, event: 'changed', payload: { from: typeof from === 'string' ? from.slice(0, 40) : '' } })) }) });
    if (!r.ok) console.error(`tell ${r.status}`);
  } catch (e) { console.error('tell', String(e)); }
}
/** 招待や引き継ぎのコードにも使うので、予想できない乱数にする */
export const rng = () => crypto.getRandomValues(new Uint32Array(1))[0]! / 2 ** 32;
/** 通知を送る側（LIFEBOOK）との合言葉。Vercel の環境変数に置く */
export const pushSecret = () => process.env.PUSH_SECRET;
/** 送る側だけが知っている、知らせの場所の名前 */
export async function pushTopic(): Promise<string> {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`golehunter-push:${pushSecret()}`));
  return `golehunter:push:${[...new Uint8Array(h)].map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 40)}`;
}
