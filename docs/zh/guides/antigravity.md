[Wivre 使用指南](../index.md) · [专题参考](../advanced.md) · [English](../../en/guides/antigravity.md)

# Gemini OAuth 与 Antigravity

在**上游渠道**选择 Gemini，账号授权使用 **Gemini OAuth**。Wivre 当前通过 Antigravity 渠道实现这一选项，可用范围取决于账号与服务。普通 Gemini API 密钥应填在密钥选项。

1. 核对授权目标和账号。使用具备访问资格的账号完成供应商授权流程。
2. 获取可用模型，只选择需要的模型并保存。检查首条请求实际使用的渠道。
3. 打开[供应商配额](../quota.md)查看上游提供的读数。授权过期时从渠道重新登录。不要把账号令牌填入项目密钥字段。

Gemini 客户端可参考 [REST 示例](../clients.md)和 [Gemini 参考](../api-reference/gemini-api.md)。客户端入口格式与上游授权方式分别配置。
