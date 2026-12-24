# 構造

```
ui/       画面と演出。計算も抽選もしない
  screens/  shell（上・帯・チャットの左端・下タブ） / lists（討伐の入口） / battle / notice（通知） / chat / record / stats（戦績） / me
data/     backend.ts … 画面から見たサーバーの形
  local/    ブラウザ内の仮サーバーと、仮の仲間（mates.ts）
app/      commands.ts 操作の一覧 → world.ts 実行 → view.ts 見せてよい情報だけ取り出す
domain/   日付・記録・AP・クエストの純粋なルール
config.ts 数値と一覧
```
依存は上から下への一方向。

## 操作の流れ
画面が `Command`（重複防止の id 付き）を送る → `world.ts` が権限・条件を確認して実行 → 失敗なら変更を丸ごと捨てる → `view.ts` がその人に見せてよい形にして返す → 画面が描く。同じ id が再び来たら、保存済みの結果を返すだけ。

## データ
- 記録は1件だけ保存する。グループごとのコピーは作らないので、消す・隠すと全グループに反映される。
- いいねは1回の操作で、その記録を一緒に見ている全グループに付ける。会話に流す記録は `GroupView.feed`、まとめた攻撃は `GroupView.raids`。
- 通知のうち、いいねとリアクションは `notices` に残し、敵の行動と決着は `reports` から出す。
- 攻撃の明細は古いものから消すので、通算は `tallies` に別で持つ。
- APはグループの参加情報が持つ。攻撃は1回ずつ残し、ダメージ集計・MVPはそこから出す。
- 本番の表は `supabase/migrations/0001_foundation.sql`（**未適用**）。実体重は `record_private` に分け、本人以外は行ごと読めない。

## 本番サーバーへの移し方
1. Supabaseに適用し、ログインを付ける。
2. Edge Function 1つで `Command` を受け、同じ `app/` `domain/` のルールを使う。グループの行をロックした1つのトランザクションで読み書きする。
3. `data/supabase/backend.ts` を作り、`main.ts` の1行を差し替える。画面の更新はRealtimeで受ける。
4. `data/local/mates.ts` を消す。

食事のAI解析は、保存の後に裏で動く別の関数にする。失敗しても記録とAPには影響させない。LIFEBOOKは通知とバックアップだけに使い、止まってもアプリは動くようにする。
