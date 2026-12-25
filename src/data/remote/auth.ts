// 名前だけの登録。Supabase の匿名ログインを直接呼び、本人の印をこの端末に保存する
import { SUPABASE } from '../../config.js';

interface Session { access: string; refresh: string; until: number }
const KEY = 'golehunter-session';
const read = (): Session | null => { try { return JSON.parse(localStorage.getItem(KEY) ?? 'null'); } catch { return null; } };

/** 断られたら null。つながらないだけなら例外にして、登録が消えたものとして扱わない */
async function ask(path: string, body: object): Promise<Session | null> {
  const r = await fetch(`${SUPABASE.url}/auth/v1/${path}`, { method: 'POST', headers: { apikey: SUPABASE.key, 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(15_000) });
  if (r.status >= 500 || r.status === 429 || r.status === 408) throw new Error(`auth ${r.status}`);
  if (!r.ok) return null;
  const d = await r.json() as { access_token: string; refresh_token: string; expires_in: number };
  const s = { access: d.access_token, refresh: d.refresh_token, until: Date.now() + d.expires_in * 1000 };
  localStorage.setItem(KEY, JSON.stringify(s));
  return s;
}
export async function signUp(): Promise<void> { if (!await ask('signup', {})) throw new Error('signup'); }

/** 使えるトークン。期限が近いか renew なら取り直す。登録していなければ null */
export async function token(renew = false): Promise<string | null> {
  const old = read(); if (!old) return null;
  if (!renew && old.until - Date.now() > 60_000) return old.access;
  const refresh = async () => {
    const s = read(); if (!s) return null;
    if (s.access !== old.access) return s.access;      // 待っている間に、別のタブが取り直していた
    const next = await ask('token?grant_type=refresh_token', { refresh_token: s.refresh });
    if (!next) localStorage.removeItem(KEY);
    return next?.access ?? null;
  };
  return navigator.locks ? navigator.locks.request(KEY, refresh) : refresh();
}
export function logout() { localStorage.removeItem(KEY); location.reload(); }
