**[Wivre](../../README.ja-JP.md)**  /  [Wivre ガイド](index.md)  /  03

[English](../en/deploy.md) · [简体中文](../zh/deploy.md) · **日本語** · [한국어](../ko/deploy.md) · [Español](../es/deploy.md) · [繁體中文](../zh-TW/deploy.md) · [Français](../fr/deploy.md) · [Русский](../ru/deploy.md)

# Docker と Kubernetes へのデプロイ

Beta 29 はリリース候補です。一般公開のダウンロード、Docker の例、サーバーのインストールコマンドはリリース済みの Beta 28 を使います。新しい操作には Beta 29 が必要です。

Wivre のコンテナイメージは [GitHub Container Registry](https://github.com/tinelese/wivre/pkgs/container/wivre) で `linux/amd64` と `linux/arm64` 向けに配布します。試用にはバージョンタグを使い、同一構成を再現するときはマルチアーキテクチャのインデックスダイジェストを固定します。ベータ版の公開で `latest` は変わりません。

## SQLite で始める

Docker と Compose v2 があるホストで、専用ディレクトリに [compose.yaml](../../deploy/compose.yaml) を保存してから以下を実行します。管理画面、ヘルスチェック、永続化用の名前付きボリュームが設定済みです。

```sh
docker compose up -d --wait
docker compose exec wivre wivre doctor --json
```

ホスト上の `http://127.0.0.1:8090/` でオーナーを作成してから外部に公開します。リモートサーバーでは先に SSH トンネルを開きます。正常稼働中でも、設定完了前に `doctor` を実行すると `isInitialized: false` と表示されます。

```sh
ssh -N -L 8090:127.0.0.1:8090 user@gateway.example.org
```

ホスト側の公開先はループバックだけです。コンテナ内では `65532:65532` で起動し、`0.0.0.0:8090` で待ち受け、`/data` に書き込みます。既存の `wivre_data` を参照するには Compose のプロジェクト名を維持します。停止には `docker compose down` を使い、ボリュームは残してください。SQLite の書き込み元は 1 インスタンスに限定します。

## Docker CLI

Compose を使わずに起動する場合は、代わりに次のコマンドを実行します。データベースは専用のボリューム `wivre_standalone` に保存されます。コンテナは `docker stop wivre` で停止し、`docker start wivre` で再開できます。

```sh
docker run -d --name wivre --restart unless-stopped \
  -p 127.0.0.1:8090:8090 -v wivre_standalone:/data \
  -e WIVRE_SERVER_HOST=0.0.0.0 -e WIVRE_SERVER_PORT=8090 \
  -e WIVRE_DB_DIALECT=sqlite3 \
  -e 'WIVRE_DB_DSN=file:/data/wivre.db?cache=shared&_fk=1&_pragma=journal_mode(WAL)' \
  ghcr.io/tinelese/wivre:1.0.0-beta28
docker inspect -f '{{.State.Health.Status}}' wivre
```

状態が `starting` の間は、少し待って最後のコマンドを再実行します。`healthy` になったら `docker exec wivre wivre doctor --json` でゲートウェイを確認します。

## オフラインでインストールする

ホストから GHCR に接続できない場合は、[同じリリース](https://github.com/tinelese/wivre/releases)から `compose.yaml`、`SHA256SUMS` と対象のイメージアーカイブをダウンロードします。アーカイブと Compose ファイルのチェックサムを確認してからホストに転送します。`ARCH` は Docker ホストに合わせて `amd64` または `arm64` に置き換えます。SQLite で新規にセットアップする場合は、両方のファイルを置いたディレクトリで次のコマンドを実行します。

```sh
docker load -i wivre-container-1.0.0-beta28-linux-ARCH.tar.gz
docker compose up -d --pull never --wait
docker compose exec wivre wivre doctor --json
```

## PostgreSQL

PostgreSQL にはリポジトリ直下の [docker-compose.yml](../../docker-compose.yml) を使います。同じ場所に UID 65532 が読める `config.yml` を置きます。新規なら内容は `{}` だけでも構いません。`DB_PASSWORD` と `POSTGRES_IMAGE` はサービスの環境変数またはアクセスを制限した `.env` に設定します。新規構築の例は `postgres:17-alpine` です。

```sh
docker compose -f docker-compose.yml up -d --wait
docker compose -f docker-compose.yml exec wivre wivre doctor --json
```

**既存の PostgreSQL ボリューム** · 元のプロジェクト名、`postgres_data`、認証情報、PostgreSQL のメジャーバージョンを維持します。データベースの種類やメジャーバージョンの変更には別途移行が必要です。外部メディアとバックアップはコンテナ外に保管してください。

## HTTPS とサブパス

`/studio` 配下で使う場合は `WIVRE_SERVER_BASE_PATH=/studio` を設定し、転送時にも接頭辞を残します。`/studio/health` と `/studio/meta/wivre.json` を確認します。[Nginx の構成例](../../deploy/nginx.conf)では、プロキシと `wivre` サービスを同じネットワークに置き、証明書と鍵を `/etc/nginx/ssl` にマウントします。[WebSocket のアップグレード](https://nginx.org/en/docs/http/websocket.html)を通し、SSE のバッファリングを無効にします。

## バージョン固定と更新

```sh
docker buildx imagetools inspect ghcr.io/tinelese/wivre:1.0.0-beta28
```

Compose プロジェクトの `.env` に `WIVRE_IMAGE=ghcr.io/tinelese/wivre@DIGEST` を設定します。`DIGEST` を最上位の `Digest` の値全体に置き換えます。`sha256:` は一度だけ含めます。バックアップ後、同じ Compose プロジェクトでイメージを取得してゲートウェイを再作成します。ログイン、モデル、過去のリクエストを確認します。旧ダイジェストと更新前のスナップショットを保存してください。詳しくは[バックアップと復元](operations.md)をご覧ください。

```sh
docker compose pull wivre
docker compose up -d --wait wivre
docker compose exec wivre wivre doctor --json
```

## Kubernetes · Helm

[Helm チャート](../../deploy/helm)は既定で Secret `wivre-postgres` の `password` から PostgreSQL パスワードを取得します。外部データベースでは [values-production.yaml](../../deploy/helm/values-production.yaml) と Secret `wivre-db` の `dsn` を使います。SQLite の永続ボリュームを 1 インスタンスで使う場合はリポジトリ直下で以下を実行します。ストレージクラス、バックアップ、Ingress の設定をクラスターで確認してください。

```sh
helm install wivre ./deploy/helm -f ./deploy/helm/values-sqlite.yaml --wait
kubectl port-forward svc/wivre 8090:8090
```

---

← [コマンドライン](cli.md)　 · 　[クライアントを接続する](clients.md) →
