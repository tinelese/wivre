# Wivre 版本与验收范围

## Beta11 正在验收

- 当前 Beta11 源码提交为 [410a5dbc7e](https://github.com/tinelese/wivre-recovery/commit/410a5dbc7e)。第一次候选构建 [Actions run 52162248878](https://github.com/tinelese/wivre-recovery/actions/runs/52162248878) 因 API 密钥启用状态的浅色文字对比度不足而取消，未生成可用包。最新提交 [0ca6e5f45f](https://github.com/tinelese/wivre-recovery/commit/0ca6e5f45f) 修复对比度；VPS 全页面无障碍检查覆盖 20 个视图，0 项违规。最终候选正在 [Actions run 52165440473](https://github.com/tinelese/wivre-recovery/actions/runs/52165440473) 中重新构建，所有平台验收通过前无可下载包。已完成的界面目标包括深色玄武岩黑与熔岩红、暖白浅色主题、品牌登录和首次启动页、个人版与团队版首页、设置分类、桌面侧栏、手机底部常用操作，以及共用全量管理页面。模式筛选只改变呈现内容，不扩展用户权限。
- 隔离 VPS 工作区通过前端构建、633 项单测、两套 TypeScript 检查、假网关创建后登录和登出入口检查、个人/团队模式操作、团队路由转个人版、设置分类和浏览器历史、中文系统语言夹具、移动及桌面多宽度布局和自动无障碍检查。工作区检查 0 条无障碍违规、无横向溢出、顶部栏高度 57 px。交互截图留在 VPS 的 `~/quick-log/58948e6-design-YbLwp4`，不包含在公开仓库中。
- 整体 Go 后端重测中 `internal/server`、`internal/server/api` 与 `internal/mobile` 均通过。Responses API 压缩续传子测试第一次整套运行偶发失败，隔离运行通过，第二次完整套件也通过。
- Beta11 的 Android 调试包使用独立包名 `io.github.tinelese.wivre.debug.beta11`、标签 Beta 11 和 `versionCode 1011`，预期与 Beta10 并装。Android 桌面图标沿用红龙图形。Beta11 全平台候选仍未构建，精确候选的 Android 模拟器、Windows/macOS/Linux 原生安装验收均待候选生成后运行。正式 APK 未签名。
- 网页远程账号仍使用已有账户认证。桌面本地网关在设备上使用本机所有者身份，不暴露密码给浏览器。当前没有内建 passkey。团队远程身份建议以 HTTPS OIDC 加 passkey 身份提供方为首选，同时保留可审计的恢复流程。必须先配置重置和设备撤销，才适合要求完全无密码。

## Beta10 上一个完整候选

- 最新完整可下载预览包为 1.0.0-beta10，源码提交 [5331574a02a0a05a194494be60b3431262e25278](https://github.com/tinelese/wivre-recovery/commit/5331574a02a0a05a194494be60b3431262e25278)，[GitHub Actions 构建成功](https://github.com/tinelese/wivre-recovery/actions/runs/52120070464)。已生成 Linux、Windows、macOS 通用版、Android 四种架构调试及未签名发行包和评审包。正式 Android 发行 APK 尚未签署。
- 这一轮旧 UI 的浏览器 182 项检查、TypeScript、插件工具、服务器、桌面构建、Windows/macOS 包结构、Linux 安装与隔离工作区检查均通过。语言与完整工作区能力说明见下方及 [PREVIEW.md](https://github.com/tinelese/wivre-recovery/blob/main/PREVIEW.md)。这些旧包不包含 Beta11 当前设计提交。
- 原生桌面系统语言优先于浏览器或设备语言，用户可另选并记住界面语言。该启动策略保留于 Beta11。
- Android Beta10 的安装图标为红龙标。Beta11 正在将同一红龙标纳入新版候选。API 24 和 35 及 Windows/macOS 最新候选安装结果待 Beta11 构建。
- Beta10 桌面第一次启动会自动使用设备本地所有者身份。远程网页登录有独立账户密码。当前推荐团队使用支持 passkey 的 HTTPS OIDC 身份提供方，并保留账户恢复流程。
- 新 VPS 仍运行早期恢复候选 61f51b9994921d0fce5d947cdd2942fdaccc40e7，仅监听 127.0.0.1:18090。Beta11 候选尚未部署。数据库为空，没有创建所有者或导入旧资料。旧 VPS 文件和托管备份因服务商第 9 条不可访问。详见 RECOVERY.md。
- [10 GiB 合成存储续跑演练](https://github.com/tinelese/wivre-recovery/actions/runs/52118845287)的 7 项复制测试通过，41,728 条合成请求/用量记录经两次暂停后续跑并完成校验；源摘要不变、回复序列一致。此结果不代表 VPS 真实数据。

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
