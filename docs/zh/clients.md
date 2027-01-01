**[Wivre](README.md)**  /  [Wivre 使用指南](index.md)  /  04

[English](../en/clients.md) · **简体中文** · [日本語](../ja/clients.md) · [한국어](../ko/clients.md) · [Español](../es/clients.md) · [繁體中文](../zh-TW/clients.md) · [Français](../fr/clients.md) · [Русский](../ru/clients.md)

# 接入客户端

在概览打开**接入客户端**。复制当前网关的地址，给每个工具单独创建 Wivre 项目密钥。供应商密钥留在渠道中。以下示例使用本机 CLI 服务，通过 `WIVRE_API_KEY` 提供项目密钥。如果启动时选择了临时端口，请把示例中的 `8090` 换成该端口。

| | URL |
|---|---|
| Wivre CLI · `WIVRE_URL` | `http://127.0.0.1:8090` |
| Wivre Desktop · Android | `http://127.0.0.1:18090` |
| Codex · OpenAI SDK · Cursor | `http://127.0.0.1:8090/v1` |
| Claude Code | `http://127.0.0.1:8090` |
| Gemini | `http://127.0.0.1:8090/v1beta` |

**先检查访问权限，再发送提示词。** 可用密钥管理器为当前终端设置密钥。以下 Bash 示例也支持隐藏输入，避免把值写入命令历史。从返回结果中选择模型 ID。

```bash
read -r -s -p 'WIVRE_API_KEY  ' WIVRE_API_KEY
printf '\n'
export WIVRE_API_KEY
wivre models --url http://127.0.0.1:8090
```

## Codex · Responses

合并到 `~/.codex/config.toml`。`model_provider` 必须放在最外层，位于第一个表之前。选择支持 Responses 的模型。修改前备份配置，保留其他供应商条目。参见 [Codex 供应商配置](https://learn.chatgpt.com/docs/config-file/config-advanced)。

```toml
model_provider = "wivre"

[model_providers.wivre]
name = "Wivre"
base_url = "http://127.0.0.1:8090/v1"
env_key = "WIVRE_API_KEY"
wire_api = "responses"
```

## Claude Code · Messages

填写网关根地址，客户端会追加 `/v1/messages`。在独立终端设置以下变量，再从同一终端启动客户端。混用登录方式前，请核对 [Claude Code 网关指南](https://code.claude.com/docs/en/llm-gateway-connect)。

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

网关部署在 `/studio` 下时，保留且只保留一次该前缀。同机测试桌面网关时，把 `8090` 换成 `18090`。从云端转发请求的客户端需要可访问的 HTTPS 地址。模型列表只能证明模型可见。发送真实请求可能计费。

[渠道、路由与用量](gateway.md) · [API 速查](reference.md)

---

← [Docker 与 Kubernetes 部署](deploy.md)　 · 　[渠道、路由与用量](gateway.md) →
