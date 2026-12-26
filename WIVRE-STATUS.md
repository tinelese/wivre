# Wivre 1.0.0-beta9 评审范围

这是供试用的独立快照。源码基于 [AxonHub 6a11623f](https://github.com/StarTrai1/axonhub/commit/6a11623f8f9b77339b3a3f7154dc701bec9448fe)。原有版权和许可说明见 [NOTICE](NOTICE) 与 [修改清单](MODIFICATIONS.md)。产品源码和已签名的插件快照可从[公开主仓库](https://github.com/tinelese/wivre-recovery)取得，独立的目录维护仓库保留为私有。仅手动启动验证，换机及旧版迁移请参考[恢复说明](RECOVERY.md)。

## 可评审的内容

- 桌面启动器可在本机运行网关，或连接受信任的 HTTPS 管理地址。默认本机监听 `127.0.0.1:18090`。远程连接保留端口和部署子路径，展示网关身份，支持最近地址与忘记操作。桌面、浏览器和 Android 使用同一套管理页面。
- 桌面采用透明品牌标志、侧边导航和顶栏。手机提供底部导航与渠道、请求卡片，保留完整表格切换。支持深浅主题、减少动效、降低透明度和中英文。共享的基础控件覆盖保留的高级页面。部分复杂表格仍需要横向滚动。
- 项目密钥、模型、工作台、请求、逐次执行、统计、集成、账户、权限与系统设置沿用原有业务能力。接入页提供保留当前子路径的 Codex 和 Claude Code 配置预览和复制。没有修改宿主机上的客户端配置。
- 首页的今日、本周、上周和本月按网关时区统计全部请求。成功率只统计已完成与失败两种结果。取消、待处理和处理中计入请求量。无已结束结果时成功率显示为短横线。用量日志继续独立统计。旧接口 `requestStats` 保留原口径，新界面使用 `requestVolume`。
- [Android 客户端](android/README.md) 使用系统 WebView 管理已有网关。设备端保存地址和浏览配置，网关数据库仍保留在服务端。调试包有调试签名，发行包未签名。
- [插件 SDK](plugins/README.md) 包含独立签名目录、发布前本地打包验证、供应商预设、页面、入口和事件示例。随附四个插件共五个版本。内置签名快照的到期时间保存在 registry.json 的 expires 字段。到期前需要重新签发并更新快照。公开下载地址尚未启用。不要安装来源未经审查的代码插件。
- [存储](STORAGE.md) 将压缩档位和数据保留分开。旧 SQLite 库可只读清点，复制后分批优化、恢复进度、复核数据并生成独立文件。源库保持原状。完整迁移还需处理外部对象、证书、配置、插件和日志。

## 跨平台复测

- [Linux 与管理页面](https://github.com/tinelese/wivre-recovery/actions/runs/51933820505)通过本机和远程模式、API、插件及 182 次浏览器检查。20 个自动无障碍视图没有报告违规，透明效果上的文字对比度仍需人工核查。
- [Windows Server 2025](https://github.com/tinelese/wivre-recovery/actions/runs/52000419939)实测候选包静默安装、启动、卸载保留资料、便携版重新打开同一网关。Windows 交互式安装和系统信誉提示另验。
- [Apple 芯片](https://github.com/tinelese/wivre-recovery/actions/runs/52000604128)与 [Intel macOS](https://github.com/tinelese/wivre-recovery/actions/runs/52000420021)验证通用包内两个架构、应用元数据和首次启动。移动应用后再次启动，实例标识保持一致。该任务直接运行应用程序，不代表已签署或公证。
- [Linux 容器](https://github.com/tinelese/wivre-recovery/actions/runs/51937923536)在只读根文件系统和普通用户下创建、移除和重新创建容器，挂载目录保留同一实例。没有推送镜像。
- [Android 11](https://github.com/tinelese/wivre-recovery/actions/runs/52000978118)验证旧 WebView 的外部浏览器提示，取消后重新打开原工作区。
- [Android 15](https://github.com/tinelese/wivre-recovery/actions/runs/52000419922)验证调试包和单独的回环 HTTPS 测试应用。详见[设备演练](android/README.md#设备演练)。
- [中英文页面复测](https://github.com/tinelese/wivre-recovery/actions/runs/52004449490)涵盖登录页和九个管理页面，共 38 个视图。320 和 1440 像素宽度下，默认及两倍根字号的文档和主内容区均未横向溢出。446 次键盘落点可见。以渲染背景和文本颜色抽测 3,536 个位置，未发现低于对应阈值的样本。两种宽度、两种语言下均用键盘激活了概览页的“跳到主要内容”。
- [Web 与工具测试](https://github.com/tinelese/wivre-recovery/actions/runs/52004449639)通过 634 个 Web 单测、1 个静态资源测试、10 个存储及清理用例和两个版本的 TypeScript 检查。另有 [18 条完整网关数据迁移](https://github.com/tinelese/wivre-recovery/actions/runs/51936642574)和 [10 GiB 合成表副本续跑](https://github.com/tinelese/wivre-recovery/actions/runs/51936348146)。
- [后端与独立模块](https://github.com/tinelese/wivre-recovery/actions/runs/51936642498)记录 106 条包测试通过结果。另有[生成代码一致性](https://github.com/tinelese/wivre-recovery/actions/runs/51936642954)和[插件在途升级、回退及追踪核对](https://github.com/tinelese/wivre-recovery/actions/runs/51937010321)。
- 各项使用的提交和产物可在对应运行记录中查看。评审包中同一提交的详细结果见解压后的 ACCEPTANCE.md 与 evidence/build.json。

## 统计口径

- 首页按网关时区计算当日和各周期的请求量。分析页显示筛选时区和每日统计时区。日期选择器以当前设备的本地时间取值，趋势图按网关日历日汇总。未指定日期范围时，概览和各维度统计全部匹配记录，趋势图默认显示最近 30 天。“首次使用至今”取可见请求和用量记录中更早的时间。
- 请求数涵盖所有状态。成功率为成功数除以成功和失败的合计。只有待处理、处理中或取消的记录时，成功率显示为横线。用量记录取自用量日志，筛选按各自表中的时间、项目、渠道、模型和密钥生效。用户筛选通过其密钥与显式密钥条件取交集。请求和用量的记账时间、路由后的模型或渠道可能不同。
- 已知费用只合计已记录金额。明确零价算已计价，空价格保留为缺价。部分计价时附小计标记和计价记录数。已知费用趋势在无价格时断开。用量和费用统计不能替代上游出账。
- 兼容字段 `analyticsOverview.totalRequests` 仍表示用量日志条数。页面另取 `requestVolume`。`pricedRecords` 表示已记录金额的用量行数。各维度按调用量排行的结果同时返回同一组的金额，避免跨排行匹配。会话和追踪沿用各自已完成请求的汇总范围。

## 复核方法与限制

按照 [构建说明](BUILDING.md) 复测。评审压缩包的 `ACCEPTANCE.md` 和下载目录的 `SHA256SUMS` 记录对应二进制的测试结果和文件摘要。对照使用固定版本、合成 SQLite 数据和本地模拟供应商。浏览器测试会真实提交表单并完成请求。静态检查、自动化页面检查和虚拟显示器无法替代真实设备与实际使用者验收。

仍需使用目标 Android 设备确认不同系统材质、手势、软键盘、跨站登录、断线与恢复、升级和功耗。Windows 与 macOS 仍需在目标设备复核安装提示、升级流程和交互体验。真实供应商的推理、费用与额度需有可用的专用测试账户。现有 10 GB 数据库的空间收益、耗时、数据完整性及回切须在一致备份上验证。本版没有直接修改生产库、切换生产流量、签署发行 APK 或发布正式版本。
