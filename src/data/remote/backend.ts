// 本物のサーバーにつなぐ版。ルールはサーバーが通すので、ここは送って受け取るだけ
import type { Command } from '../../app/commands.js';
import type { Answer, Request } from '../../app/online.js';
import type { AppView } from '../../app/view.js';
import type { Backend, PushRequest, Reply } from '../backend.js';
import { token } from './auth.js';
import { Live } from './live.js';

const SELF = crypto.randomUUID();   // この画面の印。自分が変えた知らせは無視する
/** 知らせを受け取れていない間だけ、短い間隔で見に行く。受け取れていても、日付の切り替わりなどのために時々見る */
const POLL = { off: 15_000, on: 300_000 };

export class RemoteBackend implements Backend {
  private last: AppView | null = null;
  private live: Live | null = null; private readAt = 0;
  private queue: Promise<unknown> = Promise.resolve();
  constructor(private version: string) {}

  /** 1つずつ順に送る。古い返事が、新しい画面を上書きしない */
  ask(body: Request): Promise<Answer> {
    const run = this.queue.then(() => this.post(body));
    this.queue = run.catch(() => {});
    return run;
  }
  private async post(body: Request): Promise<Answer> {
    const call = (access: string | null) => fetch('/api/command', { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${access}` }, body: JSON.stringify({ ...body, v: this.version, tab: SELF }), signal: AbortSignal.timeout(15_000) });
    let access = await token(), r = access ? await call(access) : null;
    if (r?.status === 401) { access = await token(true); r = access ? await call(access) : null; }   // 期限切れなら、取り直して1回だけ送り直す
    if (!r || r.status === 409) { location.reload(); return new Promise<never>(() => {}); }
    if (!r.ok) throw new Error(`server ${r.status}`);
    const a = await r.json() as Answer;
    if ('view' in a && a.view) { this.last = a.view; this.readAt = Date.now(); this.live?.follow(a.view.live); }
    return a;
  }
  /** 引き継ぎコード。つながらなければ null */
  async code(): Promise<string | null> { const a = await this.ask({ type: 'code' }).catch(() => null); return a && 'code' in a ? a.code : null; }
  async push(req: PushRequest): Promise<Reply | null> { const a = await this.ask(req).catch(() => null); return a && 'view' in a && a.view ? a as Reply : null; }
  async view(): Promise<AppView> {
    const a = await this.ask({ type: 'view' });
    if ('view' in a && a.view) return a.view;
    throw new Error('not signed up');
  }
  async send(cmd: Command): Promise<Reply> {
    try {
      const a = await this.ask({ type: 'command', cmd });
      if ('view' in a && a.view) return a as Reply;
    } catch { /* 下でまとめて知らせる */ }
    return { ok: false, reason: 'つながりません。もう一度ためしてね', view: this.last! };
  }
  subscribe(fn: (v: AppView) => void) {
    let soon = 0;
    const pull = () => { if (!document.hidden) void this.view().then(fn, () => {}); };
    const heard = () => { soon ||= window.setTimeout(() => { soon = 0; pull(); }, 250); };   // 続けて届いた分は1回にまとめる
    const live = this.live = new Live(SELF, heard, heard), wake = () => { if (!document.hidden) live.wake(); };
    if (this.last) live.follow(this.last.live);
    const timer = setInterval(() => { if (Date.now() - this.readAt >= (live.ready ? POLL.on : POLL.off) - 1000) pull(); }, POLL.off);
    document.addEventListener('visibilitychange', wake);
    return () => { clearInterval(timer); clearTimeout(soon); document.removeEventListener('visibilitychange', wake); };
  }
}
