<p align="center">
  <img src="frontend/public/wivre-mark.png" width="82" alt="">
</p>

<h1 align="center">Wivre</h1>

<p align="center">個人でもチームでも使える、セルフホスト型の AI ゲートウェイ。</p>

<p align="center" class="languages">
  <a href="README.md" lang="en">English</a>&nbsp;·
  <a href="README.zh-CN.md" lang="zh-CN">简体中文</a>&nbsp;·
  <a href="README.ja-JP.md" lang="ja" aria-current="true"><strong>日本語</strong></a>&nbsp;·
  <a href="README.ko-KR.md" lang="ko">한국어</a>&nbsp;·
  <a href="README.es-ES.md" lang="es">Español</a>&nbsp;·
  <a href="README.zh-TW.md" lang="zh-TW">繁體中文</a>&nbsp;·
  <a href="README.fr-FR.md" lang="fr">Français</a>&nbsp;·
  <a href="README.ru-RU.md" lang="ru">Русский</a>
</p>

<p align="center" class="actions">
  <a href="https://github.com/tinelese/wivre/releases"><strong>ベータ版をダウンロード</strong></a>&nbsp;·
  <a href="docs/ja/index.md">ガイドを読む</a>&nbsp;·
  <a href="docs/ja/deploy.md">サーバーにデプロイ</a>&nbsp;·
  <a href="docs/ja/extensions.md">拡張機能を作る</a>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/showcase-ja-overview-dark.png">
    <img src="docs/assets/showcase-ja-overview-light.png" alt="Wivre のチームワークスペース。最近のリクエストと失敗したリクエスト、クライアントの接続先が表示されている。" width="100%">
  </picture>
</p>

<p align="center">
  模擬プロバイダーに送った 3 件のリクエストのうち、2 件が成功しました。失敗した 1 件の詳細は概要画面から直接開けます。<br>
  <a href="docs/assets/showcase-ja-overview-light.png">原寸表示 · ライト</a> · <a href="docs/assets/showcase-ja-overview-dark.png">原寸表示 · ダーク</a>
</p>

1 つのゲートウェイから OpenAI、Anthropic、Gemini の各 API に接続できます。プロバイダーを一度設定すれば、ツールごとに専用のプロジェクトキーを発行できます。リクエストに失敗した場合は、Wivre がどのチャンネルをどの順番で試したかを確認できます。[具体例を見る](docs/ja/gateway.md)。

管理画面は日本語、韓国語、簡体字中国語、英語、スペイン語、ロシア語、フランス語に対応しています。画面のデータはサンプルです。

## Wivre をどこで動かすか

| 環境 | 使い始めるには |
|---|---|
| **デスクトップ** | [Windows x64、macOS ユニバーサル版、Linux x64](docs/ja/install.md) · 手元で実行することも、HTTPS 経由でリモートのゲートウェイを管理することもできます。 |
| **Android** | Android 7.0 以降で使う [APK を選択](docs/ja/install.md) · スマートフォン上で実行するか、リモートのゲートウェイを管理します。 |
| **ターミナル** | [Linux、macOS、Windows 向け CLI](docs/ja/cli.md) · サービスを起動したり、スクリプトからゲートウェイに問い合わせたりできます。 |
| **サーバー** | [Docker Compose](deploy/compose.yaml) · [PostgreSQL](docker-compose.yml) · [Kubernetes](deploy/helm/) · [systemd](deploy/VPS-LOOPBACK.md) |

**Beta 30** · [パッケージと SHA-256](https://github.com/tinelese/wivre/releases/tag/v1.0.0-beta30) · [変更履歴](CHANGELOG.md) · [検証範囲](WIVRE-STATUS.md)

[AxonHub からチャンネルを移行](plugins/migration/axonhub-channels/README.md) · [公開プラグインと開発ガイド](https://github.com/tinelese/wivre-plugins/blob/main/README.ja-JP.md)

オフラインで読むには、`wivre-manual-1.0.0-beta30.zip` をすべて展開し、`index.html` を開きます。

> **インストール前の確認**　このガイドは `v1.0.0-beta30` 向けです。同じリリースの `SHA256SUMS` でダウンロードしたファイルを検証してください。デスクトップ版と CLI に正式な発行元署名はなく、macOS 版は Apple の公証を受けていません。Android 版はデバッグ証明書を使用し、ベータ版ごとに別のプロファイルを作成します。

> **更新前の準備**　[アプリとデータをバックアップ](docs/ja/operations.md)してください。以前の Wivre データベースを開くと、そのまま更新される場合があります。新規インストールには空のプロファイルを使います。Wivre は AxonHub のデータベースを開きません。

## 手元でゲートウェイを起動する

以下の 3 つの方法はいずれもポート 8090 を使うため、1 つだけ選びます。起動後に <http://127.0.0.1:8090/> を開き、ほかのユーザーに公開する前にオーナーアカウントを作成してください。デスクトップ版と Android 版の既定の接続先は、それぞれの端末の `127.0.0.1:18090` です。

### Docker Compose

専用のディレクトリに [compose.yaml](deploy/compose.yaml) を保存します。Docker と Compose v2 をインストールしたら、そのディレクトリでゲートウェイを起動し、動作状況を確認します。

```sh
docker compose up -d --wait
docker compose exec wivre wivre doctor --json
```

オーナーアカウントを作成するまでは、ゲートウェイが正常に動作していても `isInitialized` は `false` になります。

SQLite のデータは `wivre_data` ボリュームに保存されます。Compose のプロジェクト名は変えず、書き込むインスタンスは 1 つだけにします。`docker compose down` でボリュームを残したまま停止できます。

[GHCR のイメージ](https://github.com/tinelese/wivre/pkgs/container/wivre) は `linux/amd64` と `linux/arm64` に対応しています。[オフラインでインストールする](docs/ja/deploy.md#オフラインでインストールする)場合は、同じリリースのコンテナアーカイブと Compose ファイルを使ってください。

### Docker CLI

Compose を使わずに起動する場合は、代わりに次のコマンドを実行します。データベースは専用のボリューム `wivre_standalone` に保存されます。コンテナは `docker stop wivre` で停止し、`docker start wivre` で再開できます。

```sh
docker run -d --name wivre --restart unless-stopped \
  -p 127.0.0.1:8090:8090 -v wivre_standalone:/data \
  -e WIVRE_SERVER_HOST=0.0.0.0 -e WIVRE_SERVER_PORT=8090 \
  -e WIVRE_DB_DIALECT=sqlite3 \
  -e 'WIVRE_DB_DSN=file:/data/wivre.db?cache=shared&_fk=1&_pragma=journal_mode(WAL)' \
  ghcr.io/tinelese/wivre:1.0.0-beta30
docker inspect -f '{{.State.Health.Status}}' wivre
```

状態が `starting` の間は、少し待って最後のコマンドを再実行します。`healthy` になったら `docker exec wivre wivre doctor --json` でゲートウェイを確認します。

### コマンドライン

お使いの環境向けの [CLI アーカイブ](https://github.com/tinelese/wivre/releases) を展開し、`wivre` のあるディレクトリを `PATH` に追加します。自分だけがアクセスできるディレクトリを新しく作り、その中で実行します。

```sh
wivre init
wivre config validate
wivre serve
```

次回からは同じディレクトリで `wivre serve` を実行します。既存のゲートウェイに接続する場合は初期化を省き、末尾に `/v1` を付けずにルート URL を `WIVRE_URL` に設定します。リモート接続には HTTPS を使います。

## プロバイダーを接続してキーを発行する

**プロバイダー** でアカウントを追加し、プロバイダーがサポートする認証方法を選びます。そのアカウントで利用できるモデルを選択し、チャンネルを保存して有効にします。

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/showcase-ja-channels-dark.png">
    <img src="docs/assets/showcase-ja-channels-light.png" alt="Wivre のプロバイダーとチャンネルの設定画面。接続するアカウントと利用するモデルを選択できる。" width="100%">
  </picture>
</p>

<p align="center">
  チャンネルは、プロバイダーのアカウントと、そのアカウントで利用できるモデルを結び付けます。プロバイダーの認証情報はチャンネルにだけ保存してください。<br>
  4 つの緑のチェックは、テスト用プロバイダーでウェブ検索、Alpha 検索、画像生成、画像編集のすべてに成功したことを示します。<br>
  <a href="docs/assets/showcase-ja-channels-light.png">原寸表示 · ライト</a> · <a href="docs/assets/showcase-ja-channels-dark.png">原寸表示 · ダーク</a>
</p>

利用するプロジェクトに切り替え、**API キー** でクライアントごとにプロジェクトキーを発行します。各クライアントには専用のキーだけを渡してください。

## 最初のリクエストを送る

Docker でゲートウェイを起動した場合は、先にホストに CLI をインストールします。別のターミナルを開き、[プロジェクトキーを `WIVRE_API_KEY` に安全に設定](docs/ja/clients.md)します。次のコマンドを 1 行ずつ実行してください。`wivre models` の一覧から Chat Completions に対応するモデルを選び、その ID で `MODEL_ID` を置き換えます。入力を求められたら短いプロンプトを送ります。

> **事前にプロバイダーの料金をご確認ください。** テストでも実際のリクエストでも料金が発生する場合があります。

```sh
wivre models
wivre ask --model MODEL_ID
wivre usage --json
```

概要画面で **クライアントを接続** を開くと、設定をコピーできます。ゲートウェイをサブパスに配置した場合は、URL にそのパスを残してください。[クライアント別の設定例](docs/ja/clients.md)。

| クライアント | ローカルゲートウェイのベース URL |
|---|---|
| Wivre CLI · Claude Code | `http://127.0.0.1:8090` |
| Codex · OpenAI SDK · Cursor | `http://127.0.0.1:8090/v1` |
| Gemini REST | `http://127.0.0.1:8090/v1beta` |

## リクエストを追跡して使用量を確かめる

**リクエスト** でリクエストを開き、Wivre が試したチャンネル、各試行の所要時間、保存されている応答を確認します。**ゲートウェイの使用量** で同じプロジェクトと期間を指定し、リクエスト数と使用記録を照合します。

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/showcase-ja-usage-dark.png">
    <img src="docs/assets/showcase-ja-usage-light.png" alt="ゲートウェイの使用量。リクエスト 3 件のうち 2 件が成功し、2 件の使用記録は計 120 トークン。" width="100%">
  </picture>
</p>

<p align="center">
  使用量が報告されたのは成功した 2 件だけです。各 60 トークンで、合計は 120 トークンです。<br>
  <a href="docs/assets/showcase-ja-usage-light.png">原寸表示 · ライト</a> · <a href="docs/assets/showcase-ja-usage-dark.png">原寸表示 · ダーク</a>
</p>

`wivre usage --json` には、現在のキーの累計が表示されます。`request_count` は使用記録の件数です。単価がない場合、費用は不明です。一部の記録にしか単価がない場合は、その分の小計が表示されます。[リクエストと費用の集計方法を見る](docs/ja/gateway.md)。

## ガイドとリファレンス

| 目的 | 関連資料 |
|---|---|
| ゲートウェイの運用 | [ルーティングと料金](docs/ja/gateway.md) · [ストレージ](STORAGE.md) · [復元](RECOVERY.md) |
| プロバイダー機能の拡張 | [最初のパッケージ](docs/ja/extensions.md) · [プロバイダーの残量](docs/ja/quota.md) · [フックとページ](docs/ja/sdk.md) · [署名と公開](docs/ja/publishing.md) |
| クライアントの接続 | [API ルート](docs/ja/reference.md) · [詳しいガイド（英語）](docs/en/advanced.md) |
| 開発への参加 | [ソースコードガイド](docs/ja/development.md) · [ビルド手順](BUILDING.md) · [Android](android/README.md) · [問題の報告](https://github.com/tinelese/wivre/issues/new/choose) · [セキュリティ上の問題を非公開で報告](SECURITY.md) |

## Star History

<p align="center">Wivre の GitHub スター数の推移を <a href="https://www.star-history.com/?repos=tinelese%2Fwivre&amp;type=date&amp;legend=top-left">Star History</a> で確認できます。</p>

<!-- live-chart -->
<p align="center">
  <a href="https://www.star-history.com/?repos=tinelese%2Fwivre&amp;type=date&amp;legend=top-left">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/chart?repos=tinelese/wivre&amp;type=date&amp;theme=dark&amp;legend=top-left">
      <img src="https://api.star-history.com/chart?repos=tinelese/wivre&amp;type=date&amp;legend=top-left" alt="GitHub で Wivre が獲得したスター数の日ごとの推移。" width="560">
    </picture>
  </a>
</p>
<!-- /live-chart -->

## 謝辞とライセンス

Wivre は [AxonHub のソースコードのスナップショット](MODIFICATIONS.md)を基に、独立して開発・保守されています。元の著作者と各コンポーネントのライセンスについては、[NOTICE](NOTICE)、[メインライセンス](LICENSE)、[LLM モジュールのライセンス](llm/LICENSE)、[フロントエンドの第三者表記](frontend/THIRD-PARTY-NOTICES.md)をご覧ください。
