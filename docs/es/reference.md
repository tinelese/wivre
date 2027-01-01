**[Wivre](../../README.es-ES.md)**  /  [Guía de Wivre](index.md)  /  11

[English](../en/reference.md) · [简体中文](../zh/reference.md) · [日本語](../ja/reference.md) · [한국어](../ko/reference.md) · **Español** · [繁體中文](../zh-TW/reference.md) · [Français](../fr/reference.md) · [Русский](../ru/reference.md)

# Referencia de la API

Añade estas rutas a la raíz de la pasarela, incluido el prefijo de despliegue. Usa HTTPS para conexiones remotas y una clave de proyecto de Wivre para llamar a los modelos. Aunque exista la ruta, el modelo o el canal elegido podría no admitir la función. Consulta la [lista de rutas](../../internal/server/routes.go).

| API | HTTP |
|---|---|
| Wivre | `GET /health` · `GET /meta/wivre.json` · `GET /v1/usage` |
| OpenAI | `GET /v1/models` · `POST /v1/chat/completions` · `POST /v1/responses` · `POST /v1/responses/compact` |
| WebSocket | `GET /v1/responses` · `GET /v1/realtime` · `GET /v1/realtime/translations` |
| Anthropic | `POST /v1/messages` · `POST /anthropic/v1/messages` · `GET /anthropic/v1/models` |
| Gemini | `GET /v1beta/models` · `POST /v1beta/models/MODEL_ID:generateContent` · `POST /v1beta/models/MODEL_ID:streamGenerateContent` |
| Embeddings · Rerank | `POST /v1/embeddings` · `POST /v1/rerank` |
| Images · Audio · Video | `POST /v1/images/generations` · `POST /v1/images/edits` · `POST /v1/audio/speech` · `POST /v1/audio/transcriptions` · `POST /v1/videos` |

`GET /health` y `GET /meta/wivre.json` son públicos. Usa `Authorization: Bearer <key>` para OpenAI, Realtime y consumo, `x-api-key` para Messages y `x-goog-api-key` para Gemini. Envía una sola credencial por solicitud y evita incluir claves en la URL.

## Consultar el consumo de la clave actual

```sh
curl -fsS -G http://127.0.0.1:8090/v1/usage \
  -H "Authorization: Bearer $WIVRE_API_KEY" \
  --data-urlencode 'start_time=2026-12-01T00:00:00Z' \
  --data-urlencode 'end_time=2026-12-08T00:00:00Z' \
  --data-urlencode 'bucket=day'
```

`GET /v1/usage` siempre exige una clave Bearer. Sin parámetros devuelve los totales históricos de esa clave. `request_count` cuenta registros de consumo, `total_tokens` suma los tokens declarados y `total_cost` suma los cargos conocidos. Un total de cero puede incluir registros sin precio.

Para una serie en UTC usa `bucket=hour` o `bucket=day` con ambos extremos en RFC 3339. El intervalo incluye `start_time` y excluye `end_time`. Cada consulta admite hasta 366 días y 1000 intervalos. Los intervalos vacíos se rellenan con ceros.

## Diagnosticar una llamada fallida

Busca la hora, el modelo y el ID de traza en **Requests**. Compara el formato de entrada con cada intento al proveedor. Si aparece `30000`, consulta la causa registrada antes de reintentar. El mensaje genérico no identifica el campo afectado. Las cabeceras de correlación predeterminadas son `X-Wivre-Thread-Id`, `X-Wivre-Trace-Id` y `X-Wivre-Request-Id`. Usa identificadores opacos y elimina los datos sensibles antes de compartir el informe.

---

← [Firmar y distribuir extensiones](publishing.md)　 · 　[Contribuir a Wivre](development.md) →
