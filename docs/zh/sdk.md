**[Wivre](../../README.zh-CN.md)**  /  [Wivre 使用指南](index.md)  /  08

[English](../en/sdk.md) · **简体中文** · [日本語](../ja/sdk.md) · [한국어](../ko/sdk.md) · [Español](../es/sdk.md) · [繁體中文](../zh-TW/sdk.md) · [Français](../fr/sdk.md) · [Русский](../ru/sdk.md)

# 钩子、页面与权限

按任务选择所需能力最少的扩展方式。新增供应商预设或查询余额只需清单。处理请求时，在 `manifest.json` 同级的 `plugin.js` 中按名称导出函数。

## 改写聊天请求

[Temperature Cap](../../plugins/examples/temperature-cap/manifest.json) 将 `hooks.request.enabled` 设为 `true`，在 `requestTypes` 中指定 `chat`。每个匹配请求的温度都会**设为配置值**，即使原值更低。

```js
export function onRequest(ctx, req) {
  const configured = ctx.config && ctx.config.maxTemperature;
  return { ...req, temperature: temperatureOf(configured) };
}

function temperatureOf(value) {
  if (typeof value !== "number" || !isFinite(value)) {
    return 0.2;
  }
  return value;
}
```

在源码根目录执行下方命令。只下载了 CLI 时，把[清单](../../plugins/examples/temperature-cap/manifest.json)与脚本放在同一目录，改用该路径。测试网关关闭透传，不设渠道覆写，启用插件。发出 `temperature: 0.1` 的聊天请求，模拟上游应收到 `0.2`。

```sh
wivre-plugin test ./plugins/examples/temperature-cap
```

**`onRequest`** 在路由前执行一次。返回对象会整体替换请求的公开字段，数组会按 RFC 6902 应用补丁。返回 `undefined` 会丢弃原地修改。请保持 `stream` 不变。主动拒绝请求时，用 `ctx.reject` 传入 400、403 或 429 及原因。

**`onAttempt`** 在每次匹配的尝试中接收发往上游的 JSON 对象，执行顺序在透传之后、渠道覆写之前。用 `hooks.attempt.apiFormats` 指定目标协议。保持 `model` 和 `stream` 不变。重试会重新构造请求体。

## 数据与权限

[Event Log](../../plugins/examples/event-log/) 通过 `onEvent` 监听 `request.completed`。事件不含请求体或响应体，最多投递一次。请求内状态用 `ctx.state`，持久数据用 `ctx.kv`。周期性工作可用[定时任务](../../plugins/examples/model-catalog-check/)。

[Notes](../../plugins/examples/notes/) 从 `ui/notes/index.html` 加载 `../../_wivre/bridge.js`。保留相对路径，只调用一次 `await window.wivre.ready()`。页面的 GraphQL 操作须同时获得用户和扩展授权。`network` 只放行必需的 HTTPS 地址。优先使用托管表，`sql` 会开放网关数据库账号的全部权限。

## 限制与失败行为

`.wivplug` 上限 5 MiB、200 项，解压后上限 20 MiB。根目录的 `plugin.js` 上限 1 MiB。上述钩子每次限时 10 秒。脚本出错或超时会保留改写前的请求或丢弃事件。请求或尝试钩子无法取得虚拟机时，网关返回 429 `plugin_overloaded`。服务端中间件另共享 25 毫秒。

[API · English](../en/development/plugins.md) · [API · 简体中文](../zh/development/plugins.md)

---

← [开发扩展](extensions.md)　 · 　[查询供应商配额](quota.md) →
