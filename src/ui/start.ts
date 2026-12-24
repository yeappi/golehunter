// 起動。本物のサーバーが使えればログインから、まだなら今までどおりブラウザの中だけで動かす
import { CONFIG } from '../config.js';
import type { Backend, TestTools } from '../data/backend.js';
import { LocalBackend } from '../data/local/backend.js';
import { finishLogin, login, token } from '../data/remote/auth.js';
import { RemoteBackend } from '../data/remote/backend.js';
import { esc } from './html.js';

const ONLINE = 'golehunter-online', JOIN = 'golehunter-join';
export interface Started { backend: Backend & Partial<TestTools>; remote: boolean; joined: string | null; version: string }
export const versionNow = async (): Promise<string> => { try { return ((await (await fetch('version.json', { cache: 'no-store' })).json()) as { v: string }).v; } catch { return ''; } };

/** ログインや名前決めの画面。先に進むまで、アプリは出さない */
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

export async function start(storage: Storage | null): Promise<Started> {
  const version = await versionNow();
  const url = new URL(location.href), code = url.searchParams.get('join');
  if (!storage || !await isOnline()) return { backend: new LocalBackend(storage), remote: false, joined: null, version };
  if (code) { storage.setItem(JOIN, code); url.searchParams.delete('join'); url.searchParams.delete('openExternalBrowser'); history.replaceState(history.state, '', url); }
  await finishLogin().catch(() => {});
  if (!await token().catch(() => null)) {
    const el = screen(`<p>「明日やる」が、魔物になった。<br>一人じゃ勝てない。仲間を集めろ。</p><button class="hot" id="google">Googleではじめる</button>`);
    el.querySelector('#google')!.addEventListener('click', () => void login());
    return new Promise<never>(() => {});
  }
  const backend = new RemoteBackend(version), invite = storage.getItem(JOIN);
  const first = await backend.ask({ type: 'view' }).catch(retry);
  let joined: string | null = null;
  if ('needSignup' in first) {
    await new Promise<void>(done => {
      let code = invite;
      const el = screen(`<p>なまえを決めよう</p><form><input id="signup-name" maxlength="${CONFIG.limits.name}" placeholder="なまえ" autocomplete="off"><button class="hot">${code ? '仲間に加わる' : '出発'}</button></form><small></small>`);
      el.querySelector('form')!.addEventListener('submit', async e => {
        e.preventDefault();
        const a = await backend.ask({ type: 'signup', name: el.querySelector('input')!.value, ...(code ? { code } : {}) }).catch(retry);
        if ('ok' in a && !a.ok) { el.querySelector('small')!.innerHTML = esc(a.reason); if (a.reason.includes('招待') || a.reason.includes('満員')) { code = null; el.querySelector('button')!.textContent = '自分のチームで出発'; } return; }
        done();
      });
    });
    storage.removeItem(JOIN);
  } else if (invite) {
    storage.removeItem(JOIN);
    const r = await backend.send({ id: crypto.randomUUID(), type: 'group.join', code: invite });
    joined = r.ok ? '仲間に加わった！' : r.reason;
  }
  document.getElementById('welcome')?.remove();
  return { backend, remote: true, joined, version };
}
