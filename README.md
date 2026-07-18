# So Dash! — 走りを、見える化。

仲間と、記録を残しあう。陸上競技のタイム記録・見える化ツール（Phase 0 / 無料・API消費ゼロ・完全静的）
短距離（100m〜）から長距離まで、あらゆる陸上シーンでタイムを記録し、best のトレンドで成長を見える化する。

## ⚠️ リリース統治（オーナー決定 2026-07-05）

**このリポジトリは「公開ライン」です。凍結気味に安定運用し、バグ修正以外の機能追加をしません。**

- 公開ラインへのマージ・デプロイは**オーナー承認を必須**とする
- 駅伝モード・配備計測（marshal）・チーム機能・PRO 機能は**開発ライン（非公開）で開発継続**。公開URLへデプロイしない
- timer.html は通常モードのみ（モードトグルなし）。拡散フェーズは説明不要のシンプルさが命 — 中学生が初見で「記録→グラフ→共有」に到達する導線に分岐を混ぜない

## 構成

| ファイル | 役割 |
|---|---|
| index.html | メインアプリ（①ステータス / ②記録 / best） |
| timer.html | 計測画面（3分割: START·STOP·RESET / LAP / RECORD）— 通常モードのみ |
| admin.html | 管理者ツール（記録一覧・一括共有・バックアップ） |

データはすべて端末内 localStorage に保存。サーバー・API・アカウント不要。

## デプロイ（5分）

1. GitHub に新規リポジトリ作成（例: `so-dash`）
2. このフォルダの中身をすべて push
3. リポジトリ Settings → Pages → Branch: main / (root) → Save
4. 数分後 `https://<ユーザー名>.github.io/so-dash/` で公開

独自ドメイン（so-dash.app 等）は Pages のカスタムドメイン設定に追加。

## LINE との接続（「パスを繋げば直ぐに使える」の手順）

### 方法A: URL共有（最速・今すぐ）
公開URLを LINE トークやノート・アナウンスに貼るだけ。
メンバーは開いて「ホーム画面に追加」すればアプリのように使える（PWA）。

### 方法B: LINE公式アカウントのリッチメニュー
1. LINE Official Account Manager → リッチメニュー作成
2. ボタン2つ: 「So Dash!」→ index.html のURL / 「計測」→ timer.html のURL
3. アクションタイプは「リンク」を選択

### 方法C: LIFF 登録（Phase 1 以降・任意）
LINE Developers で LIFF アプリとして登録すると LINE 内ブラウザでシームレスに開く。
Phase 0 では不要（通常URLで動作する）。

## 使い方の流れ

- 選手: index.html → 記録タブ → 手入力 or 貼り付け → 3色グラフ → best で成長確認
- 計測者: timer.html → 選手名・種目 → START → LAP → STOP → RECORD → コピーして共有 → 選手のLINEへ
- 選手: 記録タブ「貼り付け」→ コピペ → 自分の記録として保存
- 管理者: admin.html → 記録一覧・一括共有・JSONバックアップ

## Phase 1 以降

storage.js が interface として分離済み。Supabase 実装に差し替えるだけでクラウド同期化。
デザインは docs/DESIGN_BRIEF_claude_design.md に基づき Claude Design の成果物（tokens.css・アイコン）で差し替え予定。
