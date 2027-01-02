**[Wivre](../../README.md)**  /  [Wivre guide](index.md)  /  04

**English** · [简体中文](../zh/clients.md) · [日本語](../ja/clients.md) · [한국어](../ko/clients.md) · [Español](../es/clients.md) · [繁體中文](../zh-TW/clients.md) · [Français](../fr/clients.md) · [Русский](../ru/clients.md)

# Connect a client

Open **Connect a client** on the home page. Copy the address from that gateway, then give each tool its own Wivre project key. A provider key belongs in the channel. The examples below use a local CLI server and a project key provided through `WIVRE_API_KEY`. If you chose a temporary port at startup, replace `8090` throughout with that port.

| | URL |
|---|---|
| Wivre CLI · `WIVRE_URL` | `http://127.0.0.1:8090` |
| Wivre Desktop · Android | `http://127.0.0.1:18090` |
| Codex · OpenAI SDK · Cursor | `http://127.0.0.1:8090/v1` |
| Claude Code | `http://127.0.0.1:8090` |
| Gemini | `http://127.0.0.1:8090/v1beta` |

**Check access before sending a prompt.** Set the key in the current shell through your secret manager. The Bash example below also lets you enter it without echoing it or storing the value in command history. Pick a model ID from the response.

```bash
read -r -s -p 'WIVRE_API_KEY  ' WIVRE_API_KEY
printf '\n'
export WIVRE_API_KEY
wivre models --url http://127.0.0.1:8090
```

## Codex · Responses

Merge this into `~/.codex/config.toml`. Keep `model_provider` at the top level, before any table. Choose a model that supports Responses. Back up existing configuration and keep other provider entries. See the [Codex provider settings](https://learn.chatgpt.com/docs/config-file/config-advanced).

```toml
model_provider = "wivre"

[model_providers.wivre]
name = "Wivre"
base_url = "http://127.0.0.1:8090/v1"
env_key = "WIVRE_API_KEY"
wire_api = "responses"
```

## Codex in the desktop app over HTTPS

Start the local desktop gateway. In Codex compatibility settings, choose the catalog channel, enable compatibility and save. Copy the displayed address and the CA path. Use the WSL path if the client runs inside WSL with default drive mounts.

Merge these top-level values into `~/.codex/config.toml` before the first table. Use the displayed address in every field if the port or deployment path differs. For existing conversations using `[model_providers.OpenAI]`, update its `base_url` too.

```toml
model_provider = "openai"
openai_base_url = "https://127.0.0.1:18443/codex"
chatgpt_base_url = "https://127.0.0.1:18443/codex"
cli_auth_credentials_store = "file"
```

Give this client a dedicated Wivre project key. In the environment that starts Codex or its extension host, set both variables and restart the host. Replace the sample path with the copied path to `wivre-ca.pem`. Keep `server.pem` private. Wivre manages the certificate when the local desktop gateway starts and leaves system trust settings unchanged.

```sh
export CODEX_AUTHAPI_BASE_URL='https://127.0.0.1:18443/codex'
export CODEX_CA_CERTIFICATE='/path/to/wivre-ca.pem'
```

## Claude Code · Messages

Use the gateway root. The client appends `/v1/messages`. Set these variables in a dedicated shell and launch the client there. Check the [Claude Code gateway guide](https://code.claude.com/docs/en/llm-gateway-connect) before combining authentication methods.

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

For a gateway mounted at `/studio`, preserve that prefix exactly once. To test a desktop instance on the same machine, replace `8090` with `18090`. A client that sends requests from a cloud service needs a reachable HTTPS address. A model list confirms visibility only. A short real request can incur charges.

[Channels, routing and usage](gateway.md) · [API reference](reference.md)

---

← [Docker and Kubernetes](deploy.md)　 · 　[Channels, routing and usage](gateway.md) →
