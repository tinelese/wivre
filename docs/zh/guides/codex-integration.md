[Wivre 使用指南](../index.md) · [专题参考](../advanced.md) · [English](../../en/guides/codex-integration.md)

# 在 Codex 中使用 Wivre

### 连接客户端

使用 Wivre 项目密钥和支持 Responses 的模型。先备份 `~/.codex/config.toml`，再合并以下字段。顶层配置放在所有表之前。保留示例中的 `/v1` 后缀和实际部署子路径。

```toml
model_provider = "wivre"

[model_providers.wivre]
name = "Wivre"
base_url = "http://127.0.0.1:8090/v1"
env_key = "WIVRE_API_KEY"
wire_api = "responses"
```

在启动 Codex 的环境中设置 `WIVRE_API_KEY`。使用本机桌面网关时把端口改为 `18090`。让 `wivre models` 指向同一网关根地址，确认模型可见。选择返回的模型 ID，在测试项目里发一条短消息。

### 配置上游

使用支持的账号登录时，选择**上游渠道 → OpenAI → Codex OAuth**。如果连接独立的 Responses 服务并使用 API 密钥，请按该服务实际协议和地址配置。客户端项目密钥用于访问网关，上游登录由渠道管理。

### 检查请求

- 无可用模型 · 检查项目、可访问的模型、渠道状态与客户端供应商 ID。
- HTTP 404 · 检查反向代理子路径是否遗漏、`/v1` 是否重复、客户端端点是否正确。
- 长会话 · 重试前查看实际渠道、上一个响应与工具调用顺序。保留最近的检查点及后续内容。详见[会话续接](unified-conversation-history.md)和[性能说明](responses-performance.md)。
- 没有余额 · 核对[供应商配额](../quota.md)。推理成功并不代表供应商提供账户余额。

[Codex 官方配置](https://learn.chatgpt.com/docs/config-file/config-advanced) · [API 速查](../reference.md) · [追踪](tracing.md)
