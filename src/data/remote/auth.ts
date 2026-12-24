// Google ログイン（PKCE）。ライブラリを使わず、Supabase の認証APIを直接呼ぶ
import { SUPABASE } from '../../config.js';

interface Session { access: string; refresh: string; until: number }
const KEY = 'golehunter-session', VERIFIER = 'golehunter-verifier';
const read = (): Session | null => { try { return JSON.parse(localStorage.getItem(KEY) ?? 'null'); } catch { return null; } };
const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

export async function login(): Promise<void> {
  const verifier = b64(crypto.getRandomValues(new Uint8Array(48)));
  localStorage.setItem(VERIFIER, verifier);
  const challenge = b64(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
  const q = new URLSearchParams({ provider: 'google', redirect_to: `${location.origin}/`, code_challenge: challenge, code_challenge_method: 's256' });
  location.assign(`${SUPABASE.url}/auth/v1/authorize?${q}`);
}
async function grant(type: 'pkce' | 'refresh_token', body: object): Promise<Session | null> {
  const r = await fetch(`${SUPABASE.url}/auth/v1/token?grant_type=${type}`, { method: 'POST', headers: { apikey: SUPABASE.key, 'content-type': 'application/json' }, body: JSON.stringify(body) });
  if (!r.ok) { if (r.status < 500) localStorage.removeItem(KEY); return null; }
  const d = await r.json() as { access_token: string; refresh_token: string; expires_in: number };
  const s = { access: d.access_token, refresh: d.refresh_token, until: Date.now() + d.expires_in * 1000 };
  localStorage.setItem(KEY, JSON.stringify(s));
  return s;
}
/** Google から戻ってきた時の ?code= を、ログインに換える */
export async function finishLogin(): Promise<void> {
  const url = new URL(location.href), code = url.searchParams.get('code'), verifier = localStorage.getItem(VERIFIER);
  if (!code || !verifier) return;
  await grant('pkce', { auth_code: code, code_verifier: verifier });
  localStorage.removeItem(VERIFIER); url.searchParams.delete('code');
  history.replaceState(history.state, '', url);
}
/** 使えるトークン。期限が近ければ取り直す。ログインしていなければ null */
export async function token(): Promise<string | null> {
  let s = read(); if (!s) return null;
  if (s.until - Date.now() < 60_000) s = await grant('refresh_token', { refresh_token: s.refresh });
  return s?.access ?? null;
}
export function logout() { localStorage.removeItem(KEY); location.reload(); }
