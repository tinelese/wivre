# Wivre

[中文](https://github.com/tinelese/wivre-recovery/blob/main/README.md) · [English](https://github.com/tinelese/wivre-recovery/blob/main/README.en-US.md) · [ビルド手順](https://github.com/tinelese/wivre-recovery/blob/main/BUILDING.md)

Wivre はデスクトップと Android 向けの AI ゲートウェイです。ブラウザーと同じ管理画面で、端末内のゲートウェイか HTTPS の接続先を選べます。GitHub にログインして [Beta25 をダウンロード](https://github.com/tinelese/wivre-recovery/actions/runs/52728060357)してください。Android ではデバッグ版を使用してください。Beta23 と Beta25 のデータは別々に保存されます。端末内のゲートウェイを起動する前に、旧版の通知からゲートウェイを停止してください。リリース版 APK は未署名です。[画面例](WIVRE-DESIGN.md) · [SHA-256](docs/beta25/SHA256SUMS) · [検証結果](PREVIEW.md)

**更新前にプログラム、データ、設定と外部ファイルを保存し、まずコピーで起動してください。Beta25 は Wivre の履歴を新形式に変換します。AxonHub のデータベースは開けません。旧版に戻すには[更新前のバックアップ](RECOVERY.md)を使ってください。**

1. Windows ではインストーラーを使うか、ポータブル版を展開して `Wivre.exe` を起動します。macOS ではユニバーサル版の `Wivre.app`、Linux ではアプリケーションメニューまたは `wivre-desktop` を使います。ローカルの既定アドレスは `127.0.0.1:18090` です。既存のサーバーには管理用 HTTPS URL で接続します。
2. サーバー単体では、空のディレクトリで `WIVRE_SERVER_HOST=127.0.0.1 WIVRE_SERVER_PORT=8090 /path/to/wivre` を実行します。`http://127.0.0.1:8090/` で管理者を設定してください。
3. チャネルでプロバイダーとモデルを設定し、クライアントごとにプロジェクトの API キーを発行します。ダッシュボードの接続手順から API URL、Codex または Claude Code の設定例をコピーできます。
4. ワークベンチで短いリクエストを送信し、履歴から結果と使用量を確認します。実際のプロバイダーでは料金が発生する場合があります。
5. Android では端末内のゲートウェイを起動するか、管理用の HTTPS アドレスを登録します。端末内のデータはアプリの専用領域に、リモートのデータはサーバーに保存されます。

[検証状況](https://github.com/tinelese/wivre-recovery/blob/main/WIVRE-STATUS.md) · [プラグイン](https://github.com/tinelese/wivre-recovery/blob/main/plugins/README.md) · [データ移行](https://github.com/tinelese/wivre-recovery/blob/main/STORAGE.md)

AxonHub のソーススナップショット `6a11623f` を基に独立して保守しています。[NOTICE](https://github.com/tinelese/wivre-recovery/blob/main/NOTICE)、[LICENSE](https://github.com/tinelese/wivre-recovery/blob/main/LICENSE)、[frontend/NOTICE](https://github.com/tinelese/wivre-recovery/blob/main/frontend/NOTICE)、[llm/LICENSE](https://github.com/tinelese/wivre-recovery/blob/main/llm/LICENSE)、[llm/COPYING](https://github.com/tinelese/wivre-recovery/blob/main/llm/COPYING)、[llm/bedrock/NOTICE](https://github.com/tinelese/wivre-recovery/blob/main/llm/bedrock/NOTICE) を参照してください。
