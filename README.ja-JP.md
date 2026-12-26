# Wivre

[中文](https://github.com/tinelese/wivre-recovery/blob/e525c90fd3ec0155f5930f49034cfe30aebb8400/Wivre-Delivery-Next/README.md) · [English](https://github.com/tinelese/wivre-recovery/blob/e525c90fd3ec0155f5930f49034cfe30aebb8400/Wivre-Delivery-Next/README.en-US.md) · [ビルド手順](https://github.com/tinelese/wivre-recovery/blob/e525c90fd3ec0155f5930f49034cfe30aebb8400/Wivre-Delivery-Next/BUILDING.md)

Wivre はデスクトップを中心に設計した個人向け AI ゲートウェイです。ブラウザーと Android アプリからも同じ管理画面を利用できます。**1.0.0-beta9 はプレビュー版です。** 新しい作業ディレクトリか、検証済みのバックアップのコピーを使用してください。

[beta9 のダウンロード](https://github.com/tinelese/wivre-recovery/actions/runs/52005553850/artifacts/17935685517) · [SHA-256 一覧](https://github.com/tinelese/wivre-recovery/blob/e525c90fd3ec0155f5930f49034cfe30aebb8400/Wivre-Delivery-Next/PREVIEW.SHA256SUMS) · [検証記録（中国語）](https://github.com/tinelese/wivre-recovery/blob/e525c90fd3ec0155f5930f49034cfe30aebb8400/Wivre-Delivery-Next/PREVIEW.md) · [復元手順（中国語）](https://github.com/tinelese/wivre-recovery/blob/e525c90fd3ec0155f5930f49034cfe30aebb8400/Wivre-Delivery-Next/RECOVERY.md)

[コミット b89579796d のビルド](https://github.com/tinelese/wivre-recovery/actions/runs/52005553850)を入手するには GitHub にログインしてください。アーカイブの保存期限は 2027 年 1 月 25 日 20:58 UTC の予定です。ファイルを手元に保存し、チェックサムを照合してください。Android の試用にはデバッグ版 APK を使用してください。リリース版 APK は未署名です。

1. Windows ではインストーラーを使うか、ポータブル版を展開して `Wivre.exe` を起動します。macOS ではユニバーサル版の `Wivre.app`、Linux ではアプリケーションメニューまたは `wivre-desktop` を使います。ローカルの既定アドレスは `127.0.0.1:18090` です。既存のサーバーには管理用 HTTPS URL で接続します。
2. サーバー単体では、空のディレクトリで `WIVRE_SERVER_HOST=127.0.0.1 WIVRE_SERVER_PORT=8090 /path/to/wivre` を実行します。`http://127.0.0.1:8090/` で管理者を設定してください。
3. チャネルでプロバイダーとモデルを設定し、クライアントごとにプロジェクトの API キーを発行します。ダッシュボードの接続手順から API URL、Codex または Claude Code の設定例をコピーできます。
4. ワークベンチで短いリクエストを送信し、履歴から結果と使用量を確認します。実際のプロバイダーでは料金が発生する場合があります。
5. Android には管理用のベース URL を登録します。例は `https://gateway.example.org/team/` です。データベースはサーバーに保存されます。

[検証状況](https://github.com/tinelese/wivre-recovery/blob/e525c90fd3ec0155f5930f49034cfe30aebb8400/Wivre-Delivery-Next/WIVRE-STATUS.md) · [プラグイン](https://github.com/tinelese/wivre-recovery/blob/e525c90fd3ec0155f5930f49034cfe30aebb8400/Wivre-Delivery-Next/plugins/README.md) · [データ移行](https://github.com/tinelese/wivre-recovery/blob/e525c90fd3ec0155f5930f49034cfe30aebb8400/Wivre-Delivery-Next/STORAGE.md)

AxonHub のソーススナップショット `6a11623f` を基に独立して保守しています。[NOTICE](https://github.com/tinelese/wivre-recovery/blob/e525c90fd3ec0155f5930f49034cfe30aebb8400/Wivre-Delivery-Next/NOTICE)、[LICENSE](https://github.com/tinelese/wivre-recovery/blob/e525c90fd3ec0155f5930f49034cfe30aebb8400/Wivre-Delivery-Next/LICENSE)、[frontend/NOTICE](https://github.com/tinelese/wivre-recovery/blob/e525c90fd3ec0155f5930f49034cfe30aebb8400/Wivre-Delivery-Next/frontend/NOTICE)、[llm/LICENSE](https://github.com/tinelese/wivre-recovery/blob/e525c90fd3ec0155f5930f49034cfe30aebb8400/Wivre-Delivery-Next/llm/LICENSE)、[llm/COPYING](https://github.com/tinelese/wivre-recovery/blob/e525c90fd3ec0155f5930f49034cfe30aebb8400/Wivre-Delivery-Next/llm/COPYING)、[llm/bedrock/NOTICE](https://github.com/tinelese/wivre-recovery/blob/e525c90fd3ec0155f5930f49034cfe30aebb8400/Wivre-Delivery-Next/llm/bedrock/NOTICE) を参照してください。
