**[Wivre](README.md)**  /  [Wivre 사용 가이드](index.md)  /  02

[English](../en/cli.md) · [简体中文](../zh/cli.md) · [日本語](../ja/cli.md) · **한국어** · [Español](../es/cli.md) · [繁體中文](../zh-TW/cli.md) · [Français](../fr/cli.md) · [Русский](../ru/cli.md)

# 명령줄

`wivre` 실행 파일 하나로 웹 콘솔과 게이트웨이를 시작하거나 클라이언트로 사용할 수 있습니다. `models` 같은 명령은 한 번 실행하고 종료됩니다. 이미 실행 중인 게이트웨이를 쓰려면 초기화를 건너뛰고 `WIVRE_URL`을 설정하세요.

## 로컬에서 시작하기

[릴리스](https://github.com/tinelese/wivre/releases)에서 운영체제와 CPU에 맞는 `wivre-cli`를 받아 압축을 푸세요. macOS는 `darwin`, x64는 `amd64`, Apple Silicon과 ARM64는 `arm64`를 선택합니다. 예시는 `wivre`가 `PATH`에 있는 경우입니다. 압축을 푼 폴더에서는 `./wivre` 또는 `.\wivre.exe`를 사용하세요.

```sh
wivre init
wivre config validate
wivre serve
```

새 비공개 디렉터리에서 실행하세요. `init`은 처음 한 번만 `config.yml`을 만듭니다. `http://127.0.0.1:8090/`을 열어 소유자를 설정하고 Ctrl+C로 종료하세요. 다음부터는 같은 디렉터리에서 `wivre serve`만 실행합니다. `--config FILE`을 지정해도 `wivre.db`의 상대 경로는 작업 디렉터리를 기준으로 합니다.

> 인수 없이 `wivre`를 실행해도 서버가 시작됩니다. 설정과 환경 변수 재정의가 없으면 `0.0.0.0:8090`에서 수신합니다. 초기 설정 파일은 로컬 기기에서만 접속하도록 제한합니다. 첫 실행 전에 환경 변수를 확인하세요.

**8090 포트를 사용 중인가요?** 대화형 터미널에서 `wivre` 또는 `wivre serve`를 실행하면 1~65535 범위에서 다른 포트를 입력할 수 있습니다. 다른 인스턴스가 같은 데이터베이스를 사용 중일 수 있다면 `q`로 취소하세요. 이번 실행에만 적용됩니다. 시작 시 표시되는 주소를 `--url` 또는 `WIVRE_URL`에 지정하세요. `--config`를 명시하거나 `WIVRE_SERVER_PORT`를 설정한 경우, PID 파일 사용 시, JSON 모드 또는 비대화형 실행 시에는 묻지 않습니다.

## 기존 게이트웨이 사용

```sh
wivre status --url http://127.0.0.1:8090
wivre doctor --url http://127.0.0.1:8090 --json
```

같은 기기의 Wivre Desktop에 연결하려면 두 명령 모두 `18090`을 사용하세요. 다음 명령에는 `WIVRE_URL`을 설정하세요.

`/v1`을 뺀 루트 주소를 사용하세요. `--url`이 `WIVRE_URL`보다 우선합니다. 대신 `--config FILE`을 사용하면 `WIVRE_URL`을 무시하고 로컬 수신 주소에 연결합니다. 원격은 HTTPS가 필요하며 HTTP는 루프백에만 허용됩니다. 리디렉션을 따르지 않습니다. 아래 세 명령만 프로젝트 키를 전송합니다.

새 터미널에서 **Wivre 프로젝트 키**를 안전하게 `WIVRE_API_KEY`에 설정하고 필요하면 `WIVRE_URL`도 지정하세요. `MODEL_ID`를 `models`가 반환한 정확한 ID로 바꾸세요. 요청을 보내면 요금이 발생할 수 있습니다.

```sh
wivre models
wivre ask --model MODEL_ID
wivre usage --json
```

## 명령 및 스크립트

| 명령 | 기능 |
|---|---|
| `wivre status` | 상태, 버전, 가동 시간 |
| `wivre doctor` | 소유자 설정 여부도 확인 |
| `wivre models` | 키로 사용할 수 있는 모델 ID를 한 줄에 하나씩 출력 |
| `wivre usage` | 해당 키의 누적 사용 기록 수, 토큰 수, 확인된 비용 |
| `wivre ask --model ID` | Chat Completions로 텍스트 요청 한 건 전송 |
| `wivre version` · `wivre build-info` | 오프라인으로 로컬 버전과 빌드 정보 확인 |
| `wivre version --check --beta` | 베타를 포함해 공개 버전 확인. 안정 버전만 보려면 `--stable` |
| `wivre help COMMAND` | 명령별 옵션 |

`ask`는 대화형 터미널에서 한 줄, 파이프에서는 최대 1 MiB의 UTF-8 텍스트를 읽습니다. 클라이언트는 스트리밍 없이 한 번 전송합니다. 게이트웨이는 라우팅 정책에 따라 공급자에 재시도할 수 있습니다. `--timeout` 기본값은 `ask`가 `2m`, 다른 게이트웨이 조회가 `5s`이며 최댓값은 `1h`입니다.

스크립트에서는 `--json`을 사용하세요. 결과는 표준 출력에, 오류는 표준 오류에 기록됩니다. 종료 코드는 성공 `0`, 실행 실패 `1`, 잘못된 인수 `2`입니다. `version --check`의 JSON에서 `has_update`를 확인하세요. 새 버전을 찾아도 검사 자체는 성공입니다.

```sh
wivre config get server.port
wivre config preview --json
wivre config validate --config ./config.yml
wivre version --check --json
```

`config validate`는 데이터베이스에 접속하지 않고 설정을 검사합니다. `preview`는 알려진 인증 정보와 연결 문자열을 가립니다. 공유 전 다른 개인정보도 확인하세요. `WIVRE_*` 환경 변수가 설정 파일보다 우선합니다. Unix의 `wivre reload`에는 읽어 온 설정 파일과 `server.pid_file`이 필요합니다. IP 접근 규칙만 다시 읽으므로 다른 변경 사항은 재시작해야 합니다.

## 설치 스크립트

스크립트로 CLI를 관리하려면 압축을 푼 폴더에서 실제 사용자로 버전을 지정해 해당 운영체제의 명령을 실행하세요. `WIVRE_HOME`은 데이터 경로, `WIVRE_BIN_DIR`은 실행 파일 경로입니다. 설치 스크립트가 압축 파일을 검증하며 게이트웨이를 시작하지 않습니다.

| Linux · macOS | Windows · PowerShell |
|---|---|
| `bash ./deploy/install.sh v1.0.0-beta32` | `.\deploy\install.ps1 v1.0.0-beta32` |

오프라인에서는 CLI 원본 압축 파일과 해당 릴리스의 `SHA256SUMS`가 있는 폴더로 `WIVRE_ARTIFACT_DIR`을 지정하고 버전을 명시하세요. 같은 디렉터리의 `start`, `stop`, `restart`를 사용하세요. `upgrade` 전에 인스턴스를 중지하고 [백업](operations.md)하세요. 모든 단계에서 같은 경로 변수를 유지하세요.

---

← [데스크톱과 Android](install.md)　 · 　[Docker 및 Kubernetes 배포](deploy.md) →
