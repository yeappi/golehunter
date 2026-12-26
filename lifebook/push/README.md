# golehunter の通知を送るサービス

`.env` に `PUSH_SECRET=（Vercel と同じ値）` を書いて `docker compose up -d --build`。
様子を見る: `docker compose logs --tail 20`。「待機中」と出れば動いている。
`data/vapid.json` は通知の鍵。消すと、全員が通知をオンにし直すことになる。GitHub には入れない。
