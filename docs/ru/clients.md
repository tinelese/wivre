**[Wivre](README.md)**  /  [Руководство по Wivre](index.md)  /  04

[English](../en/clients.md) · [简体中文](../zh/clients.md) · [日本語](../ja/clients.md) · [한국어](../ko/clients.md) · [Español](../es/clients.md) · [繁體中文](../zh-TW/clients.md) · [Français](../fr/clients.md) · **Русский**

# Подключение клиента

На главной странице откройте **Подключить клиент** и скопируйте адрес шлюза. Создайте отдельный ключ проекта Wivre для каждого инструмента. Ключ провайдера оставьте в настройках канала. В примерах используются локальный сервер CLI и ключ проекта из `WIVRE_API_KEY`. Если при запуске вы выбрали временный порт, замените на него `8090` в примерах.

| | URL |
|---|---|
| Wivre CLI · `WIVRE_URL` | `http://127.0.0.1:8090` |
| Wivre Desktop · Android | `http://127.0.0.1:18090` |
| Codex · OpenAI SDK · Cursor | `http://127.0.0.1:8090/v1` |
| Claude Code | `http://127.0.0.1:8090` |
| Gemini | `http://127.0.0.1:8090/v1beta` |

**Проверьте доступ до отправки запроса.** Задайте ключ в текущем сеансе через менеджер секретов. Пример для Bash также позволяет ввести ключ без отображения на экране и сохранения значения в истории команд. Выберите идентификатор модели из ответа.

```bash
read -r -s -p 'WIVRE_API_KEY  ' WIVRE_API_KEY
printf '\n'
export WIVRE_API_KEY
wivre models --url http://127.0.0.1:8090
```

## Codex · Responses

Сделайте копию `~/.codex/config.toml` и добавьте настройки, сохранив остальных провайдеров. Параметр `model_provider` должен быть на верхнем уровне перед первой таблицей. Выберите модель с поддержкой Responses. См. [настройки провайдеров Codex](https://learn.chatgpt.com/docs/config-file/config-advanced).

```toml
model_provider = "wivre"

[model_providers.wivre]
name = "Wivre"
base_url = "http://127.0.0.1:8090/v1"
env_key = "WIVRE_API_KEY"
wire_api = "responses"
```

## Claude Code · Messages

Укажите корневой адрес шлюза. Клиент добавит `/v1/messages`. Задайте переменные в отдельном терминале и запустите клиент из него. Перед совмещением способов входа проверьте [руководство Claude Code](https://code.claude.com/docs/en/llm-gateway-connect).

```sh
export ANTHROPIC_BASE_URL='http://127.0.0.1:8090'
export ANTHROPIC_AUTH_TOKEN="${WIVRE_API_KEY:?Set WIVRE_API_KEY}"
```

## OpenAI SDK · Python

```python
import os
from openai import OpenAI

client = OpenAI(base_url="http://127.0.0.1:8090/v1", api_key=os.environ["WIVRE_API_KEY"])
print(client.models.list())
```

## Gemini · REST

```sh
curl -fsS http://127.0.0.1:8090/v1beta/models \
  -H "x-goog-api-key: $WIVRE_API_KEY"
```

Если шлюз размещён по пути `/studio`, укажите этот префикс ровно один раз. Для настольного приложения на том же устройстве замените `8090` на `18090`. Клиенту, отправляющему запросы из облака, нужен доступный адрес HTTPS. Список моделей подтверждает только их видимость. Реальный запрос может быть платным.

[Каналы, маршрутизация и расход](gateway.md) · [Справочник по API](reference.md)

---

← [Развёртывание в Docker и Kubernetes](deploy.md)　 · 　[Каналы, маршрутизация и расход](gateway.md) →
