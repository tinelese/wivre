**[Wivre](../../README.zh-CN.md)**  /  [Wivre 使用指南](index.md)  /  11

[English](../en/reference.md) · **简体中文** · [日本語](../ja/reference.md) · [한국어](../ko/reference.md) · [Español](../es/reference.md) · [繁體中文](../zh-TW/reference.md) · [Français](../fr/reference.md) · [Русский](../ru/reference.md)

# API 速查

以下路径都接在网关根地址之后，保留部署前缀。远程访问使用 HTTPS，模型调用使用 Wivre 项目密钥。即使路由已开放，所选模型或渠道也可能缺少该能力。完整列表见[路由定义](../../internal/server/routes.go)。

| API | HTTP |
|---|---|
| Wivre | `GET /health` · `GET /meta/wivre.json` · `GET /v1/usage` |
| OpenAI | `GET /v1/models` · `POST /v1/chat/completions` · `POST /v1/responses` · `POST /v1/responses/compact` |
| WebSocket | `GET /v1/responses` · `GET /v1/realtime` · `GET /v1/realtime/translations` |
| Anthropic | `POST /v1/messages` · `POST /anthropic/v1/messages` · `GET /anthropic/v1/models` |
| Gemini | `GET /v1beta/models` · `POST /v1beta/models/MODEL_ID:generateContent` · `POST /v1beta/models/MODEL_ID:streamGenerateContent` |
| Embeddings · Rerank | `POST /v1/embeddings` · `POST /v1/rerank` |
| Images · Audio · Video | `POST /v1/images/generations` · `POST /v1/images/edits` · `POST /v1/audio/speech` · `POST /v1/audio/transcriptions` · `POST /v1/videos` |

`GET /health` 和 `GET /meta/wivre.json` 是公开接口。OpenAI、Realtime 与用量查询使用 `Authorization: Bearer <key>`，Messages 使用 `x-api-key`，Gemini 使用 `x-goog-api-key`。每次请求只带一种凭据，不要把密钥放进 URL。

## 查询当前密钥的用量

```sh
curl -fsS -G http://127.0.0.1:8090/v1/usage \
  -H "Authorization: Bearer $WIVRE_API_KEY" \
  --data-urlencode 'start_time=2026-12-01T00:00:00Z' \
  --data-urlencode 'end_time=2026-12-08T00:00:00Z' \
  --data-urlencode 'bucket=day'
```

`GET /v1/usage` 始终需要 Bearer 密钥。无参数时返回当前密钥的累计用量。`request_count` 统计用量记录数，`total_tokens` 汇总已上报的 token，`total_cost` 汇总已知费用。总额为零也可能存在未定价记录。

按 UTC 查看时序数据时，指定 `bucket=hour` 或 `bucket=day`，并提供 RFC 3339 格式的起止时间。区间包含 `start_time`，不包含 `end_time`。每次最多 366 天、1,000 个时间段。空时段补零。

## 排查失败请求

在**请求**中按时间、模型和追踪 ID 定位，对比入口格式与每次上游尝试。遇到 `30000` 时，先检查记录中的具体原因再重试。仅凭通用提示无法判断哪个字段有误。默认关联头为 `X-Wivre-Thread-Id`、`X-Wivre-Trace-Id` 和 `X-Wivre-Request-Id`。使用不含业务信息的 ID，分享报告前先脱敏。

---

← [扩展签名与分发](publishing.md)　 · 　[参与开发](development.md) →
