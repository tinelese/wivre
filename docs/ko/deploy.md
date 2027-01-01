**[Wivre](../../README.ko-KR.md)**  /  [Wivre 사용 가이드](index.md)  /  03

[English](../en/deploy.md) · [简体中文](../zh/deploy.md) · [日本語](../ja/deploy.md) · **한국어** · [Español](../es/deploy.md) · [繁體中文](../zh-TW/deploy.md) · [Français](../fr/deploy.md) · [Русский](../ru/deploy.md)

# Docker 및 Kubernetes 배포

Beta 29는 출시 후보입니다. 공개 다운로드, Docker 예제, 서버 설치 명령은 배포된 Beta 28을 사용합니다. 아래의 새 기능을 사용하려면 Beta 29가 필요합니다.

Wivre 이미지는 [GitHub Container Registry](https://github.com/tinelese/wivre/pkgs/container/wivre)에서 `linux/amd64`와 `linux/arm64`용으로 제공합니다. 평가할 때는 버전 태그를 사용하고 같은 배포를 재현하려면 멀티 아키텍처 인덱스의 다이제스트를 고정하세요. 베타 버전은 `latest`를 변경하지 않습니다.

## SQLite로 시작하기

Docker와 Compose v2가 설치된 호스트의 전용 디렉터리에 [compose.yaml](../../deploy/compose.yaml)을 저장하고 그곳에서 다음 명령을 실행하세요. 콘솔, 상태 검사, 영구 저장용 명명된 볼륨이 포함됩니다.

```sh
docker compose up -d --wait
docker compose exec wivre wivre doctor --json
```

호스트에서 `http://127.0.0.1:8090/`을 열어 소유자를 만든 후 외부에 공개하세요. 원격 서버라면 먼저 SSH 터널을 여세요. 정상 동작 중에도 초기 설정 전에는 `doctor`에 `isInitialized: false`가 표시됩니다.

```sh
ssh -N -L 8090:127.0.0.1:8090 user@gateway.example.org
```

호스트에서는 루프백에만 바인딩합니다. 컨테이너 안에서는 `65532:65532`로 실행되며 `0.0.0.0:8090`에서 요청을 받고 `/data`에 기록합니다. 기존 `wivre_data` 볼륨을 계속 사용하려면 Compose 프로젝트 이름을 유지하세요. `docker compose down`으로 중지하고 볼륨은 보존하세요. SQLite에 쓰는 인스턴스는 하나만 실행하세요.

## Docker CLI

Compose 없이 Docker를 직접 사용하려면 위 명령 대신 아래 명령을 실행하세요. 데이터베이스는 별도 볼륨 `wivre_standalone`에 저장됩니다. 컨테이너를 중지하려면 `docker stop wivre`를, 다시 시작하려면 `docker start wivre`를 실행하세요.

```sh
docker run -d --name wivre --restart unless-stopped \
  -p 127.0.0.1:8090:8090 -v wivre_standalone:/data \
  -e WIVRE_SERVER_HOST=0.0.0.0 -e WIVRE_SERVER_PORT=8090 \
  -e WIVRE_DB_DIALECT=sqlite3 \
  -e 'WIVRE_DB_DSN=file:/data/wivre.db?cache=shared&_fk=1&_pragma=journal_mode(WAL)' \
  ghcr.io/tinelese/wivre:1.0.0-beta28
docker inspect -f '{{.State.Health.Status}}' wivre
```

상태가 `starting`이면 잠시 후 마지막 명령을 다시 실행하세요. `healthy`로 바뀌면 `docker exec wivre wivre doctor --json`으로 게이트웨이를 확인하세요.

## 오프라인 설치

호스트에서 GHCR에 연결할 수 없다면 [같은 릴리스](https://github.com/tinelese/wivre/releases)에서 `compose.yaml`, `SHA256SUMS`와 해당 아키텍처의 이미지 압축 파일을 받으세요. 압축 파일과 Compose 파일의 체크섬을 확인한 다음 호스트로 옮기세요. `ARCH`를 Docker 호스트에 맞게 `amd64` 또는 `arm64`로 바꾸세요. SQLite로 처음 배포할 때는 두 파일이 있는 디렉터리에서 다음 명령을 실행하세요.

```sh
docker load -i wivre-container-1.0.0-beta28-linux-ARCH.tar.gz
docker compose up -d --pull never --wait
docker compose exec wivre wivre doctor --json
```

## PostgreSQL

PostgreSQL에는 저장소 루트의 [docker-compose.yml](../../docker-compose.yml)을 사용하세요. 같은 위치에 UID 65532가 읽을 수 있는 `config.yml`을 두세요. 새 인스턴스라면 `{}`만 있어도 됩니다. `DB_PASSWORD`와 `POSTGRES_IMAGE`는 서비스 환경 변수 또는 접근을 제한한 `.env`에 저장하세요. 신규 배포 예시는 `postgres:17-alpine`입니다.

```sh
docker compose -f docker-compose.yml up -d --wait
docker compose -f docker-compose.yml exec wivre wivre doctor --json
```

**기존 PostgreSQL 볼륨** · 원래 프로젝트 이름과 `postgres_data`, 인증 정보, PostgreSQL 주 버전을 유지하세요. 데이터베이스 엔진이나 주 버전을 바꾸려면 별도 마이그레이션이 필요합니다. 외부 미디어와 백업은 컨테이너 밖에 보관하세요.

## HTTPS 및 하위 경로

`/studio`에 배포한다면 `WIVRE_SERVER_BASE_PATH=/studio`를 설정하고 프록시에서도 접두 경로를 유지하세요. `/studio/health`와 `/studio/meta/wivre.json`을 확인하세요. [Nginx 예시](../../deploy/nginx.conf)는 프록시와 `wivre` 서비스를 같은 네트워크에 두고 인증서와 키를 `/etc/nginx/ssl`에 마운트합니다. [WebSocket 업그레이드](https://nginx.org/en/docs/http/websocket.html)를 전달하고 SSE 버퍼링은 끄세요.

## 버전 고정 및 업그레이드

```sh
docker buildx imagetools inspect ghcr.io/tinelese/wivre:1.0.0-beta28
```

Compose 프로젝트의 `.env`에 `WIVRE_IMAGE=ghcr.io/tinelese/wivre@DIGEST`를 설정하세요. `DIGEST`를 최상위 `Digest` 전체 값으로 바꾸세요. `sha256:`은 한 번만 포함하세요. 백업 후 같은 Compose 프로젝트에서 이미지를 받아 게이트웨이를 다시 만드세요. 소유자 로그인, 모델 목록, 이전 요청 한 건을 확인하세요. 이전 다이제스트와 업그레이드 전 스냅샷을 함께 보관하세요. [백업 및 복구](operations.md)를 참고하세요.

```sh
docker compose pull wivre
docker compose up -d --wait wivre
docker compose exec wivre wivre doctor --json
```

## Kubernetes · Helm

[Helm 차트](../../deploy/helm)는 기본적으로 `wivre-postgres` Secret의 `password` 키에서 PostgreSQL 암호를 읽습니다. 외부 데이터베이스는 [values-production.yaml](../../deploy/helm/values-production.yaml)과 `wivre-db` Secret의 `dsn`을 사용하세요. 영구 볼륨이 있는 단일 SQLite 구성은 저장소 루트에서 아래 명령으로 설치합니다. 클러스터의 스토리지 클래스, 백업 및 인그레스 정책을 확인하세요.

```sh
helm install wivre ./deploy/helm -f ./deploy/helm/values-sqlite.yaml --wait
kubectl port-forward svc/wivre 8090:8090
```

---

← [명령줄](cli.md)　 · 　[클라이언트 연결](clients.md) →
