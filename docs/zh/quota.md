**[Wivre](../../README.zh-CN.md)**  /  [Wivre 使用指南](index.md)  /  09

[English](../en/quota.md) · **简体中文** · [日本語](../ja/quota.md) · [한국어](../ko/quota.md) · [Español](../es/quota.md) · [繁體中文](../zh-TW/quota.md) · [Français](../fr/quota.md) · [Русский](../ru/quota.md)

# 查询供应商配额

仅当供应商提供了查询账户余额的接口时，才使用这种扩展。Wivre 显示供应商返回的读数，不改路由，也不设置本地预算。内置采集器按各自的计划运行。扩展查询需要操作员主动点击。

## 映射响应字段

复制[示例清单](../../plugins/examples/quota-preset/manifest.json)，换成实际的服务地址、模型和字段路径。预设中的 `providers[].quota` 指明从哪里读取数值。下面是一组完整的映射和响应示例。

```json
{
  "path": "/v1/account/balance",
  "auth": "bearer",
  "unit": "credits",
  "remaining": "data.remaining",
  "limit": "data.limit",
  "used": "data.used",
  "resetAt": "data.reset_at"
}
```

```json
{
  "data": {
    "remaining": 71.25,
    "limit": 100,
    "used": 28.75,
    "reset_at": "2030-01-01T00:00:00Z"
  }
}
```

结果为**剩余 71.25 积分**。零也是有效读数。每项使用不同的点分路径，指向数字或十进制字符串。省略 `remaining` 时，同时提供 `limit` 和 `used`，按 `max(0, limit - used)` 计算。可选的 `resetAt` 接受 RFC 3339 时间、Unix 秒或 `null`。

**`unit`**　 `USD` · `CNY` · `EUR` · `tokens` · `requests` · `credits`

## 匹配账户

1. 打包前在 `manifest.json` 里设置 `providers[].quota.auth`。有效密钥可选 `bearer`（默认）或 `x-api-key`。仅当该渠道已有有效的 OAuth 访问令牌时才选 `oauth`。查询不会发起登录。

2. [安装并启用](extensions.md)扩展。启用一个 HTTPS 基址相同的渠道，端口和路径都要一致，末尾的斜杠可省略。预设协议须匹配 `openai`（Chat Completions 或 Responses）或 `anthropic`。

3. 打开**设置 → 供应商配额 → 供应商扩展**，核对渠道、账号序号和目标地址。查看列表需直接登录，且拥有 `read_settings`、`read_channels` 和 `read_plugins`。点击**查询配额**还需要 `write_channels`。更改渠道或扩展后请刷新。

每次点击发起一次 `GET`。绝对路径替换基址路径，HTTPS 主机和端口保持不变。禁用查询串、片段和重定向。网关限时 8 秒，响应上限 64 KiB。凭据和原始响应均由网关处理。查询失败时余额未知。

---

← [钩子、页面与权限](sdk.md)　 · 　[扩展签名与分发](publishing.md) →
