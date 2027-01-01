**[Wivre](../../README.ja-JP.md)**  /  [Wivre ガイド](index.md)  /  11

[English](../en/reference.md) · [简体中文](../zh/reference.md) · **日本語** · [한국어](../ko/reference.md) · [Español](../es/reference.md) · [繁體中文](../zh-TW/reference.md) · [Français](../fr/reference.md) · [Русский](../ru/reference.md)

# API リファレンス

以下のパスは、配置先のプレフィックスを含むゲートウェイのルートに追加します。リモート接続には HTTPS、モデルの呼び出しには Wivre のプロジェクトキーを使います。ルートがあっても、選択したモデルやチャネルが対応していない場合があります。一覧は[ルート定義](../../internal/server/routes.go)を参照してください。

| API | HTTP |
|---|---|
| Wivre | `GET /health` · `GET /meta/wivre.json` · `GET /v1/usage` |
| OpenAI | `GET /v1/models` · `POST /v1/chat/completions` · `POST /v1/responses` · `POST /v1/responses/compact` |
| WebSocket | `GET /v1/responses` · `GET /v1/realtime` · `GET /v1/realtime/translations` |
| Anthropic | `POST /v1/messages` · `POST /anthropic/v1/messages` · `GET /anthropic/v1/models` |
| Gemini | `GET /v1beta/models` · `POST /v1beta/models/MODEL_ID:generateContent` · `POST /v1beta/models/MODEL_ID:streamGenerateContent` |
| Embeddings · Rerank | `POST /v1/embeddings` · `POST /v1/rerank` |
| Images · Audio · Video | `POST /v1/images/generations` · `POST /v1/images/edits` · `POST /v1/audio/speech` · `POST /v1/audio/transcriptions` · `POST /v1/videos` |

`GET /health` と `GET /meta/wivre.json` は公開されています。OpenAI、Realtime、使用量の取得には `Authorization: Bearer <key>`、Messages には `x-api-key`、Gemini には `x-goog-api-key` を使います。認証情報はリクエストごとに 1 つだけ送信し、URL に含めないでください。

## 現在のキーの使用量を確認する

```sh
curl -fsS -G http://127.0.0.1:8090/v1/usage \
  -H "Authorization: Bearer $WIVRE_API_KEY" \
  --data-urlencode 'start_time=2026-12-01T00:00:00Z' \
  --data-urlencode 'end_time=2026-12-08T00:00:00Z' \
  --data-urlencode 'bucket=day'
```

`GET /v1/usage` には必ず Bearer キーが必要です。引数なしでそのキーの累計を取得できます。`request_count` は使用記録の件数、`total_tokens` は報告されたトークンの合計、`total_cost` は判明している料金の合計です。合計がゼロでも料金未設定の記録が含まれる場合があります。

UTC の時系列を取得するには、`bucket=hour` または `bucket=day` と RFC 3339 形式の開始・終了日時を指定します。`start_time` を含み、`end_time` は含みません。上限は 366 日かつ 1,000 区間です。記録のない区間はゼロになります。

## 呼び出し失敗時の確認

**Requests** で時刻、モデル、トレース ID を確認し、受信形式と各送信試行を比較します。`30000` の場合は再試行前に記録された原因を確認してください。一般的なメッセージだけでは問題の項目を特定できません。既定の相関ヘッダーは `X-Wivre-Thread-Id`、`X-Wivre-Trace-Id`、`X-Wivre-Request-Id` です。識別子に機密情報を含めず、報告前に機密情報を取り除きます。

---

← [拡張機能の署名と配布](publishing.md)　 · 　[Wivre の開発に参加する](development.md) →
