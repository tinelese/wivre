**[Wivre](../../README.md)**  /  [Wivre guide](index.md)  /  03

**English** · [简体中文](../zh/deploy.md) · [日本語](../ja/deploy.md) · [한국어](../ko/deploy.md) · [Español](../es/deploy.md) · [繁體中文](../zh-TW/deploy.md) · [Français](../fr/deploy.md) · [Русский](../ru/deploy.md)

# Docker and Kubernetes

Beta 29 is a preview build. The public downloads, Docker examples and server install commands use Beta 28 until the next release. The new controls below require Beta 29.

Wivre images are published to [GitHub Container Registry](https://github.com/tinelese/wivre/pkgs/container/wivre) for `linux/amd64` and `linux/arm64`. Use a version tag for evaluation and pin the index digest for reproducible deployments. A beta never moves `latest`.

## Start with SQLite

Save [compose.yaml](../../deploy/compose.yaml) to a dedicated directory on a host with Docker and Compose v2. Run the following commands there. The file includes the console, health check and a persistent named volume.

```sh
docker compose up -d --wait
docker compose exec wivre wivre doctor --json
```

Open `http://127.0.0.1:8090/` on the host and create the owner before exposing the service. For a remote server, open an SSH tunnel first. On a healthy gateway, `doctor` can still report `isInitialized: false` until setup is complete.

```sh
ssh -N -L 8090:127.0.0.1:8090 user@gateway.example.org
```

The host binds to loopback. Inside the container Wivre listens on `0.0.0.0:8090`, runs as `65532:65532` and writes to `/data`. Keep the same Compose project name so `wivre_data` resolves to the existing volume. Stop with `docker compose down` and keep the volumes. Run a single writer for SQLite.

## Docker CLI

To run without Compose, use the following commands instead. Docker stores the database in a separate volume named `wivre_standalone`. Use `docker stop wivre` and `docker start wivre` to stop and restart this container.

```sh
docker run -d --name wivre --restart unless-stopped \
  -p 127.0.0.1:8090:8090 -v wivre_standalone:/data \
  -e WIVRE_SERVER_HOST=0.0.0.0 -e WIVRE_SERVER_PORT=8090 \
  -e WIVRE_DB_DIALECT=sqlite3 \
  -e 'WIVRE_DB_DSN=file:/data/wivre.db?cache=shared&_fk=1&_pragma=journal_mode(WAL)' \
  ghcr.io/tinelese/wivre:1.0.0-beta28
docker inspect -f '{{.State.Health.Status}}' wivre
```

When the status changes from `starting` to `healthy`, run `docker exec wivre wivre doctor --json` to check the gateway.

## Offline installation

If the host cannot reach GHCR, download `compose.yaml`, `SHA256SUMS` and the matching container archive from the [same release](https://github.com/tinelese/wivre/releases). Verify the archive and Compose file before transferring them. Replace `ARCH` with `amd64` or `arm64` for the Docker host. For a fresh SQLite deployment, run these commands in the directory containing both files.

```sh
docker load -i wivre-container-1.0.0-beta28-linux-ARCH.tar.gz
docker compose up -d --pull never --wait
docker compose exec wivre wivre doctor --json
```

## PostgreSQL

Use [docker-compose.yml](../../docker-compose.yml) at the repository root for PostgreSQL. Place a readable `config.yml` beside it. For a new instance the file may contain just `{}`. Grant UID 65532 read access. Store `DB_PASSWORD` and `POSTGRES_IMAGE` in the service environment or a private `.env` file. Pick a PostgreSQL 17 Alpine image for a new deployment, for example `postgres:17-alpine`.

```sh
docker compose -f docker-compose.yml up -d --wait
docker compose -f docker-compose.yml exec wivre wivre doctor --json
```

**Existing PostgreSQL volumes** · Preserve the original project name, `postgres_data`, credentials and PostgreSQL major version. A change of database engine or major version requires a separate migration. Keep external media and backups outside the container.

## HTTPS and subpaths

Set `WIVRE_SERVER_BASE_PATH=/studio` for a deployment under `/studio`. Keep the prefix when forwarding. Verify `/studio/health` and `/studio/meta/wivre.json`. The [Nginx example](../../deploy/nginx.conf) expects a container on the same network, a gateway service named `wivre` and your certificate and key under `/etc/nginx/ssl`. Preserve [WebSocket upgrades](https://nginx.org/en/docs/http/websocket.html) and keep SSE buffering off.

## Pin and upgrade

```sh
docker buildx imagetools inspect ghcr.io/tinelese/wivre:1.0.0-beta28
```

In the Compose project’s `.env` file, set `WIVRE_IMAGE=ghcr.io/tinelese/wivre@DIGEST`. Replace `DIGEST` with the entire top-level `Digest`, including `sha256:` once. Back up the instance. In the same Compose project, pull and recreate the gateway, then check owner login, models and one historical request. Keep the previous digest with the pre-upgrade snapshot. See [Backup and recovery](operations.md).

```sh
docker compose pull wivre
docker compose up -d --wait wivre
docker compose exec wivre wivre doctor --json
```

## Kubernetes · Helm

The [Helm chart](../../deploy/helm) uses a PostgreSQL Secret named `wivre-postgres` with key `password` by default. For an external database, use [values-production.yaml](../../deploy/helm/values-production.yaml) and provide `wivre-db` with key `dsn`. For one persistent SQLite writer, use the following command from a checkout. Verify storage class, backup and ingress policies in your cluster.

```sh
helm install wivre ./deploy/helm -f ./deploy/helm/values-sqlite.yaml --wait
kubectl port-forward svc/wivre 8090:8090
```

---

← [Command line](cli.md)　 · 　[Connect a client](clients.md) →
