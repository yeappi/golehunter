import type { Command, Result } from '../app/commands.js';
import type { Request } from '../app/online.js';
import type { AppView } from '../app/view.js';

export type Reply = { ok: true; result: Result; view: AppView } | { ok: false; reason: string; view: AppView };

/** 画面から見たサーバー。いまは LocalBackend、次の段階で Supabase 版に差し替える */
export interface Backend {
  view(): Promise<AppView>;
  send(cmd: Command): Promise<Reply>;
  /** 他の人の操作などで内容が変わった時に呼ばれる */
  subscribe(onChange: (view: AppView) => void): () => void;
}
/** 本物のサーバーだけの操作 */
export interface AccountTools {
  code(): Promise<string | null>;
  /** 通知の登録・取り消し・種類ごとの設定。つながらなければ null */
  push(req: PushRequest): Promise<Reply | null>;
}
export type PushRequest = Extract<Request, { type: `push.${string}` }>;
/** 試作版だけの操作 */
export interface TestTools { skipDay(): Promise<AppView>; reset(): Promise<AppView>; readonly isNew: boolean; readonly persistent: boolean }
