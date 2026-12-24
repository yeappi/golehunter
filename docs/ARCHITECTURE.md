# 構造

```
ui/       画面と演出。計算も抽選もしない
  screens/  shell（上・帯・チャットの左端・下タブ） / lists（討伐の入口） / battle / notice（通知） / team（チームの入口・メンバー・これまでの戦い） / chat / tasks（記録カード） / subs（サブクエスト） / items（ガチャと持ち物） / stats（戦績） / me
  reveal（カードの開封）・fight（1回の攻撃の進行）・battle（戦場の絵と動き）・voices（声援）・places（戦場の絵）・use（アイテムの演出）・sparks（火花）・sound（合成音）
data/     backend.ts … 画面から見たサーバーの形
  local/    ブラウザ内の仮サーバーと、仮の仲間（mates.ts）
app/      find（探す小さな関数）・subs（サブクエストの進み具合と報酬）
          commands.ts 操作の一覧 → world.ts 実行 → view.ts 見せてよい情報だけ取り出す
domain/   日付・記録・AP・カードの抽選（cards）・ガチャとアイテム（items）・クエストの純粋なルール
config.ts 数値と一覧
```
依存は上から下への一方向。

## 操作の流れ
画面が `Command`（重複防止の id 付き）を送る → `world.ts` が権限・条件を確認して実行 → 失敗なら変更を丸ごと捨てる → `view.ts` がその人に見せてよい形にして返す → 画面が描く。同じ id が再び来たら、保存済みの結果を返すだけ。

## 画面の移動
場所は `tab`・`room`（グループ）・`page`（全画面）の3つで決まり、`main.ts` がブラウザの履歴に積む。`go` は下タブの画面へ戻って履歴をたたみ、`enter` は1つ奥へ入る。戻るボタン・端末の「戻る」・右スワイプは、どれも履歴を1つ戻すだけ。

## データ
- 記録は1件だけ保存する。グループごとのコピーは作らないので、消す・隠すと全グループに反映される。
- いいねは1回の操作で、その記録を一緒に見ている全グループに付ける。会話に流す記録は `GroupView.feed`、まとめた攻撃は `GroupView.raids`。
- 通知のうち、いいねとリアクションは `notices` に残し、敵の行動と決着は `reports` から出す。
- 攻撃の明細は古いものから消すので、通算は `tallies` に別で持つ。
- コイン・券・アイテム・シールは `wallets`（本人だけ）。使った結果は `uses` に残し、会話に出す。
- 今日のサブクエストは `subs` に残し、出た物を途中で変えない。達成は操作のたびに `claimSubs` が確かめる。画面は前後のデータの差から知らせを出す。
- APはグループの参加情報が持つ。攻撃は1回ずつ残し、ダメージ集計・MVPはそこから出す。
- 本番の表は `supabase/migrations/0001_foundation.sql`（**未適用**）。実体重は `record_private` に分け、本人以外は行ごと読めない。

## テスト期間のサーバー
- 起動時に `GET /api/command` を見る。Vercel に `SUPABASE_SERVICE_ROLE_KEY` があり、Supabase の Google ログインが有効なら本物のサーバー、そうでなければ今までどおりブラウザ内の仮サーバー（仮の仲間）で動く。
- ログインは `data/remote/auth.ts`（PKCE、ライブラリなし）。`api/command.ts` が確かめて、`app/online.ts` で同じルールを通す。
- 保存は pachilife の Supabase の `golehunter.state`（ゲーム全体を1行）。版の番号が変わっていたら読み直してやり直す。表は直接読めず、`public.golehunter_load / golehunter_save` を service_role だけが呼べる。
- 招待は `?join=合言葉`（7日間、1チーム8人まで）。参加した時、戦っている敵の体力は人数に合わせて増える。
- 画面は15秒ごとと、アプリに戻った時に取り直す。`version.json` が変わっていたら、手が空いている時に読み込み直す。版の違う操作はサーバーが断る。
- **未確認**: 実機の Google ログイン（iPhone のホーム画面版を含む）、本番の Vercel 上での動作、pachilife のバックアップにこの表が含まれること。

## 本番用に作り直す時
全体を1行で持つので、同時に使う人が増えると遅くなる。`supabase/migrations/0001_foundation.sql`（**未適用**）の表に分け、`state` の中身を移す。

食事のAI解析は、保存の後に裏で動く別の関数にする。失敗しても記録とAPには影響させない。LIFEBOOKは通知とバックアップだけに使い、止まってもアプリは動くようにする。
