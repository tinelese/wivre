**[Wivre](../../README.ko-KR.md)**  /  [Wivre 사용 가이드](index.md)  /  11

[English](../en/reference.md) · [简体中文](../zh/reference.md) · [日本語](../ja/reference.md) · **한국어** · [Español](../es/reference.md) · [繁體中文](../zh-TW/reference.md) · [Français](../fr/reference.md) · [Русский](../ru/reference.md)

# API 참조

배포 접두사를 포함한 게이트웨이 루트에 아래 경로를 붙이세요. 원격 접속에는 HTTPS를, 모델 호출에는 Wivre 프로젝트 키를 사용하세요. 경로가 있어도 선택한 모델이나 채널이 해당 기능을 지원하지 않을 수 있습니다. 전체 목록은 [라우트 정의](../../internal/server/routes.go)를 참고하세요.

| API | HTTP |
|---|---|
| Wivre | `GET /health` · `GET /meta/wivre.json` · `GET /v1/usage` |
| OpenAI | `GET /v1/models` · `POST /v1/chat/completions` · `POST /v1/responses` · `POST /v1/responses/compact` |
| WebSocket | `GET /v1/responses` · `GET /v1/realtime` · `GET /v1/realtime/translations` |
| Anthropic | `POST /v1/messages` · `POST /anthropic/v1/messages` · `GET /anthropic/v1/models` |
| Gemini | `GET /v1beta/models` · `POST /v1beta/models/MODEL_ID:generateContent` · `POST /v1beta/models/MODEL_ID:streamGenerateContent` |
| Embeddings · Rerank | `POST /v1/embeddings` · `POST /v1/rerank` |
| Images · Audio · Video | `POST /v1/images/generations` · `POST /v1/images/edits` · `POST /v1/audio/speech` · `POST /v1/audio/transcriptions` · `POST /v1/videos` |

`GET /health`와 `GET /meta/wivre.json`은 공개되어 있습니다. OpenAI, Realtime, 사용량 조회에는 `Authorization: Bearer <key>`를, Messages에는 `x-api-key`를, Gemini에는 `x-goog-api-key`를 사용하세요. 요청당 인증 정보는 하나만 보내고 키를 URL에 넣지 마세요.

## 현재 키의 사용량 확인

```sh
curl -fsS -G http://127.0.0.1:8090/v1/usage \
  -H "Authorization: Bearer $WIVRE_API_KEY" \
  --data-urlencode 'start_time=2026-12-01T00:00:00Z' \
  --data-urlencode 'end_time=2026-12-08T00:00:00Z' \
  --data-urlencode 'bucket=day'
```

`GET /v1/usage`에는 항상 Bearer 키가 필요합니다. 매개변수가 없으면 해당 키의 누적 합계를 반환합니다. `request_count`는 사용 기록 수, `total_tokens`는 보고된 토큰 합계, `total_cost`는 확인된 요금 합계입니다. 합계가 0이어도 가격이 없는 기록이 포함될 수 있습니다.

UTC 시계열에는 `bucket=hour` 또는 `bucket=day`와 RFC 3339 형식의 시작 및 종료 시각을 지정하세요. `start_time`은 포함하고 `end_time`은 제외합니다. 한 번에 최대 366일, 1,000개 구간까지 요청할 수 있습니다. 빈 구간은 0으로 채웁니다.

## 호출 실패 진단

**Requests**에서 시각, 모델, 추적 ID를 확인하고 입력 형식을 각 업스트림 시도와 비교하세요. `30000`이면 재시도 전에 기록된 원인을 확인하세요. 일반 메시지만으로는 잘못된 필드를 알 수 없습니다. 기본 연관 헤더는 `X-Wivre-Thread-Id`, `X-Wivre-Trace-Id`, `X-Wivre-Request-Id`입니다. 민감한 정보가 없는 ID를 쓰고 보고서 공유 전에 비공개 정보를 지우세요.

---

← [확장 기능 서명 및 배포](publishing.md)　 · 　[Wivre 개발에 참여하기](development.md) →
