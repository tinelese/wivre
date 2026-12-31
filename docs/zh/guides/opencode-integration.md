[Wivre 使用指南](../index.md) · [专题参考](../advanced.md) · [English](../../en/guides/opencode-integration.md)

# OpenCode

使用 [`providers` 配置格式](https://opencode.ai/docs/providers/)的 OpenCode 版本可将以下条目合并到 `opencode.jsonc`。保留已有供应商。把 `MODEL_ID` 换成 `wivre models` 返回的模型 ID，确认支持 Chat Completions 和所需工具。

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

给 OpenCode 进程设置 `WIVRE_API_KEY`，值为项目密钥。选择 `wivre/MODEL_ID`。保留 `/v1` 之前的部署子路径。迁移旧文件前先核对[所用版本的配置格式](https://opencode.ai/docs/config/)。

先发一条短消息。在**请求**中核对模型映射、工具调用和实际渠道。不同环境使用独立项目密钥，切勿将凭据写入源码仓库。
