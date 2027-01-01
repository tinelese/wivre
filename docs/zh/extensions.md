**[Wivre](../../README.zh-CN.md)**  /  [Wivre 使用指南](index.md)  /  07

[English](../en/extensions.md) · **简体中文** · [日本語](../ja/extensions.md) · [한국어](../ko/extensions.md) · [Español](../es/extensions.md) · [繁體中文](../zh-TW/extensions.md) · [Français](../fr/extensions.md) · [Русский](../ru/extensions.md)

# 开发扩展

先从供应商预设入手。最小的实用扩展只需要一个 `manifest.json` 文件，无须执行 JavaScript 就能预填渠道的协议、地址和模型列表。工具 `wivre-plugin` 随[命令行](cli.md)包提供。

下列示例需要支持 `.wivplug` 的网关。先运行 `wivre-plugin --help`，确认工具支持该格式。旧版 CLI 请配合对应版本的手册使用。

## 1 · 创建预设

```sh
wivre-plugin init ./sample example.provider
```

打开 `sample/manifest.json`。演练时保留 `example.provider`。正式分发前，选用独有的、小写字母开头的点分 ID。宿主用基础版本号检查 `axonhubVersion`。这个字段名是包格式的一部分，须保留原样。

```json
{
  "schemaVersion": 1,
  "id": "example.provider",
  "name": "My provider",
  "version": "1.0.0",
  "axonhubVersion": "^1.0.0",
  "pluginApiVersion": 1,
  "providers": [
    {
      "id": "default",
      "protocol": "openai",
      "name": "My provider",
      "baseURL": "https://example.invalid/v1",
      "models": [
        "example-model"
      ]
    }
  ]
}
```

真实调用前，按供应商文档替换 `example.invalid` 和 `example-model`。每份清单支持 1 至 32 个预设，每个预设包含 1 至 128 个不重复的模型 ID。协议可选 `openai` 或 `anthropic`。地址使用 HTTPS，不能含凭据、查询参数和片段。用户在 Wivre 中自行填写凭据。

## 2 · 校验与打包

```sh
wivre-plugin validate ./sample
wivre-plugin test ./sample
wivre-plugin pack ./sample ./example.provider-1.0.0.wivplug
```

`validate` 和 `test` 都通过宿主解析器加载包，检查声明、资源和导出。运行时行为需要另测。`wivre-plugin dev ./sample` 每秒重新检查一次。只加载可信代码。`pack` 创建新文件并输出 ID、版本和 SHA-256。

验证下载的扩展时，把下方 `SHA256` 换成从可信发布者获得的 64 位小写十六进制摘要。校验通过后才加载模块。

```sh
wivre-plugin verify ./example.provider-1.0.0.wivplug SHA256
```

Wivre 仍可导入旧的 `.axplugin` ZIP 包。若要为旧宿主打包，请执行 `wivre-plugin pack-legacy ./sample ./example.provider-1.0.0.axplugin`，并确认对方支持插件使用的 API。

### 私下离线传递插件包

公开市场包无需口令。私下传递时，用 `passgen` 生成仅当前账号可读写的随机口令文件。请将它放在源码和发布目录之外，单独传递。自备口令文件也应仅限本人访问，口令为一行 12 至 4096 字节的非空白文本。

```sh
wivre-plugin passgen ../private.pass
wivre-plugin seal ./example.provider-1.0.0.wivplug ./private.wivplug ../private.pass
```

将 `SHA256` 换成可信来源提供的**密封文件**摘要。接收方在本机执行后两条命令，只上传解封后的包。每次输出都要用新路径。

```sh
wivre-plugin verify ./private.wivplug SHA256 ../private.pass
wivre-plugin unseal ./private.wivplug ./restored.wivplug ../private.pass
```

## 3 · 在 Wivre 中验收

以测试网关所有者身份打开**插件 → 上传插件包**，选择 `.wivplug` 并检查授权。在**已安装**中启用。新建渠道时，在输入凭据之前选择 **My provider**，核对地址、协议和模型。演练用的是示例地址，确认预填结果后取消即可。

禁用扩展，重新打开选择器，预设应消失。已有渠道保留保存时的值。接下来可以[查询供应商配额](quota.md)、了解[钩子、页面与权限](sdk.md)，或学习[扩展签名与分发](publishing.md)。

## 试用示例

[十个示例项目](../../plugins/examples/README.md)涵盖余额查询、请求钩子、页面、定时任务和事件处理。离线使用时，把 `examples.zip` 解压到手册首页 `index.html` 所在的目录。建议在测试网关上先试 `temperature-cap`。`failover-guard` 会在达到阈值后禁用渠道。

---

← [备份与恢复](operations.md)　 · 　[钩子、页面与权限](sdk.md) →
