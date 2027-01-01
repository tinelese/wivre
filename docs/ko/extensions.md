**[Wivre](../../README.ko-KR.md)**  /  [Wivre 사용 가이드](index.md)  /  07

[English](../en/extensions.md) · [简体中文](../zh/extensions.md) · [日本語](../ja/extensions.md) · **한국어** · [Español](../es/extensions.md) · [繁體中文](../zh-TW/extensions.md) · [Français](../fr/extensions.md) · [Русский](../ru/extensions.md)

# 확장 기능 개발

공급자 프리셋부터 만들어 보세요. `manifest.json` 파일 하나만으로 JavaScript를 실행하지 않고도 채널의 프로토콜, 주소, 모델 목록을 미리 채울 수 있습니다. [명령줄](cli.md) 패키지에 포함된 `wivre-plugin`을 사용합니다.

아래 예제에는 `.wivplug`를 지원하는 게이트웨이가 필요합니다. `wivre-plugin --help`에서 도구도 이 형식을 지원하는지 확인하세요. 이전 CLI는 해당 버전의 설명서를 참조하세요.

## 1 · 프리셋 만들기

```sh
wivre-plugin init ./sample example.provider
```

`sample/manifest.json`을 여세요. 실습에서는 `example.provider`를 그대로 사용하세요. 배포 전에는 소문자와 점으로 구분한 고유 ID를 정하세요. 호스트는 기본 버전을 기준으로 `axonhubVersion`을 검사합니다. 이 필드명은 패키지 형식의 일부입니다.

```json
{
  "schemaVersion": 1,
  "id": "example.provider",
  "name": "My provider",
  "version": "1.0.0",
  "axonhubVersion": "^1.0.0",
  "pluginApiVersion": 1,
  "providers": [
    {
      "id": "default",
      "protocol": "openai",
      "name": "My provider",
      "baseURL": "https://example.invalid/v1",
      "models": [
        "example-model"
      ]
    }
  ]
}
```

실제 요청 전 공급자 문서에 맞게 `example.invalid`과 `example-model`을 바꾸세요. 매니페스트에는 프리셋 1~32개, 각 프리셋에는 중복되지 않는 모델 ID 1~128개를 넣을 수 있습니다. 프로토콜은 `openai` 또는 `anthropic`입니다. HTTPS 주소에 인증 정보, 쿼리, 프래그먼트를 넣지 마세요. 사용자가 Wivre에서 자신의 인증 정보를 입력합니다.

## 2 · 검증 및 패키징

```sh
wivre-plugin validate ./sample
wivre-plugin test ./sample
wivre-plugin pack ./sample ./example.provider-1.0.0.wivplug
```

`validate`와 `test`는 모두 호스트 파서로 패키지를 읽어 선언, 리소스, 내보낸 함수를 검사합니다. 실행 시 동작은 별도로 확인하세요. `wivre-plugin dev ./sample`은 1초마다 검사합니다. 신뢰하는 코드만 불러오세요. `pack`은 새 파일을 만들고 ID, 버전, SHA-256을 출력합니다.

다운로드한 패키지를 검증할 때 `SHA256`을 신뢰하는 배포자가 제공한 소문자 16진수 64자리 값으로 바꾸세요. 모듈을 불러오기 전에 압축 파일을 검증합니다.

```sh
wivre-plugin verify ./example.provider-1.0.0.wivplug SHA256
```

기존 `.axplugin` ZIP 파일도 가져올 수 있습니다. 이전 호스트용으로 패키징하려면 `wivre-plugin pack-legacy ./sample ./example.provider-1.0.0.axplugin`을 실행하고 해당 호스트가 필요한 API를 지원하는지 확인하세요.

### 비공개 패키지를 오프라인으로 전달하기

공개 마켓 패키지에는 암호가 필요하지 않습니다. 비공개로 전달할 때는 `passgen`으로 본인만 읽고 쓸 수 있는 임의 암호 파일을 만드세요. 소스 및 배포 디렉터리 밖에 보관하고 패키지와 별도로 전달하세요. 직접 준비하는 파일도 본인만 접근하도록 하고 공백으로만 이루어지지 않은 12~4096바이트 암호를 한 줄로 작성하세요.

```sh
wivre-plugin passgen ../private.pass
wivre-plugin seal ./example.provider-1.0.0.wivplug ./private.wivplug ../private.pass
```

`SHA256`을 신뢰하는 배포자에게 받은 **암호화된 파일**의 해시로 바꾸세요. 받는 사람이 로컬에서 마지막 두 명령을 실행하고 복호화한 패키지만 업로드합니다. 매번 새 출력 경로를 사용하세요.

```sh
wivre-plugin verify ./private.wivplug SHA256 ../private.pass
wivre-plugin unseal ./private.wivplug ./restored.wivplug ../private.pass
```

## 3 · Wivre에서 결과 확인

테스트 게이트웨이 소유자로 로그인해 **플러그인 → 패키지 업로드**에서 `.wivplug`을 선택하고 권한을 검토하세요. **설치됨**에서 활성화한 뒤 새 채널의 인증 정보를 입력하기 전에 **My provider**를 선택하세요. 주소, 프로토콜과 모델을 확인한 후 예제 주소로 요청을 보내기 전에 취소하세요.

확장을 끄고 선택기를 다시 열면 프리셋이 사라집니다. 기존 채널은 저장 당시 값을 유지합니다. 이어서 [공급자 잔여 한도 조회](quota.md), [훅, 페이지 및 권한](sdk.md), [확장 기능 서명 및 배포](publishing.md)를 살펴보세요.

## 예제 살펴보기

[예제 프로젝트 10개](../../plugins/examples/README.md)에서 잔액 조회, 요청 훅, 페이지, 작업, 이벤트 처리를 살펴볼 수 있습니다. 오프라인 설명서는 첫 화면인 `index.html`이 있는 폴더에 `examples.zip`을 푸세요. 테스트 게이트웨이에서 `temperature-cap`부터 시작하세요. `failover-guard`는 조건에 따라 채널을 비활성화합니다.

---

← [백업 및 복구](operations.md)　 · 　[훅, 페이지 및 권한](sdk.md) →
