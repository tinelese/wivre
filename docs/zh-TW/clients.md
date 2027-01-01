**[Wivre](README.md)**  /  [Wivre 使用指南](index.md)  /  04

[English](../en/clients.md) · [简体中文](../zh/clients.md) · [日本語](../ja/clients.md) · [한국어](../ko/clients.md) · [Español](../es/clients.md) · **繁體中文** · [Français](../fr/clients.md) · [Русский](../ru/clients.md)

# 連接用戶端

從概覽開啟「接入客户端」，複製目前閘道的位址。為每個工具建立獨立的 Wivre 專案金鑰，供應商金鑰只留在管道中。下列範例使用本機 CLI 服務，透過 `WIVRE_API_KEY` 傳入專案金鑰。若啟動時選了臨時連接埠，請以該連接埠取代範例中的 `8090`。

| | URL |
|---|---|
| Wivre CLI · `WIVRE_URL` | `http://127.0.0.1:8090` |
| Wivre Desktop · Android | `http://127.0.0.1:18090` |
| Codex · OpenAI SDK · Cursor | `http://127.0.0.1:8090/v1` |
| Claude Code | `http://127.0.0.1:8090` |
| Gemini | `http://127.0.0.1:8090/v1beta` |

**先確認存取權限，再送出提示詞。** 可透過機密管理工具設定目前終端機的金鑰。以下 Bash 範例會隱藏輸入內容，避免將金鑰值寫入指令歷程。請從結果中選擇模型 ID。

```bash
read -r -s -p 'WIVRE_API_KEY  ' WIVRE_API_KEY
printf '\n'
export WIVRE_API_KEY
wivre models --url http://127.0.0.1:8090
```

## Codex · Responses

先備份 `~/.codex/config.toml`，再合併以下設定並保留其他供應商。`model_provider` 要放在最外層、第一個表格之前。請選擇支援 Responses 的模型。詳見 [Codex 供應商設定](https://learn.chatgpt.com/docs/config-file/config-advanced)。

```toml
model_provider = "wivre"

[model_providers.wivre]
name = "Wivre"
base_url = "http://127.0.0.1:8090/v1"
env_key = "WIVRE_API_KEY"
wire_api = "responses"
```

## Claude Code · Messages

請使用閘道根網址，用戶端會加上 `/v1/messages`。在獨立終端機設定下列變數，再於同一視窗啟動用戶端。混用驗證方式前，請參閱 [Claude Code 閘道指南](https://code.claude.com/docs/en/llm-gateway-connect)。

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

閘道部署於 `/studio` 時，僅保留一次該前綴。在同一台裝置測試桌面版時，請將 `8090` 換成 `18090`。從雲端發送請求的用戶端需要可連線的 HTTPS 位址。模型清單只能確認模型可見。實際請求可能產生費用。

[管道、路由與用量](gateway.md) · [API 速查](reference.md)

---

← [Docker 與 Kubernetes 部署](deploy.md)　 · 　[管道、路由與用量](gateway.md) →
