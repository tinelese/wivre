# Wivre extension examples

[English](../../docs/en/extensions.md) · [简体中文](../../docs/zh/extensions.md) · [日本語](../../docs/ja/extensions.md) · [한국어](../../docs/ko/extensions.md) · [Español](../../docs/es/extensions.md) · [繁體中文](../../docs/zh-TW/extensions.md) · [Français](../../docs/fr/extensions.md) · [Русский](../../docs/ru/extensions.md)

Use the matching [CLI archive](../../docs/en/cli.md) and a disposable Wivre gateway. For offline work, extract `examples.zip` into the manual directory to complete the source tree. Run the following commands there or at the repository root.

```sh
wivre-plugin validate ./plugins/examples/temperature-cap
wivre-plugin pack ./plugins/examples/temperature-cap ./temperature-cap.axplugin
```

Review the manifest, upload the new file under **Plugins** and enable it for one test. Disable it when done. Changes to channels, shared data or external systems can persist. Use a new ID when distributing your own extension.

| Project | What to try | What to watch |
|---|---|---|
| [Provider quota](quota-preset/manifest.json) | Inspect the balance query and field mapping | Replace the placeholder address before using a credential |
| [Temperature Cap](temperature-cap/README.md) | Change a chat parameter | The hook overwrites lower values too |
| [Session trace](dsh-session-trace/README.md) | Group requests from DeepSeek Harness | Explicit trace headers take precedence |
| [Event Log](event-log/README.md) | Subscribe to events and display a history | The newest records share extension storage |
| [Notes](notes/README.md) | Build a page and persist shared notes | Listing channels uses `read_channels` |
| [Toolbar notes](toolbar-notes/README.md) | Launch a dialog from the toolbar | Other users can see saved text |
| [Table Todos](table-todos/README.md) | Store records with a schema | Grant `tables` |
| [Model catalog](model-catalog-check/README.md) | Schedule a check and update a badge | A failed fetch leaves the last result in place |
| [Star history](star-history/README.md) | Fetch an external chart via the host | Two network grants, one for each endpoint |
| [Failover Guard](failover-guard/README.md) | Count failures and notify a webhook | **Disables a channel**, even without a target |

## 简体中文

离线使用时，将手册里的 `examples.zip` 解压到手册根目录，在该目录或仓库根目录执行上面的命令。用独立的测试网关检查权限，再上传、启用并验证结果。测试后停用扩展，并单独撤销已写入的数据或渠道变更。`failover-guard` 达到阈值就会禁用渠道，即使未指定通知目标也会执行。
