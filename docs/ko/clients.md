**[Wivre](README.md)**  /  [Wivre 사용 가이드](index.md)  /  04

[English](../en/clients.md) · [简体中文](../zh/clients.md) · [日本語](../ja/clients.md) · **한국어** · [Español](../es/clients.md) · [繁體中文](../zh-TW/clients.md) · [Français](../fr/clients.md) · [Русский](../ru/clients.md)

# 클라이언트 연결

홈에서 **클라이언트 연결**를 열어 현재 게이트웨이 주소를 복사하세요. 도구마다 Wivre 프로젝트 키를 따로 발급하고 공급자 키는 채널에 보관하세요. 아래 예시는 로컬 CLI 서버와 `WIVRE_API_KEY`에 저장한 프로젝트 키를 사용합니다. 시작 시 임시 포트를 선택했다면 예시의 `8090`을 해당 포트로 바꾸세요.

| | URL |
|---|---|
| Wivre CLI · `WIVRE_URL` | `http://127.0.0.1:8090` |
| Wivre Desktop · Android | `http://127.0.0.1:18090` |
| Codex · OpenAI SDK · Cursor | `http://127.0.0.1:8090/v1` |
| Claude Code | `http://127.0.0.1:8090` |
| Gemini | `http://127.0.0.1:8090/v1beta` |

**프롬프트를 보내기 전에 접근 권한을 확인하세요.** 비밀 관리 도구로 현재 셸에 키를 설정할 수 있습니다. 아래 Bash 예시에서는 입력값을 화면에 표시하거나 명령 기록에 남기지 않고 키를 입력합니다. 결과에서 모델 ID를 선택하세요.

```bash
read -r -s -p 'WIVRE_API_KEY  ' WIVRE_API_KEY
printf '\n'
export WIVRE_API_KEY
wivre models --url http://127.0.0.1:8090
```

## Codex · Responses

`~/.codex/config.toml`을 백업한 후 기존 공급자 설정을 유지하며 아래 내용을 병합하세요. `model_provider`는 첫 테이블보다 앞쪽의 최상위에 둡니다. Responses를 지원하는 모델을 선택하세요. [Codex 공급자 설정](https://learn.chatgpt.com/docs/config-file/config-advanced)을 참고하세요.

```toml
model_provider = "wivre"

[model_providers.wivre]
name = "Wivre"
base_url = "http://127.0.0.1:8090/v1"
env_key = "WIVRE_API_KEY"
wire_api = "responses"
```

## 데스크톱에서 HTTPS로 Codex 연결

데스크톱에서 로컬 게이트웨이를 시작하세요. Codex 호환 설정에서 모델 카탈로그 채널을 선택하고 호환 기능을 켠 뒤 저장하세요. 화면의 주소와 CA 경로를 복사하세요. 기본 마운트 경로를 사용하는 WSL에서 클라이언트를 실행하면 WSL 경로를 복사하세요.

다음 최상위 설정을 `~/.codex/config.toml`의 첫 번째 테이블 앞에 병합하세요. 포트나 경로가 다르면 모든 주소에 화면에 표시된 값을 사용하세요. 기존 대화에서 `[model_providers.OpenAI]`를 사용한다면 해당 `base_url`도 변경하세요.

```toml
model_provider = "openai"
openai_base_url = "https://127.0.0.1:18443/codex"
chatgpt_base_url = "https://127.0.0.1:18443/codex"
cli_auth_credentials_store = "file"
```

클라이언트 전용 Wivre 프로젝트 키를 설정하세요. Codex 또는 확장 호스트를 시작하는 환경에 다음 두 변수를 설정한 뒤 해당 프로세스를 다시 시작하세요. 예시 경로를 복사한 `wivre-ca.pem` 경로로 바꾸세요. 개인 키가 담긴 `server.pem`은 게이트웨이에 보관하세요. 데스크톱은 시작할 때 인증서를 자동으로 관리하며 시스템 신뢰 설정을 그대로 유지합니다.

```sh
export CODEX_AUTHAPI_BASE_URL='https://127.0.0.1:18443/codex'
export CODEX_CA_CERTIFICATE='/path/to/wivre-ca.pem'
```

## Claude Code · Messages

게이트웨이 루트 주소를 사용하세요. 클라이언트가 `/v1/messages`를 덧붙입니다. 별도 셸에서 아래 변수를 설정한 후 그 셸에서 클라이언트를 실행하세요. 여러 인증 방식을 함께 쓰기 전에 [Claude Code 게이트웨이 가이드](https://code.claude.com/docs/en/llm-gateway-connect)를 확인하세요.

```sh
export ANTHROPIC_BASE_URL='http://127.0.0.1:8090'
export ANTHROPIC_AUTH_TOKEN="${WIVRE_API_KEY:?Set WIVRE_API_KEY}"
```

## OpenAI SDK · Python

```python
import os
from openai import OpenAI

client = OpenAI(base_url="http://127.0.0.1:8090/v1", api_key=os.environ["WIVRE_API_KEY"])
print(client.models.list())
```

## Gemini · REST

```sh
curl -fsS http://127.0.0.1:8090/v1beta/models \
  -H "x-goog-api-key: $WIVRE_API_KEY"
```

`/studio`에 배포했다면 접두 경로를 한 번만 포함하세요. 같은 기기의 데스크톱 게이트웨이를 시험할 때는 `8090`을 `18090`으로 바꾸세요. 클라우드에서 요청을 전송하는 클라이언트에는 접근 가능한 HTTPS 주소가 필요합니다. 모델 목록은 조회 권한만 확인해 줍니다. 실제 요청은 요금이 발생할 수 있습니다.

[채널, 라우팅 및 사용량](gateway.md) · [API 참조](reference.md)

---

← [Docker 및 Kubernetes 배포](deploy.md)　 · 　[채널, 라우팅 및 사용량](gateway.md) →
