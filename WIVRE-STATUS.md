# Wivre 版本与验收范围

## Beta10 当前状态

- 当前预览版本为 `1.0.0-beta10`，Android 与 macOS 版本号为 1010。完整候选包仍在 GitHub Actions 验证中。当前可访问的已通过完整候选是较早构建，包含集成工具栏和 macOS 无系统菜单改动，但早于 Android 测试包名修正。不要把它称作最终 beta10 包。
- 桌面与 Android 共用同一套完整管理工作区。Android 可通过 HTTPS 管理远程实例，也可由用户主动启动绑定本机回环地址的前台网关服务，数据保存在应用私有目录。正式发行 APK 尚未签名。
- 首次界面语言跟随系统语言，中文系统的首屏和界面已有自动截图覆盖。个人/团队模式首启可选，并可随时更改。此选择筛选导航项目，不替代服务器端账号权限。
- 桌面和移动工具栏已合并为一体化玻璃外观。桌面以集成工具栏配合侧边导航，移动端使用底部导航，并提供带搜索和分类的“全部功能”面板，减少逐级下拉寻找页面的操作。macOS 原生 Wivre/Edit 菜单项已移除，Wivre 工作区工具栏仍然保留。
- 安全边界方面，桌面使用设备本地随机所有者秘密和短时、一次性的回环交接，不会把凭据静默重置。桌面首启不再要求用户另设传统密码。独立 VPS 首次初始化仍走当前所有者密码流程。产品目前没有原生 WebAuthn/passkey 登录。面向团队的建议方案是通过 HTTPS 接入支持 passkey 的 OIDC 身份提供方，另行完成授权、恢复与设备撤销测试。
- 2026-12-27 新 VPS 已部署 beta10 Linux 候选 `61f51b9994921d0fce5d947cdd2942fdaccc40e7`，仅监听 `127.0.0.1:18090`。目前是空数据库，尚未创建管理员或导入旧数据。旧 VPS 的文件和托管备份依服务商第 9 条无法取回。详见 [新 VPS 恢复记录](RECOVERY.md#新-vps-恢复现状) 和 [回环部署操作说明](deploy/VPS-LOOPBACK.md)。
- 自动截图验证覆盖中文首启、个人/团队模式、320、390、820 和 1440 像素布局及完整功能面板。Linux、Windows、macOS 15 和 macOS 26 Intel 原生桌面任务已通过，包含应用首启截图。Android 15 最近一次设备运行暴露出测试工具仍使用旧 beta10 调试包名的问题，修正已推送，API 35 与 API 24 的复测在运行。过去一次 API 35 原生网关启动还出现过 seccomp 崩溃，因此 Android 本机网关仍须以修正后的真实设备记录关闭该项。

## Beta9 历史评审范围

以下是 beta9 的历史记录，不代表 beta10 验收。该独立快照源码基于 [AxonHub 6a11623f](https://github.com/StarTrai1/axonhub/commit/6a11623f8f9b77339b3a3f7154dc701bec9448fe)。原有版权和许可说明见 [NOTICE](https://github.com/tinelese/wivre-recovery/blob/main/NOTICE) 与 [修改清单](https://github.com/tinelese/wivre-recovery/blob/main/MODIFICATIONS.md)。产品源码和已签名的插件快照可从[公开主仓库](https://github.com/tinelese/wivre-recovery)取得，独立的目录维护仓库保留为私有。仅手动启动验证，换机及旧版迁移请参考[恢复说明](https://github.com/tinelese/wivre-recovery/blob/main/RECOVERY.md)。

## 可评审的内容

- 桌面启动器可在本机运行网关，或连接受信任的 HTTPS 管理地址。默认本机监听 `127.0.0.1:18090`。远程连接保留端口和部署子路径，展示网关身份，支持最近地址与忘记操作。桌面、浏览器和 Android 使用同一套管理页面。
- 桌面采用透明品牌标志、侧边导航和顶栏。手机提供底部导航与渠道、请求卡片，保留完整表格切换。支持深浅主题、减少动效、降低透明度和中英文。共享的基础控件覆盖保留的高级页面。部分复杂表格仍需要横向滚动。
- 项目密钥、模型、工作台、请求、逐次执行、统计、集成、账户、权限与系统设置沿用原有业务能力。接入页提供保留当前子路径的 Codex 和 Claude Code 配置预览和复制。没有修改宿主机上的客户端配置。
- 首页的今日、本周、上周和本月按网关时区统计全部请求。成功率只统计已完成与失败两种结果。取消、待处理和处理中计入请求量。无已结束结果时成功率显示为短横线。用量日志继续独立统计。旧接口 `requestStats` 保留原口径，新界面使用 `requestVolume`。
- [Android 客户端](https://github.com/tinelese/wivre-recovery/blob/main/android/README.md) 使用系统 WebView 管理已有网关。设备端保存地址和浏览配置，网关数据库仍保留在服务端。调试包有调试签名，发行包未签名。
- [插件 SDK](https://github.com/tinelese/wivre-recovery/blob/main/plugins/README.md) 包含独立签名目录、发布前本地打包验证、供应商预设、页面、入口和事件示例。随附四个插件共五个版本。内置签名快照的到期时间保存在 registry.json 的 expires 字段。到期前需要重新签发并更新快照。公开下载地址尚未启用。不要安装来源未经审查的代码插件。
- [存储](https://github.com/tinelese/wivre-recovery/blob/main/STORAGE.md) 将压缩档位和数据保留分开。旧 SQLite 库可只读清点，复制后分批优化、恢复进度、复核数据并生成独立文件。源库保持原状。完整迁移还需处理外部对象、证书、配置、插件和日志。

## Beta9 跨平台复测历史

本轮安装包对应 [源码 b89579796d](https://github.com/tinelese/wivre-recovery/tree/b89579796d14f20aef05293d768dcb338fe1d9be)。平台选择、SHA-256 清单与逐项证据见[预览包核验记录](https://github.com/tinelese/wivre-recovery/blob/main/PREVIEW.md)。

- [Linux 与管理界面](https://github.com/tinelese/wivre-recovery/actions/runs/52005553850)完成 182 次浏览器检查、51 个旧路由核对、供应商流式请求、插件升级与回退。20 个自动无障碍页面未报告违规。
- [Windows](https://github.com/tinelese/wivre-recovery/actions/runs/52007823198)、[Apple 芯片 Mac](https://github.com/tinelese/wivre-recovery/actions/runs/52007823173)及 [Intel Mac](https://github.com/tinelese/wivre-recovery/actions/runs/52007823286)验证同一 beta9 安装包。安装或移动应用后再次启动，实例标识保持一致。
- [换目录恢复](https://github.com/tinelese/wivre-recovery/blob/main/PREVIEW.md#用两次构建演练换机)使用两个提交的 beta9 构建，分别在 Windows、Linux 和两种 Mac 架构上核验。更新后从另一份用户目录打开数据库和所有者秘密的独立副本，确认本机 SQLite 与日志路径重建正确，项目可读写，源库和备份摘要未变。
- [Android 模拟器](https://github.com/tinelese/wivre-recovery/blob/main/android/README.md#本轮六个系统镜像)在 API 24、30、35、36、37.0 和 37.2 上完成 70 项原调试包检查和 34 项隔离 HTTPS 检查。API 35 和 36 另测中文、双倍字号和软键盘。
- [大字号、键盘和对比度](https://github.com/tinelese/wivre-recovery/actions/runs/52007829997)覆盖中英文 38 个视图、446 次可见焦点移动和 3,536 个背景采样位置。
- [Web 和构建工具](https://github.com/tinelese/wivre-recovery/actions/runs/52005952246)通过 634 个 Web 单测、类型检查、10 个存储用例和 1 个静态资源测试。[后端](https://github.com/tinelese/wivre-recovery/actions/runs/52005510307)记录 106 个 Go 包通过结果。[生成一致性](https://github.com/tinelese/wivre-recovery/actions/runs/52005510279)覆盖 Ent、GraphQL 和插件打包工具。
- [33,000 条完整网关数据迁移](https://github.com/tinelese/wivre-recovery/actions/runs/52007826397)和[五轮串行性能对照](https://github.com/tinelese/wivre-recovery/actions/runs/52007826479)使用合成内容和回环供应商。[容器](https://github.com/tinelese/wivre-recovery/actions/runs/52005952208)验证只读根目录与普通用户下重建后的实例身份。
- [生成变更清单](https://github.com/tinelese/wivre-recovery/actions/runs/52008702058)在固定 AxonHub 基线下复核新增的可再生成工具。此次安装包对应的旧构建来源另见[换目录演练记录](https://github.com/tinelese/wivre-recovery/blob/main/PREVIEW.md)。

## 统计口径


- 首页按网关时区计算当日和各周期的请求量。分析页显示筛选时区和每日统计时区。日期选择器以当前设备的本地时间取值，趋势图按网关日历日汇总。未指定日期范围时，概览和各维度统计全部匹配记录，趋势图默认显示最近 30 天。“首次使用至今”取可见请求和用量记录中更早的时间。
- 请求数涵盖所有状态。成功率为成功数除以成功和失败的合计。只有待处理、处理中或取消的记录时，成功率显示为横线。用量记录取自用量日志，筛选按各自表中的时间、项目、渠道、模型和密钥生效。用户筛选通过其密钥与显式密钥条件取交集。请求和用量的记账时间、路由后的模型或渠道可能不同。
- 已知费用只合计已记录金额。明确零价算已计价，空价格保留为缺价。部分计价时附小计标记和计价记录数。已知费用趋势在无价格时断开。用量和费用统计不能替代上游出账。
- 兼容字段 `analyticsOverview.totalRequests` 仍表示用量日志条数。页面另取 `requestVolume`。`pricedRecords` 表示已记录金额的用量行数。各维度按调用量排行的结果同时返回同一组的金额，避免跨排行匹配。会话和追踪沿用各自已完成请求的汇总范围。

## 复核方法与限制

按照 [构建说明](https://github.com/tinelese/wivre-recovery/blob/main/BUILDING.md) 复测。评审压缩包的 `ACCEPTANCE.md` 和下载目录的 `SHA256SUMS` 记录对应二进制的测试结果和文件摘要。对照使用固定版本、合成 SQLite 数据和本地模拟供应商。浏览器测试会真实提交表单并完成请求。静态检查、自动化页面检查和虚拟显示器无法替代真实设备与实际使用者验收。

仍需使用目标 Android 设备确认不同系统材质、手势、软键盘、跨站登录、断线与恢复、升级和功耗。Windows 与 macOS 仍需在目标设备复核安装提示、升级流程和交互体验。真实供应商的推理、费用与额度需有可用的专用测试账户。现有 10 GB 数据库的空间收益、耗时、数据完整性及回切须在一致备份上验证。本版没有直接修改生产库、切换生产流量、签署发行 APK 或发布正式版本。
