[Wivre 使用指南](../index.md) · [专题参考](../advanced.md) · [English](../../en/guides/claude-code-integration.md)

# 在 Claude Code 中使用 Wivre

### 客户端配置

打开独立的终端，将 `WIVRE_API_KEY` 设为 Wivre 项目密钥，选择支持 Messages 与工具调用的模型。客户端会在根地址后追加 `/v1/messages`。

```sh
export ANTHROPIC_BASE_URL='http://127.0.0.1:8090'
export ANTHROPIC_AUTH_TOKEN="${WIVRE_API_KEY:?Set WIVRE_API_KEY}"
```

桌面本机网关使用 `18090` 端口。反向代理要保留 HTTPS 地址中的完整子路径。若客户端配置了多种认证方式，请核对 [Claude Code 官方网关说明](https://code.claude.com/docs/en/llm-gateway-connect)。发一条短消息，在**请求**里检查项目和渠道。

### 上游配置

进入**上游渠道 → Claude**。API 账号选择 Anthropic API 密钥，支持账号授权时选择 **Claude Code OAuth**。确认授权目标和请求的权限。客户端使用项目密钥，供应商凭据留在渠道里。

### 调用失败时

检查请求的模型、允许访问的 ID、工具定义和最终上游格式。模型能列出也可能不支持某项工具。余额缺失请核对[供应商配额](../quota.md)。多步调用可对照[追踪和会话](tracing.md)。

[Messages 参考](../api-reference/anthropic-api.md) · [客户端兼容](responses-performance.md) · [项目密钥配置](api-key-profiles.md)
