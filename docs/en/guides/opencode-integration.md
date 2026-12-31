[Wivre guide](../index.md) · [Detailed references](../advanced.md) · [简体中文](../../zh/guides/opencode-integration.md)

# OpenCode

For OpenCode versions using the [`providers` schema](https://opencode.ai/docs/providers/), merge this entry into `opencode.jsonc`. Keep existing providers. Replace `MODEL_ID` with an ID returned by `wivre models` that supports Chat Completions and the tools you use.

```json
{
  "$schema": "https://opencode.ai/config.json",
  "providers": {
    "wivre": {
      "name": "Wivre",
      "env": ["WIVRE_API_KEY"],
      "package": "@opencode/ai/providers/openai-compatible",
      "settings": { "baseURL": "http://127.0.0.1:8090/v1" },
      "models": { "MODEL_ID": { "name": "MODEL_ID" } }
    }
  }
}
```

Provide `WIVRE_API_KEY` to the OpenCode process using your project key. Select `wivre/MODEL_ID`. Keep the deployment prefix before `/v1`. Check [the installed version’s configuration format](https://opencode.ai/docs/config/) before migrating an older file.

Test a short message. Inspect **Requests** for model mapping, tool calls and the actual channel. Use a dedicated project key for each environment and keep credentials out of source control.
