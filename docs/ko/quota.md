**[Wivre](../../README.ko-KR.md)**  /  [Wivre 사용 가이드](index.md)  /  09

[English](../en/quota.md) · [简体中文](../zh/quota.md) · [日本語](../ja/quota.md) · **한국어** · [Español](../es/quota.md) · [繁體中文](../zh-TW/quota.md) · [Français](../fr/quota.md) · [Русский](../ru/quota.md)

# 공급자 잔여 한도 조회

공급자가 계정 잔액 조회 API를 제공할 때 사용하세요. Wivre는 라우팅이나 로컬 예산을 변경하지 않고 공급자가 반환한 값을 표시합니다. 기본 수집기는 자체 일정에 따라 실행됩니다. 확장 기능은 운영자가 요청할 때만 조회합니다.

## 응답 필드 매핑

[예제 매니페스트](../../plugins/examples/quota-preset/manifest.json)를 복사하고 서비스 주소, 모델, 필드 경로를 바꾸세요. 프리셋의 `providers[].quota`에 값을 읽어 올 위치를 지정합니다. 아래는 전체 매핑과 응답 예시입니다.

```json
{
  "path": "/v1/account/balance",
  "auth": "bearer",
  "unit": "credits",
  "remaining": "data.remaining",
  "limit": "data.limit",
  "used": "data.used",
  "resetAt": "data.reset_at"
}
```

```json
{
  "data": {
    "remaining": 71.25,
    "limit": 100,
    "used": 28.75,
    "reset_at": "2030-01-01T00:00:00Z"
  }
}
```

결과는 **71.25크레딧**입니다. 0도 유효합니다. 숫자나 십진수 문자열을 가리키는 경로는 점으로 구분하고 중복 없이 지정하세요. `remaining`을 생략하면 `limit`와 `used`를 모두 지정해 `max(0, limit - used)`로 계산합니다. 선택 사항인 `resetAt`은 RFC 3339, Unix 초 또는 `null`을 받습니다.

**`unit`**　 `USD` · `CNY` · `EUR` · `tokens` · `requests` · `credits`

## 계정 연결 조건

1. 패키징하기 전에 `manifest.json`의 `providers[].quota.auth`를 설정하세요. 활성 키에는 `bearer`(기본값) 또는 `x-api-key`를 선택하세요. 해당 채널에 유효한 OAuth 액세스 토큰이 있을 때만 `oauth`를 사용하세요. 조회로 로그인이 시작되지는 않습니다.

2. 확장 기능을 [설치하고 활성화](extensions.md)하세요. 포트와 경로를 포함해 HTTPS 기본 URL이 같은 채널을 활성화하세요. 마지막 슬래시는 생략할 수 있습니다. 프리셋과 채널의 프로토콜은 `openai`(Chat Completions 또는 Responses)나 `anthropic`으로 일치해야 합니다.

3. **Settings → Provider quotas → Provider extensions**에서 채널, 계정 번호, 대상 주소를 확인하세요. 로그인한 사용자가 목록을 보려면 `read_settings`, `read_channels`, `read_plugins`가 필요합니다. **Check balance**에는 `write_channels`도 필요합니다. 채널이나 확장 기능을 변경하면 새로 고치세요.

클릭할 때마다 `GET`을 한 번 보냅니다. HTTPS 호스트와 포트는 그대로 두고 기본 경로를 절대 경로로 바꿉니다. 쿼리 문자열, 프래그먼트, 리디렉션은 허용되지 않습니다. 한도는 8초, 64 KiB입니다. 인증 정보와 원본 응답은 게이트웨이에서만 처리합니다. 조회에 실패하면 잔액은 알 수 없는 상태가 됩니다.

---

← [훅, 페이지 및 권한](sdk.md)　 · 　[확장 기능 서명 및 배포](publishing.md) →
