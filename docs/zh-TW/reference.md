**[Wivre](../../README.zh-TW.md)**  /  [Wivre 使用指南](index.md)  /  11

[English](../en/reference.md) · [简体中文](../zh/reference.md) · [日本語](../ja/reference.md) · [한국어](../ko/reference.md) · [Español](../es/reference.md) · **繁體中文** · [Français](../fr/reference.md) · [Русский](../ru/reference.md)

# API 速查

請將以下路徑接在含部署前綴的閘道根網址之後。遠端存取使用 HTTPS，呼叫模型時使用 Wivre 專案金鑰。即使路由存在，所選模型或管道也可能不支援該功能。完整清單見[路由定義](../../internal/server/routes.go)。

| API | HTTP |
|---|---|
| Wivre | `GET /health` · `GET /meta/wivre.json` · `GET /v1/usage` |
| OpenAI | `GET /v1/models` · `POST /v1/chat/completions` · `POST /v1/responses` · `POST /v1/responses/compact` |
| WebSocket | `GET /v1/responses` · `GET /v1/realtime` · `GET /v1/realtime/translations` |
| Anthropic | `POST /v1/messages` · `POST /anthropic/v1/messages` · `GET /anthropic/v1/models` |
| Gemini | `GET /v1beta/models` · `POST /v1beta/models/MODEL_ID:generateContent` · `POST /v1beta/models/MODEL_ID:streamGenerateContent` |
| Embeddings · Rerank | `POST /v1/embeddings` · `POST /v1/rerank` |
| Images · Audio · Video | `POST /v1/images/generations` · `POST /v1/images/edits` · `POST /v1/audio/speech` · `POST /v1/audio/transcriptions` · `POST /v1/videos` |

`GET /health` 和 `GET /meta/wivre.json` 為公開介面。OpenAI、Realtime 與用量查詢使用 `Authorization: Bearer <key>`，Messages 使用 `x-api-key`，Gemini 使用 `x-goog-api-key`。每筆請求只傳一種憑證，請勿將金鑰放入網址。

## 查詢目前金鑰的用量

```sh
curl -fsS -G http://127.0.0.1:8090/v1/usage \
  -H "Authorization: Bearer $WIVRE_API_KEY" \
  --data-urlencode 'start_time=2026-12-01T00:00:00Z' \
  --data-urlencode 'end_time=2026-12-08T00:00:00Z' \
  --data-urlencode 'bucket=day'
```

`GET /v1/usage` 一律需要 Bearer 金鑰。不帶參數時會傳回目前金鑰的累計用量。`request_count` 統計用量記錄筆數，`total_tokens` 加總已回報的 token，`total_cost` 加總已知費用。總額為零仍可能包含未定價的記錄。

要查看 UTC 時間序列，請指定 `bucket=hour` 或 `bucket=day`，並提供 RFC 3339 格式的起訖時間。區間包含 `start_time`，不包含 `end_time`。每次最多 366 天、1,000 個時段。空白時段補零。

## 排查失敗的請求

請在「**请求**」依時間、模型與追蹤 ID 定位，比對傳入格式與每次上游嘗試。遇到 `30000` 時，請先查看記錄的原因再重試。通用訊息無法指出具體欄位。預設關聯標頭為 `X-Wivre-Thread-Id`、`X-Wivre-Trace-Id` 和 `X-Wivre-Request-Id`。請使用不含敏感資訊的 ID，分享報告前移除機密資料。

---

← [簽署與發佈擴充功能](publishing.md)　 · 　[參與開發](development.md) →
