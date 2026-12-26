// golehunter の通知を送る。何を誰に送るかはアプリ側（src/app/push.ts）が決め、ここは受け取って送るだけ
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import webpush from 'web-push';

const APP = process.env.APP_URL ?? 'https://golehunter.vercel.app', SECRET = process.env.PUSH_SECRET, DIR = process.env.DATA_DIR ?? '/data';
if (!SECRET) { console.error('PUSH_SECRET がありません'); process.exit(1); }
const log = (...x) => console.log(new Date().toLocaleString('ja-JP', { timeZone: 'Asia/Tokyo' }), ...x);
const sleep = ms => new Promise(r => setTimeout(r, ms));

// 通知の鍵。初回に作り、公開鍵だけをアプリに渡す。消すと、全員が通知をオンにし直すことになる
const file = `${DIR}/vapid.json`;
if (!existsSync(file)) { mkdirSync(DIR, { recursive: true }); writeFileSync(file, JSON.stringify(webpush.generateVAPIDKeys()), { mode: 0o600 }); log('通知の鍵を作った'); }
const vapid = JSON.parse(readFileSync(file, 'utf8'));
webpush.setVapidDetails(APP, vapid.publicKey, vapid.privateKey);

let gone = [], live = null, next = 0, running = false, again = false, lastPull = 0;
async function send({ sub, ...note }) {
  for (let i = 0; i < 3; i++) {
    try { await webpush.sendNotification(sub, JSON.stringify(note), { TTL: 6 * 3600, urgency: 'high' }); return true; }
    catch (e) {
      if (e.statusCode === 404 || e.statusCode === 410) { gone.push(sub.endpoint); return false; }   // 通知を切った端末
      if (e.statusCode && e.statusCode < 500 && e.statusCode !== 429) { log('送れない', e.statusCode, String(e.body ?? '').slice(0, 120)); return false; }
      await sleep(2000 * 3 ** i);
    }
  }
  log('送れなかった（3回）'); return false;
}
async function pull() {
  if (running) { again = true; return; }
  running = true;
  try {
    const told = gone; gone = [];
    const r = await fetch(`${APP}/api/push`, { method: 'POST', signal: AbortSignal.timeout(20_000), headers: { authorization: `Bearer ${SECRET}`, 'content-type': 'application/json' }, body: JSON.stringify({ key: vapid.publicKey, gone: told }) });
    if (!r.ok) { gone.push(...told); log(r.status === 401 ? '合言葉が Vercel と違います' : `アプリの返事 ${r.status}`); return; }
    const d = await r.json(); lastPull = Date.now(); next = d.next;
    if (d.live && JSON.stringify(d.live) !== JSON.stringify(live)) { live = d.live; connect(); }
    if (d.out.length) { const ok = await Promise.all(d.out.map(send)); log(`${ok.filter(Boolean).length} / ${ok.length}件送った`); if (gone.length) again = true; }
  } catch (e) { log('つながらない', e.message); }
  finally { running = false; if (again) { again = false; setTimeout(pull, 1000); } }
}

// 送る物ができた時だけ、アプリから呼ばれる
let ws = null, joined = false, tries = 0, soon = null;
function connect() {
  if (ws) { const old = ws; ws = null; old.close(); }
  const me = ws = new WebSocket(`${live.url.replace('https', 'wss')}/realtime/v1/websocket?apikey=${live.key}&vsn=1.0.0`), topic = `realtime:${live.topic}`;
  let ref = 0, answered = true, beat; const push = (t, event, payload) => { const r = String(++ref); me.send(JSON.stringify({ topic: t, event, payload, ref: r, join_ref: r })); };
  me.onopen = () => {
    push(topic, 'phx_join', { config: { broadcast: { ack: false, self: false }, presence: { enabled: false }, private: false } });
    beat = setInterval(() => { if (!answered) return me.close(); answered = false; push('phoenix', 'heartbeat', {}); }, 25_000);
  };
  me.onmessage = e => {
    const m = JSON.parse(e.data);
    if (m.topic === 'phoenix') answered = true;
    else if (m.topic !== topic) return;
    else if (m.event === 'broadcast') soon ??= setTimeout(() => { soon = null; pull(); }, 800);
    else if (m.event === 'phx_reply' && m.payload.status === 'ok') { if (!joined) { joined = true; log('待機中'); if (tries) pull(); tries = 0; } }
    else if (['phx_reply', 'phx_error', 'phx_close'].includes(m.event)) me.close();
  };
  me.onerror = () => {};
  me.onclose = () => { clearInterval(beat); if (ws !== me) return; joined = false; ws = null; setTimeout(() => { if (!ws) connect(); }, Math.min(60_000, 1000 * 2 ** tries++)); };
}
// 決まった時刻の分（まとめ、22時）と、呼び出しを取りこぼした時のため
setInterval(() => { const now = Date.now(); if (now >= next && now - lastPull > 60_000 || now - lastPull > (joined ? 1800_000 : 60_000)) pull(); }, 15_000);
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => process.exit(0));
log('開始'); pull();
