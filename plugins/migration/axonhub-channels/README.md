# AxonHub 渠道导出到 Wivre

将 `.axplugin` 安装在原 AxonHub 中，用当前账号选择渠道，下载本地 `.wivchannels` 文件。插件不会修改源渠道。迁移期间可以继续使用原实例。

## 使用方法

1. 在 AxonHub 中由所有者打开 **插件管理 → 上传插件包**，选择 [wivre.axonhub-channels-1.0.0.axplugin](https://github.com/tinelese/wivre/releases/download/v1.0.0-beta30/wivre.axonhub-channels-1.0.0.axplugin)。
2. 启用 **Export channels to Wivre**，核对插件 ID 为 `wivre.axonhub-channels`，仅授予 `read_channels`。无需配置出站地址。操作账号也须有读取渠道的权限。
3. 在侧栏打开 **导出到 Wivre → 读取并预览渠道**。确认名称、地址、模型、标签和源状态，取消勾选不想迁移的渠道。展开各行可核对完整模型列表。页面会显示跳过原因。
4. 点击 **下载 .wivchannels**。若浏览器或较早的宿主版本限制了下载，点击 **查看文件内容**，复制全部文本并在本地以 UTF-8 保存为 `axonhub-channels.wivchannels`。
5. 在 Wivre 的 **上游渠道 → 批量导入** 中选择这个文件并核对预览。源状态仅供参考。导入后在 Wivre 中为每个渠道配置凭据，检查目标地址，测试后再启用。核对完毕后可停用或卸载源插件。

## 文件中包含什么

[示例文件](example.wivchannels) 展示了版本 1 的完整字段。顶层包含 `format`、`version`、`channels`。每条记录包含渠道类型、名称、基础地址、支持的模型、测试模型、源状态、标签和排序权重。重复模型和标签会合并，缺失或已失效的测试模型会替换为首个支持的模型。

插件只查询这八个渠道字段和分页信息。没有后台脚本、外网授权、定时任务、KV 写入或数据库直连。不会查询凭据、密文、备注、代理、请求头、端点覆盖、路由规则、账单和日志。需要这些设置时请在目标实例单独配置。

文件是明文，可能包含内部地址和项目名。插件会拒绝带有用户信息、查询参数、片段、占位符、编码或歧义路径的地址，并过滤常见的凭据格式。自定义文本仍可能含有私人信息。请在本地检查文件内容，妥善保存并在迁移完成后清理。

- 每次读取最多 1,000 条，单份文件最多 5 MiB。超出大小时减少勾选数量并分组保存。**查看下一批** 会替换当前预览。
- 地址须为 HTTP(S)，使用 ASCII 主机名、IPv4 或括号内的 IPv6。CommandCode 要求 HTTPS。xAI 订阅要求官方地址。缺少地址或可用模型、权重超出 0–100 的渠道需要单独处理。
- 获取列表期间尽量避免增删渠道。分页响应不全、总数改变、权限不足或查询出错都会清除本次预览。可重新读取。分页读取不提供数据库快照。

## Compatibility and GitHub CI

Install the package in **AxonHub → Plugins → Upload package**, enable it with only `read_channels`, then open **Export to Wivre**. Review your selections before saving the local file. In Wivre, import it on **Channels**, review each destination and configure credentials separately before enabling traffic.

The source contract is the AxonHub 1.x page API at upstream commit `a115251a3a63e49e2bb3f30d14bcb2fd1b9df15b`. It uses the host-provided `_axonhub/bridge.js`, `window.axonhub.ready()` and `window.axonhub.graphql()`. A build with plugin pages and the channel fields in [the query](ui/export.js) is required. In-frame downloads depend on AxonHub change #2982 and the browser's download settings.

The following commands are for the GitHub CI job, from the repository root. The browser check requires the frontend's Playwright dependency, Chromium via `CHROMIUM` and `unzip`.

```sh
node --test plugins/migration/axonhub-channels/export.test.mjs
mkdir -p dist
wivre-plugin pack-legacy plugins/migration/axonhub-channels dist/axonhub-channels.axplugin
node plugins/migration/axonhub-channels/browser.mjs dist/axonhub-channels.axplugin
```

The packer includes only `manifest.json` and `ui/`. The browser fixture uses the v1 bridge, the iframe sandbox and the host's content security policy with simulated GraphQL replies. It checks the downloaded file against the import fixture and clears the preview after denied access. A production installation and real channel migration require a separate check against the intended host version.
