// 起動。本物のサーバーが使えれば名前を決めて登録、まだなら今までどおりブラウザの中だけで動かす
import { CONFIG } from '../config.js';
import type { AccountTools, Backend, TestTools } from '../data/backend.js';
import { LocalBackend } from '../data/local/backend.js';
import { signUp, token } from '../data/remote/auth.js';
import { RemoteBackend } from '../data/remote/backend.js';

const ONLINE = 'golehunter-online', JOIN = 'golehunter-join';
export interface Started { backend: Backend & Partial<TestTools & AccountTools>; remote: boolean; joined: string | null; version: string }
export const versionNow = async (): Promise<string> => { try { return ((await (await fetch('version.json', { cache: 'no-store' })).json()) as { v: string }).v; } catch { return ''; } };

/** 名前決めと引き継ぎの画面。先に進むまで、アプリは出さない */
function screen(html: string) {
  let el = document.getElementById('welcome');
  if (!el) { el = document.createElement('div'); el.id = 'welcome'; document.body.append(el); }
  el.innerHTML = `<div><h1>golehunter</h1>${html}</div>`;
  return el;
}
const retry = () => { screen('<p>つながりません</p><button class="hot" id="again">もう一度</button>').querySelector('#again')!.addEventListener('click', () => location.reload()); return new Promise<never>(() => {}); };
const isOnline = async (): Promise<boolean> => {
  try {
    const r = await fetch('/api/command', { signal: AbortSignal.timeout(6000) });
    const on = r.ok && ((await r.json()) as { online: boolean }).online === true;
    if (on) localStorage.setItem(ONLINE, '1'); else if (r.ok) localStorage.removeItem(ONLINE);
    if (!r.ok) throw new Error('server');
    return on;
  } catch {
    if (localStorage.getItem(ONLINE)) return retry();      // 一度つないだ人を、仮の仲間の画面に戻さない
    return false;
  }
};

/** 登録するまで待つ。引き継いだ時は true */
function enroll(backend: RemoteBackend, invite: () => string | null, dropInvite: () => void): Promise<boolean> {
  return new Promise(done => {
    const show = (moving: boolean) => {
      const go = () => moving ? '引き継ぐ' : invite() ? '仲間に加わる' : 'はじめる';
      const el = screen(`<p>${moving ? '前の端末の「じぶん」にある<br>引き継ぎコードを入れる' : '「明日やる」が、魔物になった。<br>一人じゃ勝てない。仲間を集めろ。'}</p>
        <form><input aria-label="${moving ? '引き継ぎコード' : 'なまえ'}" placeholder="${moving ? 'XXXX-XXXX-XXXX-XXXX' : 'なまえ'}" ${moving ? 'autocapitalize="characters"' : `maxlength="${CONFIG.limits.name}"`} autocomplete="off"><button class="hot">${go()}</button></form>
        <small role="alert"></small><button class="other">${moving ? '新しくはじめる' : '引き継ぎコードがある'}</button>`);
      const input = el.querySelector('input')!, button = el.querySelector<HTMLButtonElement>('form button')!, say = el.querySelector('small')!;
      el.querySelector('.other')!.addEventListener('click', () => { if (!button.disabled) show(!moving); });
      el.querySelector('form')!.addEventListener('submit', async e => {
        e.preventDefault();
        const text = input.value.trim(); if (!text || button.disabled) { input.focus(); return; }
        button.disabled = true; say.textContent = '';
        try {
          if (!await token()) await signUp();
          const code = invite(), a = await backend.ask(moving ? { type: 'transfer', code: text } : { type: 'signup', name: text, ...(code ? { code } : {}) });
          if ('ok' in a && a.ok) { done(moving); return; }
          say.textContent = 'reason' in a ? a.reason : 'つながりません。もう一度ためしてね';
          if (code && !moving && /招待|満員/.test(say.textContent)) dropInvite();   // 使えない招待は外して、自分のチームから始められるようにする
        } catch { say.textContent = 'つながりません。もう一度ためしてね'; }
        button.disabled = false; button.textContent = go();
      });
    };
    show(false);
  });
}

export async function start(storage: Storage | null): Promise<Started> {
  const version = await versionNow();
  const url = new URL(location.href), link = url.searchParams.get('join');
  if (!storage || !await isOnline()) return { backend: new LocalBackend(storage), remote: false, joined: null, version };
  if (link) { storage.setItem(JOIN, link); url.searchParams.delete('join'); url.searchParams.delete('openExternalBrowser'); history.replaceState(history.state, '', url); }
  const backend = new RemoteBackend(version), invite = storage.getItem(JOIN);
  const first = await token().then(t => t ? backend.ask({ type: 'view' }) : null).catch(retry);
  let joined: string | null = null, code = invite, taken = false;
  if (!first || 'needSignup' in first) taken = await enroll(backend, () => code, () => { code = null; });
  if ((first && !('needSignup' in first) || taken) && code) {      // もう登録ずみの人が、招待を開いた
    const r = await backend.send({ id: crypto.randomUUID(), type: 'group.join', code });
    joined = r.ok ? '仲間に加わった！' : r.reason;
  }
  storage.removeItem(JOIN);
  document.getElementById('welcome')?.remove();
  return { backend, remote: true, joined, version };
}
