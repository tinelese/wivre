**[Wivre](../../README.fr-FR.md)**  /  [Guide de Wivre](index.md)  /  11

[English](../en/reference.md) · [简体中文](../zh/reference.md) · [日本語](../ja/reference.md) · [한국어](../ko/reference.md) · [Español](../es/reference.md) · [繁體中文](../zh-TW/reference.md) · **Français** · [Русский](../ru/reference.md)

# Référence de l’API

Ajoutez ces chemins à la racine de la passerelle en conservant le préfixe de déploiement. Utilisez HTTPS à distance et une clé de projet Wivre pour les appels aux modèles. La présence d’une route ne garantit pas la prise en charge de la fonction par le canal ou le modèle choisi. Consultez la [liste des routes](../../internal/server/routes.go).

| API | HTTP |
|---|---|
| Wivre | `GET /health` · `GET /meta/wivre.json` · `GET /v1/usage` |
| OpenAI | `GET /v1/models` · `POST /v1/chat/completions` · `POST /v1/responses` · `POST /v1/responses/compact` |
| WebSocket | `GET /v1/responses` · `GET /v1/realtime` · `GET /v1/realtime/translations` |
| Anthropic | `POST /v1/messages` · `POST /anthropic/v1/messages` · `GET /anthropic/v1/models` |
| Gemini | `GET /v1beta/models` · `POST /v1beta/models/MODEL_ID:generateContent` · `POST /v1beta/models/MODEL_ID:streamGenerateContent` |
| Embeddings · Rerank | `POST /v1/embeddings` · `POST /v1/rerank` |
| Images · Audio · Video | `POST /v1/images/generations` · `POST /v1/images/edits` · `POST /v1/audio/speech` · `POST /v1/audio/transcriptions` · `POST /v1/videos` |

`GET /health` et `GET /meta/wivre.json` sont publics. Utilisez `Authorization: Bearer <key>` pour OpenAI, Realtime et la consommation, `x-api-key` pour Messages et `x-goog-api-key` pour Gemini. Envoyez un seul identifiant par requête et gardez les clés hors des URL.

## Consulter la consommation de la clé actuelle

```sh
curl -fsS -G http://127.0.0.1:8090/v1/usage \
  -H "Authorization: Bearer $WIVRE_API_KEY" \
  --data-urlencode 'start_time=2026-12-01T00:00:00Z' \
  --data-urlencode 'end_time=2026-12-08T00:00:00Z' \
  --data-urlencode 'bucket=day'
```

`GET /v1/usage` exige toujours une clé Bearer. Sans paramètres, la réponse indique les totaux cumulés de la clé. `request_count` compte les relevés de consommation, `total_tokens` additionne les tokens déclarés et `total_cost` les frais connus. Un total nul peut inclure des relevés sans tarif.

Pour une série en UTC, indiquez `bucket=hour` ou `bucket=day` et les deux bornes au format RFC 3339. L’intervalle inclut `start_time` et exclut `end_time`. La limite est de 366 jours et 1 000 intervalles. Les intervalles vides sont remplis de zéros.

## Diagnostiquer un appel en échec

Dans **Requests**, recherchez l’heure, le modèle et l’ID de trace. Comparez le format entrant à chaque tentative vers le fournisseur. Pour `30000`, consultez la cause enregistrée avant de réessayer. Le message générique seul ne permet pas d’identifier le champ en cause. Les en-têtes de corrélation par défaut sont `X-Wivre-Thread-Id`, `X-Wivre-Trace-Id` et `X-Wivre-Request-Id`. Utilisez des identifiants opaques et masquez les données sensibles avant de partager un rapport.

---

← [Signer et distribuer des extensions](publishing.md)　 · 　[Contribuer à Wivre](development.md) →
