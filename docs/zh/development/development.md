[Wivre 使用指南](../index.md) · [专题参考](../advanced.md) · [English](../../en/development/development.md)

# Wivre 开发

从[源码指南](../development.md)和[原生构建说明](../../development/BUILDING.md)开始。当前维护分支为 [main](https://github.com/tinelese/wivre/tree/main)。CLI、网页、桌面与 Android 共用网关源码。

- **协议变更** · 参考[请求处理](../getting-started/request-processing.md)和[协议转换](transformation-flow.md)。覆盖流式和非流式路径。
- **持久化** · 检查[数据模型](erd.md)、[授权检查](authz-coding-guidelines.md)和[存储边界](../../operations/STORAGE.md)。使用隔离副本。
- **扩展** · 修改宿主前先看[打包教程](../extensions.md)和 [API 契约](plugins.md)。
- **评审** · 说明可观察的变化，附回归测试，并参考[协作流程](git-workflow.md)。
