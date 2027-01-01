**[Wivre](../../README.zh-CN.md)**  /  [Wivre 使用指南](index.md)  /  03

[English](../en/deploy.md) · **简体中文** · [日本語](../ja/deploy.md) · [한국어](../ko/deploy.md) · [Español](../es/deploy.md) · [繁體中文](../zh-TW/deploy.md) · [Français](../fr/deploy.md) · [Русский](../ru/deploy.md)

# Docker 与 Kubernetes 部署

Beta 29 目前为候选版。公开下载、Docker 示例和服务器安装命令仍指向已发布的 Beta 28。下文新增的操作需要 Beta 29。

Wivre 镜像发布到 [GitHub Container Registry](https://github.com/tinelese/wivre/pkgs/container/wivre)，支持 `linux/amd64` 和 `linux/arm64`。试用时可指定版本标签。需要部署结果可复现时，请锁定多架构索引摘要。Beta 不会改动 `latest`。

## 用 SQLite 快速部署

将 [compose.yaml](../../deploy/compose.yaml) 保存到独立目录。在装有 Docker 与 Compose v2 的主机上进入该目录，执行以下命令。配置已包含控制台、健康检查和持久化命名卷。

```sh
docker compose up -d --wait
docker compose exec wivre wivre doctor --json
```

在主机上打开 `http://127.0.0.1:8090/`，先创建所有者，再考虑对外开放。远程服务器可先建立 SSH 隧道。服务健康但尚未初始化时，`doctor` 仍会返回 `isInitialized: false`。

```sh
ssh -N -L 8090:127.0.0.1:8090 user@gateway.example.org
```

宿主机只绑定回环地址。容器内 Wivre 监听 `0.0.0.0:8090`，以 `65532:65532` 身份运行，写入 `/data`。保留 Compose 项目名，确保 `wivre_data` 仍指向原卷。执行 `docker compose down` 停止，保留数据卷。SQLite 只运行一个写入实例。

## Docker CLI

也可以直接用 Docker 运行，和 Compose 任选一种。下面的命令会把数据库保存在独立卷 `wivre_standalone` 中。用 `docker stop wivre` 停止容器，用 `docker start wivre` 重新启动。

```sh
docker run -d --name wivre --restart unless-stopped \
  -p 127.0.0.1:8090:8090 -v wivre_standalone:/data \
  -e WIVRE_SERVER_HOST=0.0.0.0 -e WIVRE_SERVER_PORT=8090 \
  -e WIVRE_DB_DIALECT=sqlite3 \
  -e 'WIVRE_DB_DSN=file:/data/wivre.db?cache=shared&_fk=1&_pragma=journal_mode(WAL)' \
  ghcr.io/tinelese/wivre:1.0.0-beta28
docker inspect -f '{{.State.Health.Status}}' wivre
```

如果状态为 `starting`，请稍等片刻，重复最后一条命令。看到 `healthy` 后运行 `docker exec wivre wivre doctor --json` 检查网关。

## 离线安装

如果主机无法访问 GHCR，请从[同一版发布页](https://github.com/tinelese/wivre/releases)下载 `compose.yaml`、`SHA256SUMS` 和对应的镜像压缩包。先核对压缩包和 Compose 文件的校验值，再传到目标主机。按 Docker 主机的架构把 `ARCH` 换成 `amd64` 或 `arm64`。首次部署 SQLite 时，在这两个文件所在的目录执行以下命令。

```sh
docker load -i wivre-container-1.0.0-beta28-linux-ARCH.tar.gz
docker compose up -d --pull never --wait
docker compose exec wivre wivre doctor --json
```

## PostgreSQL

PostgreSQL 使用仓库根目录的 [docker-compose.yml](../../docker-compose.yml)。旁边放一份 UID 65532 可读的 `config.yml`，新实例可只写 `{}`。将 `DB_PASSWORD` 和 `POSTGRES_IMAGE` 放入服务环境或权限受限的 `.env` 文件。新部署可选 PostgreSQL 17 Alpine，例如 `postgres:17-alpine`。

```sh
docker compose -f docker-compose.yml up -d --wait
docker compose -f docker-compose.yml exec wivre wivre doctor --json
```

**已有 PostgreSQL 卷** · 保留原项目名、`postgres_data`、凭据和 PostgreSQL 主版本。切换数据库引擎或跨主版本须单独迁移。外部媒体和备份要保存在容器之外。

## HTTPS 与子路径

要部署在 `/studio` 下，设置 `WIVRE_SERVER_BASE_PATH=/studio`，代理转发时保留前缀。验证 `/studio/health` 和 `/studio/meta/wivre.json`。[Nginx 示例](../../deploy/nginx.conf)要求代理容器与名为 `wivre` 的网关服务处于同一网络，证书和私钥挂载到 `/etc/nginx/ssl`。保留 [WebSocket 升级头](https://nginx.org/en/docs/http/websocket.html)，关闭 SSE 缓冲。

## 固定版本与升级

```sh
docker buildx imagetools inspect ghcr.io/tinelese/wivre:1.0.0-beta28
```

在 Compose 项目的 `.env` 中设置 `WIVRE_IMAGE=ghcr.io/tinelese/wivre@DIGEST`。把 `DIGEST` 换成顶层 `Digest` 的完整值，保留一个 `sha256:` 前缀。先备份实例，在同一 Compose 项目中拉取镜像并重建网关。核对登录、模型和一条历史请求。保留旧摘要及升级前的快照，详见[备份与恢复](operations.md)。

```sh
docker compose pull wivre
docker compose up -d --wait wivre
docker compose exec wivre wivre doctor --json
```

## Kubernetes · Helm

[Helm Chart](../../deploy/helm) 默认从 Secret `wivre-postgres` 的 `password` 键读取 PostgreSQL 密码。外部数据库请选择 [values-production.yaml](../../deploy/helm/values-production.yaml)，提供 Secret `wivre-db` 的 `dsn` 键。单实例 SQLite 可在源码根目录运行以下命令。请结合集群验证存储类、备份和入口策略。

```sh
helm install wivre ./deploy/helm -f ./deploy/helm/values-sqlite.yaml --wait
kubectl port-forward svc/wivre 8090:8090
```

---

← [命令行](cli.md)　 · 　[接入客户端](clients.md) →
