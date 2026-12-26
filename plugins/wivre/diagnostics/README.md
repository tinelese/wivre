# 请求诊断

`wivre.diagnostics` 订阅清单列出的事件，将序号、事件名称、时间、渠道、模型及有限的诊断摘要写入当前安装实例的 KV。配置 `keep` 限制保留条数。界面入口及默认值以 [manifest.json](manifest.json) 为准。卸载前如果需要保留历史，请先备份插件数据。

来源为 AxonHub 的 [event-log 示例](../../examples/event-log/)，Wivre 改动了清单、标识和展示文案。原有 [许可证](../../../LICENSE) 和 [NOTICE](../../../NOTICE) 继续随源码分发。
