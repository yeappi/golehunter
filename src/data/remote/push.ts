// この端末の通知のオン・オフ。送り先の情報はブラウザが作り、サーバーに預ける
import type { PushSub } from '../../app/push.js';

/** none: この端末では使えない（iPhone はホーム画面版だけ使える）／denied: 端末の設定で止められている */
export type PushMode = 'none' | 'denied' | 'off' | 'on';
const can = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const raw = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const current = async () => (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription() ?? null;
const plain = (s: PushSubscription) => { const j = s.toJSON(); return { endpoint: s.endpoint, keys: { p256dh: j.keys!['p256dh']!, auth: j.keys!['auth']! } }; };
const sameKey = (s: PushSubscription, key: string) => { const a = s.options.applicationServerKey, b = raw(key); return !!a && new Uint8Array(a).every((x, i) => x === b[i]); };

export async function pushMode(): Promise<PushMode> {
  if (!can()) return 'none';
  if (Notification.permission === 'denied') return 'denied';
  return Notification.permission === 'granted' && await current() ? 'on' : 'off';
}
/** 許可を求めて登録する。押した直後に呼ぶこと。断られたら null */
export async function pushStart(key: string): Promise<PushSub | null> {
  if (await Notification.requestPermission() !== 'granted') return null;
  await navigator.serviceWorker.register('sw.js'); const reg = await navigator.serviceWorker.ready;
  let s = await reg.pushManager.getSubscription();
  if (s && !sameKey(s, key)) { await s.unsubscribe(); s = null; }        // 送る側が作り直された
  return plain(s ?? await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: raw(key) }));
}
/** 起動のたびに、預けてある情報を確かめ直す */
export async function pushKeep(key: string): Promise<PushSub | null> { return await pushMode() === 'on' ? pushStart(key) : null; }
/** 止める。預けた情報を消すために、送り先を返す */
export async function pushStop(): Promise<string | null> { if (!can()) return null; const s = await current(); if (!s) return null; await s.unsubscribe(); return s.endpoint; }
