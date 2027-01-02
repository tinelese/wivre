**[Wivre](README.md)**  /  [Wivre ガイド](index.md)  /  02

[English](../en/cli.md) · [简体中文](../zh/cli.md) · **日本語** · [한국어](../ko/cli.md) · [Español](../es/cli.md) · [繁體中文](../zh-TW/cli.md) · [Français](../fr/cli.md) · [Русский](../ru/cli.md)

# コマンドライン

`wivre` は Web 管理画面を備えたゲートウェイとしても、クライアントとしても使えます。`models` などのコマンドは 1 回で終了します。既存のゲートウェイを使う場合、初期化は不要です。`WIVRE_URL` を指定してください。

## ローカルで起動する

[リリース](https://github.com/tinelese/wivre/releases)から環境に合う `wivre-cli` をダウンロードして展開します。macOS は `darwin`、x64 は `amd64`、Apple シリコンと ARM64 は `arm64` を選びます。例では `wivre` に `PATH` が通っています。展開先で実行する場合は `./wivre` または `.\wivre.exe` を使ってください。

```sh
wivre init
wivre config validate
wivre serve
```

新しい非公開ディレクトリで実行します。`init` が最初に `config.yml` を作成します。`http://127.0.0.1:8090/` でオーナーを設定し、停止するときは Ctrl+C を押します。次回は同じディレクトリで `wivre serve` だけを実行します。`--config FILE` を指定しても、相対パス `wivre.db` の基準は作業ディレクトリです。

> 引数なしの `wivre` もサーバーを起動します。設定ファイルも環境変数もない場合の待ち受け先は `0.0.0.0:8090` です。初期設定ファイルでは端末内に限定します。起動前に環境変数を確認してください。

**8090 が使用中の場合** · 対話型端末で `wivre` または `wivre serve` を実行すると、1～65535 の別のポートを入力できます。同じデータベースを別のプロセスが使用している可能性があれば `q` で中止してください。変更は今回限りです。起動時のアドレスを `--url` または `WIVRE_URL` に指定します。`--config` の明示、`WIVRE_SERVER_PORT` の設定、PID ファイルの使用、JSON モード、非対話実行の場合は入力を求めません。

## 既存のゲートウェイを使う

```sh
wivre status --url http://127.0.0.1:8090
wivre doctor --url http://127.0.0.1:8090 --json
```

同じ端末の Wivre Desktop に接続する場合は両方のコマンドで `18090` を使います。以降は `WIVRE_URL` を設定します。

`/v1` を除いたルート URL を使います。`--url` は `WIVRE_URL` より優先されます。代わりに `--config FILE` を指定すると、`WIVRE_URL` を無視してローカルの待ち受け先を使用します。リモート接続は HTTPS が必須で、HTTP はループバックのみです。リダイレクトは拒否します。プロジェクトキーを送るのは次の 3 コマンドだけです。

別のターミナルで **Wivre のプロジェクトキー**を安全な方法で `WIVRE_API_KEY` に設定し、必要に応じて `WIVRE_URL` を指定します。`MODEL_ID` は `models` で確認した ID に置き換えます。送信には料金がかかる場合があります。

```sh
wivre models
wivre ask --model MODEL_ID
wivre usage --json
```

## コマンドとスクリプト

| コマンド | 動作 |
|---|---|
| `wivre status` | 稼働状態、バージョン、稼働時間 |
| `wivre doctor` | オーナーの初期設定も確認 |
| `wivre models` | キーで利用できるモデル ID を 1 行に 1 件表示 |
| `wivre usage` | キーごとの累積利用記録数、トークン数、判明している費用 |
| `wivre ask --model ID` | Chat Completions でテキストを 1 回送信 |
| `wivre version` · `wivre build-info` | ローカルのバージョンとビルド情報をオフラインで表示 |
| `wivre version --check --beta` | ベータ版を含む公開版を確認。安定版のみなら `--stable` |
| `wivre help COMMAND` | コマンド別のオプション |

`ask` は対話時に 1 行、パイプでは最大 1 MiB の UTF-8 テキストを読みます。クライアントは非ストリーミングで 1 回送信します。ゲートウェイはルーティング設定に従って上流に再試行する場合があります。`--timeout` の既定値は `ask` が `2m`、ほかのゲートウェイ照会が `5s` で、上限は `1h` です。

スクリプトでは `--json` を指定します。成功時は標準出力、エラーは標準エラー出力に書き込まれます。終了コードは成功が `0`、実行失敗が `1`、引数エラーが `2` です。`version --check` の JSON では `has_update` を確認します。更新が見つかった場合も成功です。

```sh
wivre config get server.port
wivre config preview --json
wivre config validate --config ./config.yml
wivre version --check --json
```

`config validate` はデータベースに接続せず設定を確認します。`preview` は既知の認証情報と接続文字列をマスクします。共有前にほかの機密情報がないか確認してください。`WIVRE_*` は設定ファイルより優先されます。Unix の `wivre reload` には読み込み済みの設定ファイルと `server.pid_file` が必要です。再読み込みの対象は IP アクセス規則だけです。ほかの変更には再起動が必要です。

## インストールスクリプト

CLI をスクリプトで管理する場合は、展開先でバージョンを指定し、実際に使うユーザーとして環境に合うコマンドを実行します。`WIVRE_HOME` はデータ、`WIVRE_BIN_DIR` は実行ファイルの保存先です。インストーラーはアーカイブを検証し、ゲートウェイを停止したままにします。

| Linux · macOS | Windows · PowerShell |
|---|---|
| `bash ./deploy/install.sh v1.0.0-beta32` | `.\deploy\install.ps1 v1.0.0-beta32` |

オフラインでは CLI の元のアーカイブと同じリリースの `SHA256SUMS` を置いたフォルダを `WIVRE_ARTIFACT_DIR` に指定します。バージョンは明示します。同じ場所の `start`、`stop`、`restart` で管理します。`upgrade` の前に停止して[バックアップ](operations.md)し、全手順で同じディレクトリ変数を使います。

---

← [デスクトップ版と Android 版](install.md)　 · 　[Docker と Kubernetes へのデプロイ](deploy.md) →
