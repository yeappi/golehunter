// 「変わった」の知らせを受け取る。Supabase Realtime に直接つなぐ（ライブラリなし）。中身は届かないので、受け取ったら取りに行く
import { liveTopic, SUPABASE } from '../../config.js';

const WAITS = [1000, 2000, 5000, 10_000, 30_000];
export class Live {
  private ws: WebSocket | null = null;
  private want: string[] = [];
  private joined = new Set<string>();
  private ref = 0; private tries = 0; private beat = 0; private answered = true; private retry = 0;
  /** heard: 誰かが変えた／back: 切れていた間の分を取り直す時 */
  constructor(private self: string, private heard: () => void, private back: () => void) {}

  /** 全部のチームの知らせを受け取れている */
  get ready() { return this.want.length > 0 && this.want.every(t => this.joined.has(t)); }
  /** 受け取るチームを合わせる */
  follow(codes: string[]) {
    const next = codes.map(c => `realtime:${liveTopic(c)}`);
    const open = this.ws?.readyState === WebSocket.OPEN;
    for (const t of this.want) if (!next.includes(t)) { this.joined.delete(t); if (open) this.push(t, 'phx_leave', {}); }
    const added = next.filter(t => !this.want.includes(t));
    this.want = next;
    if (open) added.forEach(t => this.join(t)); else if (next.length && !this.ws && !this.retry) this.connect();
  }
  /** 画面に戻ってきた時。スマホは裏で接続を切るので、待たずにつなぎ直す */
  wake() { if (this.want.length && !this.ws) { clearTimeout(this.retry); this.tries = 0; this.connect(); } }
  private push(topic: string, event: string, payload: object) { const ref = String(++this.ref); this.ws?.send(JSON.stringify({ topic, event, payload, ref, join_ref: ref })); }
  private join(topic: string) { this.push(topic, 'phx_join', { config: { broadcast: { ack: false, self: false }, presence: { enabled: false }, private: false } }); }
  private connect() {
    this.retry = 0;
    const again = this.tries > 0, ws = new WebSocket(`${SUPABASE.url.replace('https', 'wss')}/realtime/v1/websocket?apikey=${SUPABASE.key}&vsn=1.0.0`);
    this.ws = ws; this.answered = true;
    ws.onopen = () => {
      this.want.forEach(t => this.join(t));
      this.beat = window.setInterval(() => { if (!this.answered) { ws.close(); return; } this.answered = false; this.push('phoenix', 'heartbeat', {}); }, 25_000);
    };
    ws.onmessage = e => {
      const m = JSON.parse(e.data as string) as { topic: string; event: string; payload: { status?: string; payload?: { from?: string } } };
      if (m.topic === 'phoenix') { this.answered = true; return; }
      if (!this.want.includes(m.topic)) return;
      if (m.event === 'broadcast') { if (m.payload.payload?.from !== this.self) this.heard(); }
      else if (m.event === 'phx_reply' && m.payload.status === 'ok') { if (this.joined.has(m.topic)) return; this.joined.add(m.topic); if (this.ready) { this.tries = 0; if (again) this.back(); } }
      else if (m.event === 'phx_reply' || m.event === 'phx_error' || m.event === 'phx_close') ws.close();
    };
    ws.onclose = () => {
      clearInterval(this.beat); this.joined.clear(); if (this.ws !== ws) return;
      this.ws = null; this.retry = window.setTimeout(() => this.connect(), WAITS[Math.min(this.tries++, WAITS.length - 1)]);
    };
  }
}
