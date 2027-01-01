**[Wivre](../../README.zh-TW.md)**  /  [Wivre 使用指南](index.md)  /  03

[English](../en/deploy.md) · [简体中文](../zh/deploy.md) · [日本語](../ja/deploy.md) · [한국어](../ko/deploy.md) · [Español](../es/deploy.md) · **繁體中文** · [Français](../fr/deploy.md) · [Русский](../ru/deploy.md)

# Docker 與 Kubernetes 部署

Beta 29 目前為候選版。公開下載、Docker 範例及伺服器安裝指令仍使用已發布的 Beta 28。以下新增的操作需要 Beta 29。

Wivre 映像檔發佈於 [GitHub Container Registry](https://github.com/tinelese/wivre/pkgs/container/wivre)，支援 `linux/amd64` 與 `linux/arm64`。試用時可指定版本標籤。若需重現相同部署，請固定多架構索引的摘要。Beta 版不會變更 `latest`。

## 使用 SQLite 部署

將 [compose.yaml](../../deploy/compose.yaml) 存入專用目錄。在裝有 Docker 與 Compose v2 的主機上切換至該目錄，執行以下指令。設定已包含管理介面、健康檢查及具名的持久化磁碟區。

```sh
docker compose up -d --wait
docker compose exec wivre wivre doctor --json
```

在主機開啟 `http://127.0.0.1:8090/`，先建立擁有者再開放對外連線。遠端伺服器可先建立 SSH 通道。即使服務健康，初始化完成前 `doctor` 仍會顯示 `isInitialized: false`。

```sh
ssh -N -L 8090:127.0.0.1:8090 user@gateway.example.org
```

主機只綁定回送位址。容器內 Wivre 監聽 `0.0.0.0:8090`，使用 `65532:65532` 身分執行並寫入 `/data`。請維持 Compose 專案名稱，讓 `wivre_data` 繼續指向原磁碟區。以 `docker compose down` 停止並保留磁碟區。SQLite 僅允許一個執行個體寫入。

## Docker CLI

也可以直接使用 Docker，與 Compose 擇一即可。以下指令會將資料庫儲存在獨立的磁碟區 `wivre_standalone`。使用 `docker stop wivre` 停止容器，使用 `docker start wivre` 重新啟動。

```sh
docker run -d --name wivre --restart unless-stopped \
  -p 127.0.0.1:8090:8090 -v wivre_standalone:/data \
  -e WIVRE_SERVER_HOST=0.0.0.0 -e WIVRE_SERVER_PORT=8090 \
  -e WIVRE_DB_DIALECT=sqlite3 \
  -e 'WIVRE_DB_DSN=file:/data/wivre.db?cache=shared&_fk=1&_pragma=journal_mode(WAL)' \
  ghcr.io/tinelese/wivre:1.0.0-beta28
docker inspect -f '{{.State.Health.Status}}' wivre
```

如果狀態為 `starting`，請稍候再執行最後一行。看到 `healthy` 後執行 `docker exec wivre wivre doctor --json` 檢查閘道。

## 離線安裝

若主機無法連上 GHCR，請從[同一版本的發行頁面](https://github.com/tinelese/wivre/releases)下載 `compose.yaml`、`SHA256SUMS` 和對應的映像檔壓縮包。核對壓縮包與 Compose 檔案的校驗值後，再傳到目標主機。請依 Docker 主機的架構，將 `ARCH` 換成 `amd64` 或 `arm64`。首次使用 SQLite 部署時，請在這兩個檔案所在的目錄執行下列指令。

```sh
docker load -i wivre-container-1.0.0-beta28-linux-ARCH.tar.gz
docker compose up -d --pull never --wait
docker compose exec wivre wivre doctor --json
```

## PostgreSQL

PostgreSQL 請使用儲存庫根目錄的 [docker-compose.yml](../../docker-compose.yml)。在同一目錄放入 UID 65532 可讀取的 `config.yml`，新環境可只填 `{}`。將 `DB_PASSWORD` 與 `POSTGRES_IMAGE` 存入服務環境或限制存取的 `.env` 檔案。新部署可選 `postgres:17-alpine`。

```sh
docker compose -f docker-compose.yml up -d --wait
docker compose -f docker-compose.yml exec wivre wivre doctor --json
```

**現有 PostgreSQL 磁碟區** · 保留原專案名稱、`postgres_data`、憑證與 PostgreSQL 主要版本。變更資料庫引擎或跨主要版本時須另行移轉。外部媒體與備份請存放在容器之外。

## HTTPS 與子路徑

若部署在 `/studio` 下，請設定 `WIVRE_SERVER_BASE_PATH=/studio`，並在轉送時保留前綴。驗證 `/studio/health` 與 `/studio/meta/wivre.json`。[Nginx 範例](../../deploy/nginx.conf)假設代理容器與 `wivre` 服務位於相同網路，憑證及私鑰掛載於 `/etc/nginx/ssl`。保留 [WebSocket 升級標頭](https://nginx.org/en/docs/http/websocket.html)，並關閉 SSE 緩衝。

## 固定版本與升級

```sh
docker buildx imagetools inspect ghcr.io/tinelese/wivre:1.0.0-beta28
```

在 Compose 專案的 `.env` 設定 `WIVRE_IMAGE=ghcr.io/tinelese/wivre@DIGEST`。將 `DIGEST` 換成最上層 `Digest` 的完整值，保留一個 `sha256:` 前綴。先備份，再於同一個 Compose 專案中拉取映像檔並重建閘道。確認擁有者可登入、模型清單正常，並開啟一筆歷史請求。請一併保留舊摘要與升級前的快照，詳見[備份與還原](operations.md)。

```sh
docker compose pull wivre
docker compose up -d --wait wivre
docker compose exec wivre wivre doctor --json
```

## Kubernetes · Helm

[Helm Chart](../../deploy/helm) 預設從 Secret `wivre-postgres` 的 `password` 鍵讀取 PostgreSQL 密碼。外部資料庫請用 [values-production.yaml](../../deploy/helm/values-production.yaml)，並提供 Secret `wivre-db` 的 `dsn` 鍵。單一 SQLite 執行個體可在原始碼根目錄執行下列指令。請在叢集中確認儲存類別、備份與 Ingress 原則。

```sh
helm install wivre ./deploy/helm -f ./deploy/helm/values-sqlite.yaml --wait
kubectl port-forward svc/wivre 8090:8090
```

---

← [命令列](cli.md)　 · 　[連接用戶端](clients.md) →
