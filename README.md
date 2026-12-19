# CRL 相手情報（試作）

クラロワ競技のアナリスト向けツール。試合前に相手選手のバトルログを分析し、試合中はスマホで入力した相手デッキをPC画面に即反映する。

## 画面
- `/` PC画面：登録選手、現在の対戦（第N試合のデッキと結果、使用済みカード）、選手ごとの直近25戦の分析（勝率、カード使用率、最近のデッキ）
- `/input` スマホ入力画面：対戦相手の選択、デッキ8枚の入力（相手がよく使うカードが先頭に並ぶ）、勝敗
- `/records` 選手データ・傾向分析（スマホとPCの両方で使える）
  - 記録：練習・大会ごとのマッチ（BO3/BO5）を1戦ずつ記録。両者のデッキ、勝敗、きつかった相手カード、刺さった自分のカード、メモ。試合後は「APIで補完」でバトルログからデッキとクラウンを入れられる
  - 分析：選手ごとのカード採用率、よく使うデッキ、デッキの型ごとの強み・弱み、ピックの流れ（何戦目にどの型か、勝った後・負けた後、勝ち筋カードを何戦目に使うか）
  - 選手：担当・プロ・相手の登録、バトルログからクラン内フレバトの取り込み
  - 保存先は相手情報とは別（Redisキー `crl-scout:records`、未設定なら `data/records.json`）。`GET /api/records` で全記録を返す

## 動かし方
```
npm install
cp .env.example .env.local   # CR_API_TOKEN を入れる（空ならサンプルデータ）
npm run dev
```

## 制約・未対応
- 公式APIのバトルログは直近25戦程度のみ。
- 保存先は Upstash Redis（環境変数 `KV_REST_API_URL` / `KV_REST_API_TOKEN`）。未設定なら `data/db.json`。
- PC画面は2秒ごとに更新を確認する方式。
- カード一覧は RoyaleAPI の cr-api-data を同梱（新カードは未収録の可能性あり）。
- 「APIで補完」は、入力時刻の15分前以降で最も古い1対1の対戦を該当試合とみなす（推測のロジック）。

## Vercelで公開する
1. vercel.com にGitHubでログインし、`crl-scout` をImportしてDeploy
2. プロジェクトの Storage から Upstash（Redis）を追加して、このプロジェクトにつなぐ
3. Settings → Environment Variables に `CR_API_TOKEN`（公式APIのトークン）と `APP_PASSWORD` を追加
4. Deployments から Redeploy
