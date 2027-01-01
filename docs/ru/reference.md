**[Wivre](../../README.ru-RU.md)**  /  [Руководство по Wivre](index.md)  /  11

[English](../en/reference.md) · [简体中文](../zh/reference.md) · [日本語](../ja/reference.md) · [한국어](../ko/reference.md) · [Español](../es/reference.md) · [繁體中文](../zh-TW/reference.md) · [Français](../fr/reference.md) · **Русский**

# Справочник по API

Добавляйте эти пути к корневому адресу шлюза вместе с префиксом развёртывания. Для удалённого доступа используйте HTTPS, для вызова моделей — ключ проекта Wivre. Даже если маршрут доступен, выбранная модель или канал могут не поддерживать функцию. См. [список маршрутов](../../internal/server/routes.go).

| API | HTTP |
|---|---|
| Wivre | `GET /health` · `GET /meta/wivre.json` · `GET /v1/usage` |
| OpenAI | `GET /v1/models` · `POST /v1/chat/completions` · `POST /v1/responses` · `POST /v1/responses/compact` |
| WebSocket | `GET /v1/responses` · `GET /v1/realtime` · `GET /v1/realtime/translations` |
| Anthropic | `POST /v1/messages` · `POST /anthropic/v1/messages` · `GET /anthropic/v1/models` |
| Gemini | `GET /v1beta/models` · `POST /v1beta/models/MODEL_ID:generateContent` · `POST /v1beta/models/MODEL_ID:streamGenerateContent` |
| Embeddings · Rerank | `POST /v1/embeddings` · `POST /v1/rerank` |
| Images · Audio · Video | `POST /v1/images/generations` · `POST /v1/images/edits` · `POST /v1/audio/speech` · `POST /v1/audio/transcriptions` · `POST /v1/videos` |

`GET /health` и `GET /meta/wivre.json` общедоступны. Для OpenAI, Realtime и расхода используйте `Authorization: Bearer <key>`, для Messages — `x-api-key`, для Gemini — `x-goog-api-key`. Передавайте один ключ на запрос. Не включайте ключи в URL.

## Расход по текущему ключу

```sh
curl -fsS -G http://127.0.0.1:8090/v1/usage \
  -H "Authorization: Bearer $WIVRE_API_KEY" \
  --data-urlencode 'start_time=2026-12-01T00:00:00Z' \
  --data-urlencode 'end_time=2026-12-08T00:00:00Z' \
  --data-urlencode 'bucket=day'
```

`GET /v1/usage` всегда требует ключ Bearer. Без параметров возвращаются итоги за всё время для текущего ключа. `request_count` считает записи расхода, `total_tokens` суммирует заявленные токены, `total_cost` — известные затраты. Даже при нулевой сумме могут быть записи без цены.

Для временного ряда в UTC задайте `bucket=hour` или `bucket=day` и обе границы в формате RFC 3339. Интервал включает `start_time` и исключает `end_time`. За один запрос доступно до 366 дней и 1000 интервалов. Пустые интервалы заполняются нулями.

## Диагностика неудачного вызова

В **Requests** найдите время, модель и ID трассировки. Сравните входной формат с каждой попыткой обращения к провайдеру. При коде `30000` проверьте записанную причину до повтора. Общее сообщение само по себе не указывает на конкретное поле. Заголовки корреляции по умолчанию — `X-Wivre-Thread-Id`, `X-Wivre-Trace-Id` и `X-Wivre-Request-Id`. Используйте непрозрачные идентификаторы и удаляйте конфиденциальные данные из отчётов.

---

← [Подпись и распространение расширений](publishing.md)　 · 　[Участие в разработке Wivre](development.md) →
