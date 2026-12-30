# Wivre 插件开发与发布

Wivre 使用独立签名目录。默认目录随网关一起分发，离线可用，有效期见 [registry.json](../internal/server/plugin/catalog/registry.json)。客户端只向当前网关请求目录。所有示例都需要所有者明确安装和启用。

|插件|可验证的功能|权限与限制|
|---|---|---|
|[DeepSeek](wivre/deepseek/manifest.json)|在新增渠道时填写 OpenAI 兼容协议、服务地址和模型候选|没有凭据。必须核实模型名称，在渠道中自行输入 API 密钥。保留 [1.0.0](wivre/deepseek-v1/manifest.json) 供回退|
|[额度概览](wivre/quota/manifest.json)|页头工具打开额度状态和重置时间，分页读取|需要 `read_channels`。没有上报额度的渠道会标为未知|
|[请求诊断](wivre/diagnostics/)|查看经过裁剪的事件，控制保留条数|使用安装实例的 KV，可能含渠道名、模型名和脱敏的凭据标识|
|[故障切换提醒](wivre/alerts/manifest.json)|按渠道合并一分钟内的切换提醒|需要 `webhook` 及管理员已配置的目标名称。留空不发送|

## 从空目录接入一个供应商

在仓库根目录构建工具，或使用发行物中的 Linux 可执行文件。先在隔离工作区演练。

```bash
go build -o /tmp/wivre-plugin ./cmd/wivre-plugin
/tmp/wivre-plugin init ./sample-provider example.provider
/tmp/wivre-plugin validate ./sample-provider
/tmp/wivre-plugin test ./sample-provider
/tmp/wivre-plugin pack ./sample-provider ./example.provider-1.0.0.axplugin
sha256sum ./example.provider-1.0.0.axplugin
```

模板地址 `example.invalid` 不能用于推理。将 `manifest.json` 中的地址、协议和模型换成供应商给出的实际值。`providers` 可含 1 至 32 个预设，每个预设需要唯一 ID、名称、协议、纯 HTTPS 地址和 1 至 128 个不重复的模型 ID。支持 `openai` 与 `anthropic`。插件不能用这个字段携带密钥或注入自定义传输。现有 `axonhubVersion`、`.axplugin` 和 `window.axonhub` 名称作为兼容接口保留。

`validate` 与 `test` 共用服务端包解析器，涵盖清单、资源、模块和声明导出检查。`dev DIRECTORY` 每秒检查一次变化。它们会加载已声明的服务端 JS，请只在可信且隔离的环境中使用。运行时验证需要另外执行 [网关集成演练](../scripts/wivre/provider-e2e.mjs)。`pack` 按稳定顺序打包 `manifest.json`、可选的 `plugin.js`、`lib/*.js` 和 `ui/` 资源。`verify FILE EXPECTED-SHA256` 在加载模块前先校验完整包的摘要。摘要应来自可信的已签名索引。

## 为供应商增加配额查询

参考[供应商余额示例](examples/quota-preset/manifest.json)。在 `providers[]` 的每个预设中可选声明 `quota`。安装、启用后，只有已启用、协议和 HTTPS 基址完全匹配、具备相应有效凭据的渠道才会出现。打开「设置 → 供应商配额」会列出插件、渠道、账号序号及请求地址。点击查询才会向对应账号发起一次 GET。已有内置查询继续按采集设置工作。

|字段|约定|
|---|---|
|`path`|供应商同一 HTTPS 主机和端口下的绝对路径，例如 `/v1/account/balance`。只接受字母、数字、连字符、下划线和路径分隔符。禁止查询串、跨域和重定向|
|`auth`|默认 `bearer` 使用渠道 API 密钥。`x-api-key` 使用相应请求头。`oauth` 仅使用匹配渠道有效的 OAuth 访问令牌|
|`unit`|`USD`、`CNY`、`EUR`、`tokens`、`requests` 或 `credits`|
|`remaining`、`limit`、`used`|供应商响应中的数字或十进制字符串路径，例如 `data.remaining`。可省略 `remaining` 并同时映射 `limit` 和 `used`，由网关计算差额|
|`resetAt`|可选的重置时间路径，返回 RFC 3339 字符串或 Unix 秒|

网关负责认证和解析。扩展不会收到密钥、访问令牌或原始响应。查询超时为 8 秒，响应上限为 64 KiB。返回的读数只用于展示，不修改渠道路由。更换版本、停用插件或更改渠道后，旧查询入口需要重新获取。供应商没有开放配额接口时无法查询，不能用本地统计推算余额。

## 独立发布

```bash
/tmp/wivre-plugin keygen "$HOME/.wivre-catalog-keys"
/tmp/wivre-plugin publish ./release-candidate https://plugins.example.org/catalog \
  "$HOME/.wivre-catalog-keys/registry.key" ./example.provider-1.0.0.axplugin
```

密钥目录须为新目录。保护其权限，只分发 `registry.pub`。`publish` 生成一个新目录，包含包、注册表、公钥和分离签名。它不推送 Git，也不发送网络请求。每次发布应列出需保留的所有版本。相同 ID 和版本的包内容不可替换。先在自己的 HTTPS 站点准备包，再一致地切换索引和签名。索引按签发日期加三个月到期，过期后不能新装或升级。已保存的渠道仍可工作。预先续签并通过旧的可信通道验证目录身份。

在网关启动环境中显式设置市场来源。例如下方的公钥和 URL 均为占位，须换成实际值。

```json
[
  {
    "id": "example",
    "name": "Example",
    "indexURL": "https://plugins.example.org/catalog/registry.json",
    "verificationKey": "<raw-base64-ed25519-public-key>"
  }
]
```

变量名为 `WIVRE_PLUGIN_MARKETS`，值为上述 JSON 数组。缺省使用内置目录，显式数组替换默认来源，空数组关闭市场。最多 16 个来源。仅配置运营者信任的目录和公钥。每次变更前检查来源、目标版本和权限。安装时校验目录签名、有效期和包摘要。来源身份包括 ID、索引 URL 和验证公钥。跨来源替换会被拒绝。不要直接删除仍有数据的插件以绕开来源检查。

在市场选择旧版本即可请求切换。仍需审查新增权限、网络范围、供应商或表定义的变化。先保存配置及插件数据副本。降级包不能撤销外部动作或自动逆转数据库迁移。停用供应商预设不会改写已有渠道。第三方程序化扩展将获得所授能力，尤其要审慎评估 `sql`、网络、请求正文和 Webhook 权限。签名验证发布来源，无法替代代码审查。

[完整扩展契约](../docs/zh/development/plugins.md) · [English reference](../docs/en/development/plugins.md) · [兼容示例](examples/)。`community/` 保留上游示例源码，不会自动加入市场。Wivre 不承诺直接运行 Magpie 包。

## 核对恢复包

使用经构建验证的 CLI 在仓库根目录执行以下命令，输出目录应为新目录。

```bash
python3 -B scripts/wivre/acceptance/pack-beta9.py /path/to/wivre-plugin /tmp/wivre-beta9-check
```

它重新打包四个插件的五个原始版本，对照 2026 年 12 月恢复前留存的 [SHA-256 清单](../scripts/wivre/acceptance/beta9-packages.sha256)，并逐个调用 CLI 校验。包内容的比对与当前签名验证分开进行。若校验失败，先比对源码、文件清单、编译工具和归档格式，不要覆盖旧版本的记录。发布新功能时使用新版本号和对应的新清单。

## 在途请求与回退复测

[供应商演练](https://github.com/tinelese/wivre-recovery/actions/runs/51937010321)从空实例开始，用隔离的本地 HTTPS 地址和临时签名目录安装声明式预设。系统用预设创建渠道和项目密钥，经 `/v1/models` 发现模型。客户端收到第一个文本增量时，模拟上游暂停发送。网关在同一进程内完成确认升级，既有渠道仍只提供原来选定的模型。上游恢复后，客户端收到完整文本、用量和结束标记。

回退、停用、卸载及关闭模拟目录后，既有渠道仍可发出下一条请求。随后暂停并恢复 SQLite 副本转换，在副本上重新启动并发出第三条请求。演练逐条核对渠道、模型、请求、执行、追踪、会话与用量，合计 63 个合成令牌。该结果只覆盖声明式供应商预设，未替第三方可执行插件验证持久化数据迁移和外部动作回退。
