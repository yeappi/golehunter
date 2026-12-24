# golehunter

記録すると力がたまり、仲間と敵を倒すダイエット協力ゲーム（名称は仮）。https://golehunter.vercel.app

## 動かす
| やること | コマンド |
|---|---|
| ビルド（型検査込み） | `npm run build` → `dist/` を静的サーバーで配信 |
| テスト | `npm test`（要 Bun） |
| データベースの権限テスト | `npm run test:db`（要 PostgreSQL 16。使い捨てを立てる） |
| 勝率の確認 | `npm run sim` |

## 文書
[PRODUCT](docs/PRODUCT.md) 何を作るか ／ [ARCHITECTURE](docs/ARCHITECTURE.md) 構造とデータ ／ [DECISIONS](docs/DECISIONS.md) 判断の理由 ／ [ROADMAP](docs/ROADMAP.md) 進み具合 ／ [AGENTS](AGENTS.md) 開発の約束

## 既知の制約
- **仲間は仮のキャラで、データはブラウザの中だけ。** 友だちとはまだつながらない。抽選も端末内なので、書き換えようと思えばできる。
- 食事は文章を保存するだけ。カロリー計算はまだない。
- lint は未導入。
