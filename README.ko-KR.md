<p align="center">
  <img src="frontend/public/wivre-mark.png" width="82" alt="">
</p>

<h1 align="center">Wivre</h1>

<p align="center">개인과 팀이 직접 호스팅하는 AI 게이트웨이로, 평소 쓰는 도구를 한곳에 연결하세요.</p>

<p align="center" class="languages">
  <a href="README.md" lang="en">English</a>&nbsp;·
  <a href="README.zh-CN.md" lang="zh-CN">简体中文</a>&nbsp;·
  <a href="README.ja-JP.md" lang="ja">日本語</a>&nbsp;·
  <a href="README.ko-KR.md" lang="ko" aria-current="true"><strong>한국어</strong></a>&nbsp;·
  <a href="README.es-ES.md" lang="es">Español</a>&nbsp;·
  <a href="README.zh-TW.md" lang="zh-TW">繁體中文</a>&nbsp;·
  <a href="README.fr-FR.md" lang="fr">Français</a>&nbsp;·
  <a href="README.ru-RU.md" lang="ru">Русский</a>
</p>

<p align="center" class="actions">
  <a href="https://github.com/tinelese/wivre/releases"><strong>베타 버전 다운로드</strong></a>&nbsp;·
  <a href="docs/ko/index.md">사용 가이드</a>&nbsp;·
  <a href="docs/ko/deploy.md">서버에 배포</a>&nbsp;·
  <a href="docs/ko/extensions.md">확장 기능 개발</a>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/showcase-ko-overview-dark.png">
    <img src="docs/assets/showcase-ko-overview-light.png" alt="Wivre 팀 작업 공간에 최근 요청과 실패한 요청, 클라이언트 연결 주소가 표시된 화면." width="100%">
  </picture>
</p>

<p align="center">
  모의 공급자에게 보낸 요청 3건 중 2건이 성공했습니다. 실패한 요청의 상세 정보는 개요 화면에서 바로 열 수 있습니다.<br>
  <a href="docs/assets/showcase-ko-overview-light.png">밝은 테마 원본 보기</a> · <a href="docs/assets/showcase-ko-overview-dark.png">어두운 테마 원본 보기</a>
</p>

게이트웨이 하나로 OpenAI, Anthropic, Gemini API에 연결하세요. 공급자를 한 번 설정하면 도구마다 별도의 프로젝트 키를 발급할 수 있습니다. 요청이 실패하면 Wivre가 어떤 채널을 어떤 순서로 시도했는지 확인할 수 있습니다. [예시 자세히 보기](docs/ko/gateway.md).

콘솔은 한국어, 일본어, 중국어 간체, 영어, 스페인어, 러시아어, 프랑스어를 지원합니다. 화면에는 예시 데이터를 사용했습니다.

## Wivre를 실행할 환경 선택하기

| 플랫폼 | 시작 방법 |
|---|---|
| **데스크톱** | [Windows x64, macOS 유니버설, Linux x64](docs/ko/install.md) · 로컬에서 실행하거나 HTTPS를 통해 원격 게이트웨이를 관리할 수 있습니다. |
| **Android** | Android 7.0 이상에 맞는 [APK 선택](docs/ko/install.md) · 휴대전화에서 실행하거나 원격 게이트웨이를 관리할 수 있습니다. |
| **터미널** | [Linux, macOS, Windows용 CLI](docs/ko/cli.md) · 서비스를 시작하거나 스크립트에서 게이트웨이를 조회할 수 있습니다. |
| **서버** | [Docker Compose](deploy/compose.yaml) · [PostgreSQL](docker-compose.yml) · [Kubernetes](deploy/helm/) · [systemd](deploy/VPS-LOOPBACK.md) |

**Beta 30** · [패키지와 SHA-256](https://github.com/tinelese/wivre/releases/tag/v1.0.0-beta30) · [변경 내역](CHANGELOG.md) · [검증 범위](WIVRE-STATUS.md)

[AxonHub 채널 이전](plugins/migration/axonhub-channels/README.md) · [공개 플러그인과 개발 가이드](https://github.com/tinelese/wivre-plugins/blob/main/README.ko-KR.md)

오프라인에서 읽으려면 `wivre-manual-1.0.0-beta30.zip`을 모두 압축 해제한 후 `index.html`을 여세요.

> **설치 전 확인 사항** 이 가이드는 `v1.0.0-beta30` 기준입니다. 같은 릴리스의 `SHA256SUMS`로 다운로드한 파일을 검증하세요. 데스크톱과 CLI 패키지에는 정식 배포자 서명이 없으며 macOS 앱은 Apple 공증을 받지 않았습니다. Android 앱은 디버그 인증서를 사용하며 베타 버전마다 별도 프로필을 만듭니다.

> **업그레이드 전에 [앱과 데이터를 백업하세요](docs/ko/operations.md).** 이전 Wivre 데이터베이스를 열면 데이터베이스가 업그레이드될 수 있습니다. 새로 설치할 때는 빈 프로필을 사용하세요. Wivre는 AxonHub 데이터베이스를 열지 않습니다.

## 로컬 게이트웨이 시작하기

아래 세 방법 모두 8090 포트를 사용하므로 한 가지만 선택하세요. 시작한 다음 <http://127.0.0.1:8090/>에서 소유자 계정을 만든 뒤 다른 사용자에게 게이트웨이를 공개하세요. 데스크톱과 Android 앱은 기본적으로 각 기기의 `127.0.0.1:18090`을 사용합니다.

### Docker Compose

[compose.yaml](deploy/compose.yaml)을 전용 디렉터리에 저장하세요. Docker와 Compose v2를 설치한 다음 해당 디렉터리에서 게이트웨이를 시작하고 상태를 확인하세요.

```sh
docker compose up -d --wait
docker compose exec wivre wivre doctor --json
```

소유자 계정을 만들기 전에는 게이트웨이가 정상적으로 작동해도 `isInitialized`가 `false`로 표시됩니다.

SQLite 데이터는 `wivre_data` 볼륨에 저장됩니다. Compose 프로젝트 이름을 유지하고 한 인스턴스에서만 데이터를 쓰도록 하세요. `docker compose down`으로 서비스를 중지하면 볼륨은 그대로 유지됩니다.

[GHCR 이미지](https://github.com/tinelese/wivre/pkgs/container/wivre)는 `linux/amd64`와 `linux/arm64`를 지원합니다. [오프라인으로 설치](docs/ko/deploy.md#오프라인-설치)할 때는 같은 릴리스의 컨테이너 아카이브와 Compose 파일을 사용하세요.

### Docker CLI

Compose 없이 Docker를 직접 사용하려면 위 명령 대신 아래 명령을 실행하세요. 데이터베이스는 별도 볼륨 `wivre_standalone`에 저장됩니다. 컨테이너를 중지하려면 `docker stop wivre`를, 다시 시작하려면 `docker start wivre`를 실행하세요.

```sh
docker run -d --name wivre --restart unless-stopped \
  -p 127.0.0.1:8090:8090 -v wivre_standalone:/data \
  -e WIVRE_SERVER_HOST=0.0.0.0 -e WIVRE_SERVER_PORT=8090 \
  -e WIVRE_DB_DIALECT=sqlite3 \
  -e 'WIVRE_DB_DSN=file:/data/wivre.db?cache=shared&_fk=1&_pragma=journal_mode(WAL)' \
  ghcr.io/tinelese/wivre:1.0.0-beta30
docker inspect -f '{{.State.Health.Status}}' wivre
```

상태가 `starting`이면 잠시 후 마지막 명령을 다시 실행하세요. `healthy`로 바뀌면 `docker exec wivre wivre doctor --json`으로 게이트웨이를 확인하세요.

### 명령줄

플랫폼에 맞는 [CLI 압축 파일](https://github.com/tinelese/wivre/releases)을 풀고 `wivre`를 `PATH`에 추가하세요. 본인만 접근할 수 있는 디렉터리를 새로 만들고 그 안에서 다음 명령을 실행하세요.

```sh
wivre init
wivre config validate
wivre serve
```

다음부터는 같은 디렉터리에서 `wivre serve`를 실행하세요. 기존 게이트웨이에 연결하려면 초기화를 건너뛰고 `WIVRE_URL`에 마지막 `/v1`을 뺀 루트 URL을 설정하세요. 원격 연결에는 HTTPS를 사용하세요.

## 공급자 연결 및 키 발급하기

**공급업체**에서 계정을 추가하고 공급자가 지원하는 인증 방식을 선택하세요. 계정에서 사용할 수 있는 모델을 고른 뒤 채널을 저장하고 활성화하세요.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/showcase-ko-channels-dark.png">
    <img src="docs/assets/showcase-ko-channels-light.png" alt="Wivre에서 공급자 계정을 연결하고 모델을 선택하는 채널 설정 화면." width="100%">
  </picture>
</p>

<p align="center">
  채널은 공급자 계정과 해당 계정에서 사용할 수 있는 모델을 연결합니다. 공급자 인증 정보는 채널에만 보관하세요.<br>
  녹색 체크 표시 네 개는 모의 공급자에서 웹 검색, Alpha 검색, 이미지 생성과 편집을 모두 검증했다는 뜻입니다.<br>
  <a href="docs/assets/showcase-ko-channels-light.png">밝은 테마 원본 보기</a> · <a href="docs/assets/showcase-ko-channels-dark.png">어두운 테마 원본 보기</a>
</p>

사용할 프로젝트로 전환한 뒤 **API 키**에서 클라이언트마다 프로젝트 키를 따로 만드세요. 각 클라이언트에는 해당 클라이언트의 키만 전달하세요.

## 첫 요청 보내기

게이트웨이가 Docker에서 실행 중이면 먼저 호스트에 CLI를 설치하세요. 다른 터미널을 열고 [프로젝트 키를 `WIVRE_API_KEY`에 안전하게 설정하세요](docs/ko/clients.md). 아래 명령을 한 줄씩 실행하세요. `wivre models` 목록에서 Chat Completions를 지원하는 모델을 선택하세요. `MODEL_ID`를 해당 모델의 정확한 ID로 바꾼 뒤 입력 안내가 나오면 짧은 프롬프트를 보내세요.

> **공급자의 요금을 먼저 확인하세요.** 채널 테스트와 실제 요청 모두 요금이 부과될 수 있습니다.

```sh
wivre models
wivre ask --model MODEL_ID
wivre usage --json
```

개요 화면에서 **클라이언트 연결**를 열어 설정을 복사하세요. 게이트웨이를 하위 경로에 배포했다면 URL에 해당 경로를 유지하세요. [클라이언트별 설정 예시](docs/ko/clients.md).

| 클라이언트 | 로컬 게이트웨이의 기본 URL |
|---|---|
| Wivre CLI · Claude Code | `http://127.0.0.1:8090` |
| Codex · OpenAI SDK · Cursor | `http://127.0.0.1:8090/v1` |
| Gemini REST | `http://127.0.0.1:8090/v1beta` |

## 요청 추적 및 사용량 확인하기

**요청**에서 요청을 열면 Wivre가 시도한 채널, 각 시도에 걸린 시간과 저장된 응답을 확인할 수 있습니다. **게이트웨이 사용량**에서 같은 프로젝트와 기간을 선택해 요청 수와 사용량 기록을 비교하세요.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/showcase-ko-usage-dark.png">
    <img src="docs/assets/showcase-ko-usage-light.png" alt="게이트웨이 요청 3건 중 2건이 성공했으며 사용량 기록 2건에 총 120토큰이 표시된 화면." width="100%">
  </picture>
</p>

<p align="center">
  성공한 두 요청에 대해서만 사용량이 기록됐습니다. 각각 60토큰으로 총 120토큰입니다.<br>
  <a href="docs/assets/showcase-ko-usage-light.png">밝은 테마 원본 보기</a> · <a href="docs/assets/showcase-ko-usage-dark.png">어두운 테마 원본 보기</a>
</p>

`wivre usage --json`은 현재 키의 누적 사용량을 보여 줍니다. `request_count`는 사용량 기록의 개수입니다. 단가가 없으면 비용을 알 수 없습니다. 일부 기록에만 단가가 있다면 해당 기록의 비용 소계가 표시됩니다. [요청과 비용 집계 방식 알아보기](docs/ko/gateway.md).

## 가이드와 참고 자료

| 작업 | 참고 자료 |
|---|---|
| 게이트웨이 운영 | [라우팅과 가격](docs/ko/gateway.md) · [저장소](STORAGE.md) · [복구](RECOVERY.md) |
| 공급자 기능 확장 | [첫 패키지 만들기](docs/ko/extensions.md) · [공급자 잔여 한도](docs/ko/quota.md) · [훅과 페이지](docs/ko/sdk.md) · [서명과 배포](docs/ko/publishing.md) |
| 클라이언트 연결 | [API 경로](docs/ko/reference.md) · [상세 가이드(영어)](docs/en/advanced.md) |
| 개발에 참여하기 | [소스 코드 가이드](docs/ko/development.md) · [빌드 방법](BUILDING.md) · [Android](android/README.md) · [문제 신고](https://github.com/tinelese/wivre/issues/new/choose) · [보안 문제 비공개 신고](SECURITY.md) |

## Star History

<p align="center"><a href="https://www.star-history.com/?repos=tinelese%2Fwivre&amp;type=date&amp;legend=top-left">Star History</a>에서 Wivre의 GitHub 스타 수가 어떻게 변했는지 확인하세요.</p>

<!-- live-chart -->
<p align="center">
  <a href="https://www.star-history.com/?repos=tinelese%2Fwivre&amp;type=date&amp;legend=top-left">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/chart?repos=tinelese/wivre&amp;type=date&amp;theme=dark&amp;legend=top-left">
      <img src="https://api.star-history.com/chart?repos=tinelese/wivre&amp;type=date&amp;legend=top-left" alt="Wivre가 GitHub에서 받은 스타 수의 날짜별 변화." width="560">
    </picture>
  </a>
</p>
<!-- /live-chart -->

## 감사의 말과 라이선스

Wivre는 [AxonHub 소스 코드 스냅샷](MODIFICATIONS.md)을 바탕으로 독립적으로 개발되고 유지 관리됩니다. 원저작자와 구성 요소별 라이선스는 [NOTICE](NOTICE), [주요 라이선스](LICENSE), [LLM 모듈 라이선스](llm/LICENSE), [프런트엔드의 제3자 고지](frontend/THIRD-PARTY-NOTICES.md)를 참조하세요.
