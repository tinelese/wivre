**[Wivre](../../README.ko-KR.md)**  /  [Wivre 사용 가이드](index.md)  /  08

[English](../en/sdk.md) · [简体中文](../zh/sdk.md) · [日本語](../ja/sdk.md) · **한국어** · [Español](../es/sdk.md) · [繁體中文](../zh-TW/sdk.md) · [Français](../fr/sdk.md) · [Русский](../ru/sdk.md)

# 훅, 페이지 및 권한

작업에 꼭 필요한 기능만 선택하세요. 공급자 프리셋이나 잔액 조회에는 매니페스트만 있으면 됩니다. 요청을 처리하려면 `manifest.json`과 같은 디렉터리의 `plugin.js`에서 함수를 이름으로 내보내세요.

## 채팅 요청 수정

[Temperature Cap](../../plugins/examples/temperature-cap/manifest.json)은 `hooks.request.enabled`를 `true`로 설정하고 `requestTypes`에 `chat`을 지정합니다. 원래 값이 더 낮아도 일치하는 요청마다 온도를 **설정값으로 바꿉니다**.

```js
export function onRequest(ctx, req) {
  const configured = ctx.config && ctx.config.maxTemperature;
  return { ...req, temperature: temperatureOf(configured) };
}

function temperatureOf(value) {
  if (typeof value !== "number" || !isFinite(value)) {
    return 0.2;
  }
  return value;
}
```

소스 루트에서 아래 명령을 실행하세요. CLI만 있다면 [매니페스트](../../plugins/examples/temperature-cap/manifest.json)와 스크립트를 같은 폴더에 넣고 해당 경로를 사용하세요. 테스트 게이트웨이에서 패스스루와 채널 덮어쓰기를 끄고 패키지를 활성화하세요. `temperature: 0.1`로 보낸 채팅 요청은 모의 서버에 `0.2`로 전달됩니다.

```sh
wivre-plugin test ./plugins/examples/temperature-cap
```

**`onRequest`**는 라우팅 전에 한 번 실행됩니다. 객체를 반환하면 공개 필드를 통째로 교체하고 배열을 반환하면 RFC 6902 패치를 적용합니다. `undefined`를 반환하면 직접 수정한 내용이 사라집니다. `stream`은 유지하세요. 요청을 거부하려면 `ctx.reject`에 400, 403, 429 중 하나와 사유를 전달하세요.

**`onAttempt`**는 조건에 맞는 시도마다 패스스루 이후, 채널 설정이 덮어쓰기 전에 발신 JSON 객체를 받습니다. `hooks.attempt.apiFormats`로 대상 프로토콜을 지정하세요. `model`과 `stream`은 유지해야 합니다. 재시도 시 본문을 새로 만듭니다.

## 데이터 및 권한

[Event Log](../../plugins/examples/event-log/)는 `onEvent`로 `request.completed`를 수신합니다. 이벤트는 요청과 응답 본문을 제외하고 최대 한 번 전달됩니다. 요청 단위 상태는 `ctx.state`에, 영구 데이터는 `ctx.kv`에 저장하세요. 반복 작업에는 [예약 작업](../../plugins/examples/model-catalog-check/)을 사용하세요.

[Notes](../../plugins/examples/notes/)는 `ui/notes/index.html`에서 `../../_wivre/bridge.js`를 불러옵니다. 상대 경로를 유지하고 `await window.wivre.ready()`를 한 번 호출하세요. 페이지의 GraphQL 작업에는 사용자와 확장 기능 양쪽 권한이 필요합니다. `network`에는 꼭 필요한 HTTPS 주소만 허용하세요. 관리형 테이블을 우선 사용하세요. `sql`은 게이트웨이 데이터베이스 계정의 모든 권한을 부여합니다.

## 제한 및 오류 처리

`.wivplug`은 5 MiB, 항목 200개, 압축 해제 후 총 20 MiB까지입니다. 루트의 `plugin.js`는 최대 1 MiB입니다. 위 훅은 호출당 10초까지 실행됩니다. 오류나 시간 초과 시 이전 요청을 유지하거나 이벤트를 버립니다. 요청 또는 시도 훅이 VM을 확보하지 못하면 429 `plugin_overloaded`를 반환합니다. 서버 미들웨어에는 전체 25밀리초가 별도로 주어집니다.

[API · English](../en/development/plugins.md) · [API · 简体中文](../zh/development/plugins.md)

---

← [확장 기능 개발](extensions.md)　 · 　[공급자 잔여 한도 조회](quota.md) →
