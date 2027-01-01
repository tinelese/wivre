**[Wivre](../../README.ko-KR.md)**  /  [Wivre 사용 가이드](index.md)  /  10

[English](../en/publishing.md) · [简体中文](../zh/publishing.md) · [日本語](../ja/publishing.md) · **한국어** · [Español](../es/publishing.md) · [繁體中文](../zh-TW/publishing.md) · [Français](../fr/publishing.md) · [Русский](../ru/publishing.md)

# 확장 기능 서명 및 배포

워크스페이스 한 곳에서 쓸 때는 해시를 확인하고 [패키지를 업로드](extensions.md)하세요. 설치와 업데이트를 반복하려면 서명된 카탈로그를 배포하세요. Wivre는 색인의 Ed25519 서명과 선택한 패키지의 SHA-256을 검증합니다. 코드와 권한도 검토하세요.

## 1 · 로컬에서 배포 준비

비공개 작업 디렉터리를 사용하세요. 소스 트리와 웹 루트 밖에서 서명 키를 한 번만 생성하세요. `registry.key`는 소유자만 접근할 수 있게 보관하고 별도로 신뢰할 수 있는 경로로 `registry.pub`만 공유하세요.

```sh
wivre-plugin keygen ../catalog-keys
```

패키지가 있는 디렉터리에서 실제 HTTPS 기본 URL로 바꿔 실행하세요. 출력 디렉터리는 매번 새로 지정하세요. 계속 제공할 모든 버전을 포함하고 패키지가 변경되면 버전을 올리세요.

앞서 만든 `1.0.0` 패키지를 보관하세요. `sample/manifest.json`의 `version`을 `1.1.0`으로 바꾸고 `models`에 `example-model-2`를 추가하세요. 첫 모델과 확장 기능 ID는 그대로 둡니다.

```sh
wivre-plugin pack ./sample ./example.provider-1.1.0.wivplug
wivre-plugin publish ./release https://plugins.example.org/catalog ../catalog-keys/registry.key ./example.provider-1.0.0.wivplug ./example.provider-1.1.0.wivplug
```

`publish`는 패키지, `registry.pub`, `registry.json`, `registry.json.sig`를 로컬에 저장합니다. 패키지를 먼저 올린 다음 색인과 서명을 수정 없이 함께 교체하세요. `expires`는 생성일로부터 3개월 뒤입니다. 만료 전에 갱신하세요.

## 2 · 게이트웨이 설정

게이트웨이 소유자는 **플러그인 → 플러그인 마켓 → 소스 관리**에서 신뢰하는 HTTPS 색인을 추가할 수 있습니다. 고유한 소문자 ID, 표시 이름, 색인 URL, 패딩 없는 Base64 형식의 Ed25519 공개 키를 입력하세요. **확인 후 저장**을 선택하면 서명과 만료일을 확인한 후 바로 적용합니다. 오프라인 카탈로그를 함께 쓰거나 교체할 수 있으며 모든 소스를 꺼도 설치된 플러그인은 유지됩니다. 서버가 `WIVRE_PLUGIN_MARKETS`를 지정한 경우 해당 목록이 우선하며 화면은 읽기 전용입니다.

[Wivre 공식 플러그인 저장소](https://github.com/tinelese/wivre-plugins)는 서명된 카탈로그 `packages/registry.json`을 별도로 관리합니다. 카탈로그에 접근할 수 있으면 아래 원본 파일 URL을 사용하고 신뢰할 수 있는 별도 경로로 `registry.pub`를 확인하세요. 내장 오프라인 카탈로그도 유지할 수 있습니다. 공개 `.wivplug` 패키지에는 암호가 필요하지 않습니다. 카탈로그를 새로 고쳐도 설치된 버전은 그대로 유지됩니다. 소유자가 업데이트할 버전을 선택하고 확인해야 합니다.

```text
https://raw.githubusercontent.com/tinelese/wivre-plugins/main/packages/registry.json
```

게이트웨이 환경 변수 `WIVRE_PLUGIN_MARKETS`에 아래 JSON 배열을 설정하세요. URL을 바꾸고 확인한 공개 키를 패딩 없는 Base64로 입력한 다음 게이트웨이를 재시작하세요. 명시한 배열은 내장 오프라인 카탈로그를 대체하며 최대 16개 출처까지 허용합니다. 빈 배열 `[]`은 마켓을 끕니다.

```json
[
  {
    "id": "example",
    "name": "Example",
    "indexURL": "https://plugins.example.org/catalog/registry.json",
    "verificationKey": "<raw-base64-ed25519-public-key>"
  }
]
```

Wivre Compose 파일을 사용한다면 프로젝트의 `.env`에서 `WIVRE_PLUGIN_MARKETS`에 배열을 한 줄로 지정하고 서비스를 다시 만드세요.

```sh
docker compose up -d --wait wivre
```

## 3 · 업그레이드 및 롤백 연습

이 ID를 수동으로 업로드한 적 없는 별도 게이트웨이를 사용하세요. 소유자로 카탈로그에서 `1.0.0`을 설치하고 활성화하세요. [백업](operations.md)과 변경 사항 검토 후 `1.1.0`으로 업그레이드하고 다시 `1.0.0`을 선택하세요. 단계마다 새 채널에서 **My provider**를 선택하면 모델 수가 **1 → 2 → 1**로 바뀌어야 합니다. 요청을 보내지 말고 취소하세요.

출처가 충돌하면 설치를 유지하고 카탈로그 ID, URL, 공개 키와 최초 설치 방식을 확인하세요. 제거하면 해당 설치의 KV가 삭제됩니다. 관리형 테이블 삭제를 선택하면 테이블 데이터도 삭제됩니다. 다운그레이드로 외부 작업이나 마이그레이션은 되돌릴 수 없습니다.

---

← [공급자 잔여 한도 조회](quota.md)　 · 　[API 참조](reference.md) →
