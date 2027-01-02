# Wivre · verification scope

[Release history](https://github.com/tinelese/wivre/releases) · [Build workflows](../../.github/workflows/) · [Reproduce a check](../development/BUILDING.md) · [简体中文指南](../zh/index.md)

## Beta 32

[Gateway and replay tests](https://github.com/tinelese/wivre/actions/runs/53278304959) · [Windows controls](https://github.com/tinelese/wivre/actions/runs/53277694278) · [Android variants](https://github.com/tinelese/wivre/actions/runs/53277698838)

Replay tests use synthetic histories, including a blank relay message before a tool call and a native checkpoint. The original provider can reject other inputs with the same generic 400 response. The LAN checks cover browser guidance, subnet restrictions and project keys. Firewall prompts and actual reachability depend on the local network.

Android uses the same release identity across versions. Check the certificate fingerprint in the published build record. Older debug betas have separate storage. Keep the original until the imported backup has been checked.

## Beta 31

[Editor and relay checks](https://github.com/tinelese/wivre/actions/runs/53222855487) · [Keyboard and touch controls](https://github.com/tinelese/wivre/actions/runs/53221126881) · [Windows updater processes](https://github.com/tinelese/wivre/actions/runs/53206409539) · [Plugin catalog](https://github.com/tinelese/wivre-plugins/actions/runs/53201846110)

The [CLI package tests](https://github.com/tinelese/wivre/actions/runs/53218152610) drive a real terminal on Linux and macOS. They occupy 8090, reject an invalid number and a second occupied port, check cancellation, and connect to the newly chosen URL without rewriting the configuration.

The browser exercises creation, cancellation and edits with a disposable gateway. A dedicated listener rejects even a connection while a disabled channel is being configured. The tests also cover an explicitly selected stored key, a proxy that refuses the connection, a same-host destination change and channel readback after reopening.

A local relay supplies model prices and billing records. A batch of five measures overlap, including time to first byte. Provider queues, billing delays, private discounts and traffic from other clients can affect real results. No live account or provider charge is required for these checks.

Windows process tests cover startup, early exit, cancellation and failure after the database may have opened. They do not simulate a future public release. Keep a copy of the program and a matching backup as described in [Recovery](../operations/RECOVERY.md).

## Beta 30

[Channel walkthrough](../en/gateway.md) · [Desktop and mobile controls](https://github.com/tinelese/wivre/actions/runs/53133854464) · [Tool runs and catalog prices](https://github.com/tinelese/wivre/actions/runs/53132494088) · [Plugin and import checks](https://github.com/tinelese/wivre/actions/runs/53132242840)

The browser checks run against disposable gateways. They read back disabled channels after import, test cancelling and saving routing changes, and compare the selected model’s four tool results with requests received by a simulated provider. The phone screenshots cover 320 and 390 CSS pixels. Pricing examples include New API ratios, Sub2API token rates, conflicting groups and a disabled model plaza. The gateway preserves custom rates. Only the provider can confirm account-specific charges.

The [Windows desktop run](https://github.com/tinelese/wivre/actions/runs/53131389540) and [Android API 35](https://github.com/tinelese/wivre/actions/runs/53131381572) and [API 37 emulators](https://github.com/tinelese/wivre/actions/runs/53131385643) cover device controls. Open [LAN access](../en/install.md) from the local workspace on a trusted network. Firewall consent and Wi-Fi reachability depend on the actual device and network.

Beta 30 included a settings-only migration tool as a separate attachment. The current source tree accepts encrypted channel transfers and uses a native signed plugin catalog.

The following sections describe earlier builds and their original verification scope.

## Beta 29

[Seven-language screenshots](https://github.com/tinelese/wivre/actions/runs/53097624289) · [Settings and provider checks](https://github.com/tinelese/wivre/actions/runs/53099718925) · [Shared listener tests](https://github.com/tinelese/wivre/actions/runs/53095855461) · [Channel walkthrough](../en/gateway.md) · [Windows installer languages](https://github.com/tinelese/wivre/actions/runs/53095421070)

The screenshots use the selected UI language and a loopback provider. The Traditional Chinese guide uses the Simplified Chinese controls. Accounting examples contain three requests, two usage records and 120 tokens. Tool checks deliberately run separately. Only an explicit check with a usable result marks a tool as verified. Ordinary requests do not change the indicator.

One simulated key declared six concurrent requests. A second scenario completed four overlapping requests without declaring a maximum. A third returned HTTP 429. The tests distinguish these cases, preserve an edited limit and read saved settings back from the gateway. Provider catalog prices use the model ID and input/output units. A live provider can charge for verification and may withhold its limits or prices.

[Local sharing](../en/install.md) starts off. The [Android emulator](https://github.com/tinelese/wivre/actions/runs/53098291674) verifies the confirmation dialog, project-key access, management isolation and immediate disconnection. The [desktop tests](https://github.com/tinelese/wivre/actions/runs/53098797945) exercise legacy loopback migration and check the scope of the Windows firewall arguments. These tests do not change a personal firewall. Firewall approval, Wi-Fi isolation and device policy depend on the network and operating system. The [market guide](../en/publishing.md) covers independent signing keys and custom catalog URLs. The [Docker examples](../en/deploy.md) use the same version in the direct command, Compose defaults and Helm chart. The portable Windows archive contains a single Wivre.exe with embedded icons.

## Beta 28

[Channel and usage walkthrough](../en/gateway.md) · [Screenshot run](https://github.com/tinelese/wivre/actions/runs/52994256109) · [Earlier Beta 27](https://github.com/tinelese/wivre/releases/tag/v1.0.0-beta27)

The overview and usage pages show three requests to a loopback provider. Two returned usage, for a total of 120 tokens. Only one has a known price. The channel screenshots use separate image generation and editing calls with a test image. The console offers English and Simplified Chinese. Examples in other languages use localized project and channel names with real console labels. Tool states report recent standalone calls. A channel without matching history remains unverified.

Quota checks use simulated provider responses, including a change in remaining capacity while a request waits for a slot. Concurrent requests, tool exceptions and delays in reporting can consume reserved capacity. The optional setup code is exercised with a local PostgreSQL container. The earlier deployment preview did not provision a hosted service or database.

The [Windows installer preview](https://github.com/tinelese/wivre/actions/runs/52994400595) checks the native folder picker and compares all four corners over two background colors. The Windows Server desktop showed transmission without blur. A separate test renders known stripes through the same Composition clip and Gaussian effect. A physical Windows 11 desktop remains unverified.

Use the release notes and checksums for the published commit. Run links below describe what each workflow is designed to check. A run applies to its own revision.

| Area | Checks | Limits |
|---|---|---|
| [Gateway](../../.github/workflows/hosted.yml) | API, routing, storage, streaming, metering and a signed test catalog | Controlled providers and synthetic usage |
| [CLI](../../.github/workflows/cli.yml) | Linux, Windows and macOS on x64 and ARM64, packaging, configuration and restart | No production publisher signatures |
| [Desktop](../../.github/workflows/native.yml) | Installation, profiles, local and HTTPS workspaces, updates and rollback | Windows Server cannot establish physical Windows 11 wallpaper blur. No Apple notarization. |
| [Android](../../.github/workflows/device.yml) | Emulator profiles, ABI packages and temporary signing rehearsals | Debug identity differs per beta. No OEM power-management or production signing guarantee. |
| [Manual](../../.github/workflows/manual.yml) | Eight languages, runnable extension examples and offline rendering | Eight guides use the seven supported interfaces. |
| [Containers](../../.github/workflows/ghcr.yml) | Linux amd64 and arm64, health, persistence, reverse proxy and Helm rendering | Helm rendering alone does not exercise a live Kubernetes cluster. |

The [Beta 26 report](../beta26/verification.json) and [measurements](../operations/STORAGE.md) are separate historical evidence. Provider availability, first output time, cache hits and billable cost depend on real accounts and traffic.

<details>
<summary>Earlier versions and test boundaries · 历史版本与验收记录</summary>

## Beta26 候选版

[Beta26 候选包](https://github.com/tinelese/wivre/actions/runs/52864680220) · [Windows](https://github.com/tinelese/wivre/actions/runs/52864680220/artifacts/18288293993) · [Android ARM64](https://github.com/tinelese/wivre/actions/runs/52864680220/artifacts/18290030010) · [macOS](https://github.com/tinelese/wivre/actions/runs/52864680220/artifacts/18289243408) · [Linux](https://github.com/tinelese/wivre/actions/runs/52864680220/artifacts/18289920440) · [ARMv7](https://github.com/tinelese/wivre/actions/runs/52864680220/artifacts/18289084181) · [x86](https://github.com/tinelese/wivre/actions/runs/52864680220/artifacts/18289860771) · [x86_64](https://github.com/tinelese/wivre/actions/runs/52864680220/artifacts/18288288949) · [评审包](https://github.com/tinelese/wivre/actions/runs/52864680220/artifacts/18289676574)

[离线预览](../beta26/index.html) · [界面与操作](../design/WIVRE-DESIGN.md) · [安装与恢复](../operations/RECOVERY.md) · [性能和存储](../operations/STORAGE.md) · [供应商扩展](../zh/development/plugins.md#读取供应商配额) · [校验清单](../beta26/SHA256SUMS) · [核验记录](../beta26/verification.json)

候选提交为 [d4cd6620ef](https://github.com/tinelese/wivre/tree/d4cd6620ef611efa49630bbc33d9d0b823c15f19)。8 组制品中有 17 个评审文件和 4 份 Android 构建记录，均已按 SHA-256 校验。GitHub 制品预计保留到 2027-01-30。退出托盘和网关后先保留全套备份，在独立目录中试用。其他网关的旧库不能用作 Wivre 的启动库。

### 安装器和桌面

|场景|检查结果|
|---|---|
|Windows 安装包|使用真实安装程序检查安装路径、目录选择、取消、确认、安装和卸载。[Windows Server](https://github.com/tinelese/wivre/actions/runs/52867555240) 可透景。|
|[安装控件和录屏](https://github.com/tinelese/wivre/actions/runs/52864754965)|中文、英文、放大字体、键盘、系统对比度和关闭动画。校准背景切换时，主窗口红蓝分量差变化 43，目录窗口变化 43。条纹响应没有明显衰减，无法从 Server 截图确认真实模糊。|
|[进度轨道](../beta26/setup-flow.mp4)|采集 120 帧。固定在 343/544 像素的 42 帧中，未填充段亮度极差为 0。反光与流动纹理的亮度相关系数为 0.941，接触阴影为 -0.937。|
|顶部拖动|安装后进入个人版。在 976 和 1320 像素宽度分别拖动中间和偏左位置，指针横移 48 像素，窗口各移动 48, 48, 48, 48 像素。两种宽度都验证最小化和恢复。|
|托盘|菜单跟随本机工作区语言。切换三个数据库驱动时分开保存地址，用真实临时实例完成六次连接和三次保存重开。见 [MySQL、PostgreSQL 和 SQLite](https://github.com/tinelese/wivre/actions/runs/52864827958)。|
|侧栏和设置|六次收放共采样 143 帧，标题位置与透明度没有反向跳变。二级菜单 20 次切换，检查 451 帧，一级目录位置稳定。|

Windows 11 本机 Acrylic、跨显示器混合缩放、实际账号和各厂商 Android 设备仍需独立实测。安装录像使用相同的控件，预览进度不代表实际安装耗时。

### 连接和数据

- **渠道**　添加、编辑、复制共用布局。连接、模型、路由、传输和重试在四种窗口尺寸下逐区检查，共 20 组。普通编辑不提交已有凭据，保存后用原凭据完成一次回环调用。原生 Responses WebSocket 图片复用经过创建、重开、关闭和后端回读。另见 [Codex 渠道检查](https://github.com/tinelese/wivre/actions/runs/52864811066)。
- **登录与配额**　检查 Codex、Claude Code、Gemini 和 Grok 的入口和登录起始地址。[隔离网关联调](https://github.com/tinelese/wivre/actions/runs/52864766286)从签名目录安装扩展，覆盖匹配账号、HTTPS 返回 71.25、余额为零、接口失败、停用和版本替换。详见[配额声明](../../internal/objects/plugin_quota.go)和[供应商查询](../../internal/server/biz/plugin_quota.go)。
- **模型价格与用量**　[自动价格来源](../../internal/server/biz/reference_quote.go)覆盖手工设置、模型库和可确定的参考价。浏览器核对四种宽度下的两个下拉列表。用量测量整块点击、键盘和切换焦点。趋势、时段、性能共六张图检查绘图区宽度和可见图形。
- **上游拒绝**　[恢复条件](../../internal/server/orchestrator/wivre_responses_relay.go)与[回归测试](../../internal/server/api/wivre_responses_relay_test.go)覆盖完整的 314 项历史、HTTP、WebSocket、SSE、关闭重试、连续拒绝和已输出内容。特定 `30000` 拒绝最多受控恢复一次。原始报错缺少具体参数，无法确认原账号的根因。
- **图片与延迟**　[412 轮模拟会话](https://github.com/tinelese/wivre/actions/runs/52864748623)中，两版收到相同的 507,325,549 B。上游 TCP 字节降至约 1/250.20。首个可见文本 P50 为 189.72 → 93.93 ms（−50.49%），完成 P50 为 225.04 → 118.02 ms（−47.55%）。同会话密钥保持率与供应商报告的 Token 缓存率分别说明。详见 [性能报告](../operations/STORAGE.md) 和 [实际转发条件](../../internal/server/orchestrator/responses_attempt.go)。
- **连续调用和断线**　[大图对照](https://github.com/tinelese/wivre/actions/runs/52864685903)中，客户端请求 JSON 共 6,847,115,686 B，内联图片数据占 97.44%，单条最大 25,200,286 B。两版收到的图片和文本逐字节一致。网关向上游发送的 TCP 字节从 6,847,797,172 降至 25,353,147，缩小到原来的 0.370%（约 1/270.1）。首字 P50 为 2,496.26 → 1,107.19 ms，完成 P50 为 2,744.70 → 1,201.24 ms。[同版客户端对照](https://github.com/tinelese/wivre/actions/runs/52864691147)和[单次 84 MB 与断线测试](https://github.com/tinelese/wivre/actions/runs/52862831004)单列。普通 Responses 与 Codex 转换请求都覆盖断线、上游拒绝前序 ID 和切换窗口。超出恢复预算的请求未截断或重复计费。
- **续传归档**　[校验与恢复](https://github.com/tinelese/wivre/actions/runs/52862818904)。两组均由客户端在第 3 轮开始续传。完成 P50 为 517.40 → 148.44 ms，P95 为 741.59 → 187.93 ms。进程分配量 P50 从 456.05 MiB 变为 129.25 MiB。每组 824 份归档按顺序重开，恢复出的 13,694,050,667 B 原始输入与输出完全一致。每次读取只复用当次缓冲区，核对原始身份、不可变版本、损坏记录及媒体策略变化。
- **历史与索引**　[数据库识别](../../internal/server/db/wivre_storage.go)、[索引更新](../../internal/server/db/schema_default_filter.go)、[块复用](../../internal/server/biz/request_body_chunks.go)、[流式事件](../../internal/server/biz/wivre_events.go)。模拟会话整库新增空间变化 −63.08%。独立进程逐条读回每轮的 824 份归档，另验证新版能读取 Beta25 的快照。对 Beta23 未重压副本验证 18 组记录，再用另一份未压缩大库离线重压、暂停、续跑和回退。主文件从 10.25 GiB 变为 3.70 GiB，读回 33,000 对请求和回复及 693,000 个 Token。
- **长连接**　24 轮断线交接对照检查上游 WebSocket 的真实存活数量。另有双连接对照、审计仍未完成时重新接入和已有活跃连接拒绝新连接的检查。
- **常规调用**　三次独立运行，每版合计 18,000 次计时请求。各次吞吐变化为 +1.97%、+8.37%、+1.02%。合并 15 组配对的中位数为 +1.97%，P95 相差 -0.062 毫秒。14 组同时满足吞吐下降不超过 5% 且 P95 最多增加 5 毫秒。供应商耗时、并发和实际压缩率取决于用户负载。

### 升级和检查记录

桌面从 Beta25 升级，再从独立备份恢复。Android 调试 APK 在 API 24 手机、API 35 手机和平板验证。API 24、35、37.2 模拟器以相同临时密钥签署 Beta25 和 Beta26 发行 APK 后原地升级。另有 [Windows 从 Beta23 升级](https://github.com/tinelese/wivre/actions/runs/52868688033)和 [API 35 从 Beta23 升级](https://github.com/tinelese/wivre/actions/runs/52867715254)。Android 调试版按版本独立，发行文件没有正式签名。

Windows 从 Beta23 升级的[首次目录测量](https://github.com/tinelese/wivre/actions/runs/52867708160)在 250 毫秒后过早检查新目录，记录错误时该目录已存在，界面仍在更新。[复测](https://github.com/tinelese/wivre/actions/runs/52868688033)使用相同候选包和 SHA-256，只更新了[检查脚本](https://github.com/tinelese/wivre/commit/b924b3423cfedb47b1a62c00fbabb04c51f84aa3)。点击创建一次后，同时等待目录存在、列表可操作、地址栏和安装路径正确，再验证新建数量、没有多余子目录和后续安装过程。

网关、协议、桌面、打包四个模块共 105 个 Go 测试包报告通过。前端单元测试 650 项，浏览器 188 项，工作区 63 个视图，触控 45 个场景。Android 单元测试 13 项。字号与对比度检查覆盖 102 个视图，1,172 个键盘焦点和 10,152 个文字采样点，低于阈值 0 个。自动无障碍检查报告 0 个违规，仍有需要人工判断的项目。

[Windows](https://github.com/tinelese/wivre/actions/runs/52867555240) · [Ubuntu](https://github.com/tinelese/wivre/actions/runs/52867597252) · [macOS 15](https://github.com/tinelese/wivre/actions/runs/52867565921) · [macOS 26](https://github.com/tinelese/wivre/actions/runs/52867571301) · [macOS 26 Intel](https://github.com/tinelese/wivre/actions/runs/52867602597) · [Android API 24](https://github.com/tinelese/wivre/actions/runs/52867592338) · [Android API 35](https://github.com/tinelese/wivre/actions/runs/52867582168) · [API 35 平板](https://github.com/tinelese/wivre/actions/runs/52867576989) · [字号与对比度](https://github.com/tinelese/wivre/actions/runs/52867587232) · [API 24 发行包升级](https://github.com/tinelese/wivre/actions/runs/52867613700) · [API 35 发行包升级](https://github.com/tinelese/wivre/actions/runs/52867608278) · [API 37.2 发行包升级](https://github.com/tinelese/wivre/actions/runs/52867619313) · [网关迁移与回退](https://github.com/tinelese/wivre/actions/runs/52867625281) · [串行对照](https://github.com/tinelese/wivre/actions/runs/52867632062) · [侧栏与桌面标题](https://github.com/tinelese/wivre/actions/runs/52867637731) · [完整网关大库升级](https://github.com/tinelese/wivre/actions/runs/52867560706)

[Go 与协议](https://github.com/tinelese/wivre/actions/runs/52862825045) · [前端类型与单元测试](https://github.com/tinelese/wivre/actions/runs/52864760600) · [网关联调](https://github.com/tinelese/wivre/actions/runs/52864766286) · [生成文件与扩展工具](https://github.com/tinelese/wivre/actions/runs/52864783131) · [临时容器](https://github.com/tinelese/wivre/actions/runs/52864816245) · [来源清单](https://github.com/tinelese/wivre/actions/runs/52864771726) · [Windows 桌面](https://github.com/tinelese/wivre/actions/runs/52864788623) · [macOS 桌面](https://github.com/tinelese/wivre/actions/runs/52864794026) · [Linux 桌面](https://github.com/tinelese/wivre/actions/runs/52864799773)

上述测试只使用隔离资料和模拟供应商。未接入付费账号，未迁移生产数据，未公开发布。以下为历史验收记录。

---

## Beta25 候选版

[Beta25 候选包](https://github.com/tinelese/wivre/actions/runs/52728060357) · [Windows](https://github.com/tinelese/wivre/actions/runs/52728060357/artifacts/18233151196) · [Android ARM64](https://github.com/tinelese/wivre/actions/runs/52728060357/artifacts/18232742723) · [macOS](https://github.com/tinelese/wivre/actions/runs/52728060357/artifacts/18232797522) · [Linux](https://github.com/tinelese/wivre/actions/runs/52728060357/artifacts/18232996783) · [ARMv7](https://github.com/tinelese/wivre/actions/runs/52728060357/artifacts/18232996853) · [x86](https://github.com/tinelese/wivre/actions/runs/52728060357/artifacts/18231369721) · [x86_64](https://github.com/tinelese/wivre/actions/runs/52728060357/artifacts/18233016656) · [评审包](https://github.com/tinelese/wivre/actions/runs/52728060357/artifacts/18232666563)

[界面与操作](../design/WIVRE-DESIGN.md) · [升级和恢复](../operations/RECOVERY.md) · [存储测量](../operations/STORAGE.md) · [供应商扩展](../zh/development/plugins.md#读取供应商配额) · [SHA-256](../beta25/SHA256SUMS) · [核验记录](../beta25/verification.json)

候选源码为 [cdf59306e7](https://github.com/tinelese/wivre/tree/cdf59306e7d6fa20ce241109f45147ce1fa21b39)。同一轮构建包含 8 组制品、17 个下载文件和 4 份 Android 构建记录，均按 SHA-256 核对过。GitHub 制品预计保留到 2027-01-29。安装前请完全退出网关和托盘，在独立副本上验证新版，保留旧程序和升级前快照。Wivre 不再打开其他网关的数据库。

### Wivre 后端改动入口

- [启动前的数据库归属判断](../../internal/server/db/wivre_storage.go)、[Wivre 历史升级](../../internal/ent/migrate/datamigrate/wivre_beta24.go)、[按项目复用正文](../../internal/server/biz/request_body_chunks.go)。
- [回复与流式记录的二进制格式](../../internal/server/biz/wivre_frames.go)、[逐条保留事件的批量编码](../../internal/server/biz/wivre_events.go)、[备份解包](../../internal/server/backup/backup_ops.go)与[恢复](../../internal/server/backup/restore.go)。
- [配额接口的声明](../../internal/objects/plugin_quota.go)、[匹配账号与请求供应商](../../internal/server/biz/plugin_quota.go)、[查询权限](../../internal/server/gql/plugin_quota.go)、[自动定价](../../internal/server/biz/reference_quote.go)。
- [Responses 断点恢复条件](../../internal/server/orchestrator/wivre_responses_relay.go)与[网关回归用例](../../internal/server/api/wivre_responses_relay_test.go)。

### 账号与渠道

- **编辑已有渠道**　连接、模型、路由、传输、重试分别组织。测试在 1320、390、320 像素宽和 844 × 390 横屏逐区检查，共 20 组。保存普通改动时请求省略已有凭据，保存后使用原凭据向回环服务发出推理请求。另有 [Codex 编辑器检查](https://github.com/tinelese/wivre/actions/runs/52728081914)。
- **OAuth 与模型价格**　检查了 Codex、Claude Code、Gemini、Grok 的入口和授权起始地址。价格菜单在四种宽度逐项检查服务商与模型列表。自动关联覆盖显式渠道单价、模型库和确定的参考单价。合成联调用没有手填渠道价格的模型完成了记账。没有匹配的模型仍显示未定价。
- **供应商配额**　[集成演练](https://github.com/tinelese/wivre/actions/runs/52725941429)从已签名目录安装并启用扩展。设置和顶部菜单在 320、390 和 1320 像素宽度下读取 HTTPS 模拟供应商的账号余额。接口返回 71.25、零和错误时分别核对结果。还检查了停用、替换版本、拒绝重定向和无效响应。只有上游提供接口且渠道匹配时才能查询。Beta24 曾有的本地预算不再参与调度。
- **断点恢复**　[后端测试](https://github.com/tinelese/wivre/actions/runs/52728051992)覆盖无参数的特定 `30000` 拒绝、同时包含对话和工具结果的 314 项 WebSocket 历史、HTTP 与 SSE、关闭重试、连续拒绝和已经输出内容。重试限制为一次，受已有策略约束。输出后不会重新提交。真实报错缺少上游参数名，尚未在原账号复现。

### 桌面与移动

- **安装器**　Windows Server 实际安装器覆盖系统语言、消息字体、路径回填、键盘、系统对比度和卸载取消。[中文控件录屏](../beta25/setup-flow.mp4)与[取样记录](https://github.com/tinelese/wivre/actions/runs/52727422248)来自相同安装控件的预览程序。120 帧中，进度固定为 343/544 像素的 42 帧内，未填充段亮度极差为 0。高光与岩浆亮度相关系数为 0.925，接触阴影为 -0.905。高对比度、禁用动画和目录选择器覆盖主窗口也分别验证。Server 截图显示实色回退，Windows 11 本地毛玻璃透景和多屏混合缩放仍待真机核对。
- **拖动和托盘**　安装后进入个人版，在 976 和 1320 像素宽分别拖动顶部正中和约三分之一处，四次指针各移动 48 像素，实际窗口横移 48, 48, 48, 48 像素。两种宽度均可最小化及恢复。桌面菜单测试覆盖中英文和系统选择。远程工作区不改动本机托盘。
- **设置与导航**　工作区侧栏六次收放采样 197 帧，标题保持原位置，透明度变化没有反向闪回。设置二级菜单 15 次操作共检查 330 帧，一级目录位置稳定。用量页验证整块点击、标题、数值、说明、边角、空格、Enter，以及在同一帧内的焦点切换。侧栏与顶部可分别从有权访问的功能中添加入口。
- **桌面升级**　Windows、Ubuntu、macOS 15、macOS 26 和 macOS 26 Intel 以 Beta23 开始，验证升级与独立备份恢复。另做 [Windows 从 Beta24 升级](https://github.com/tinelese/wivre/actions/runs/52731268104)。
- **Android**　API 24 手机、API 35 手机和平板验证调试 APK。调试版按版本隔离。API 24、35、37.2 模拟器用临时密钥签署 Beta23 与 Beta25 的发行包并覆盖升级。另做 [API 35 从 Beta24 升级](https://github.com/tinelese/wivre/actions/runs/52731276340)。API 24 手机的第一次检查被模拟器中 Messenger 的崩溃弹窗遮挡，第二次使用相同调试 APK 通过。发行包未正式签名，尚未验证 ARM 真机、各厂商后台限制和长时间续航。

### 存储与验证范围

[数据对照与回退](../operations/STORAGE.md)使用合成 SQLite 数据。直接启动未重压的 Beta23 副本并重启，核对 18 组记录以及行号、时间与用量。另用未压缩的合成大库验证离线重压、中途暂停与续跑。主文件从 10.25 GiB 变为 3.70 GiB。逐条核对 33,000 组请求与回复和 693,000 个 Token，回退在另一份独立快照上完成。真实数据的比率随已有压缩、媒体占比等变化。

三次独立运行，每版合计 18,000 次计时请求。各次吞吐变化为 −9.02%、−0.53%、−0.74%。合并 15 组配对的中位数为 −1.84%，P95 相差 +0.020 毫秒。11 组同时满足吞吐下降不超过 5% 且 P95 最多增加 5 毫秒。这组回环试验没有显示稳定的整链路提速。另在 [MySQL 与 PostgreSQL 临时实例](https://github.com/tinelese/wivre/actions/runs/52735531804) 验证了存储归属、重复块复用、跨项目拒读和重启后逐字节回放。

网关主模块、协议模块、桌面和打包工具共有 104 个 Go 测试包报告成功。前端 639 项单元测试、188 次浏览器检查、63 个工作区视图、45 个触控场景，Android 13 项单元测试。字号与对比度检查覆盖 102 个视图，1,172 个键盘焦点和 10,170 个文字采样点，低于检查阈值 0 个。自动化无障碍规则报告 0 个违规，仍有需要人工判断的项目。

[Windows](https://github.com/tinelese/wivre/actions/runs/52731176400) · [Ubuntu](https://github.com/tinelese/wivre/actions/runs/52731236402) · [macOS 15](https://github.com/tinelese/wivre/actions/runs/52731190815) · [macOS 26](https://github.com/tinelese/wivre/actions/runs/52731198697) · [macOS 26 Intel](https://github.com/tinelese/wivre/actions/runs/52731243624) · [Android API 24](https://github.com/tinelese/wivre/actions/runs/52731228840) · [Android API 35](https://github.com/tinelese/wivre/actions/runs/52731214226) · [API 35 平板](https://github.com/tinelese/wivre/actions/runs/52731206986) · [字号与对比度](https://github.com/tinelese/wivre/actions/runs/52731221846) · [API 24 发行包升级](https://github.com/tinelese/wivre/actions/runs/52731259490) · [API 35 发行包升级](https://github.com/tinelese/wivre/actions/runs/52731250987) · [API 37.2 发行包升级](https://github.com/tinelese/wivre/actions/runs/52731266876) · [网关迁移与回退](https://github.com/tinelese/wivre/actions/runs/52731275155) · [串行对照](https://github.com/tinelese/wivre/actions/runs/52731282891) · [侧栏与桌面标题](https://github.com/tinelese/wivre/actions/runs/52731290526) · [完整网关大库升级](https://github.com/tinelese/wivre/actions/runs/52731182932)

[Go 与协议](https://github.com/tinelese/wivre/actions/runs/52728051992) · [前端类型与单元测试](https://github.com/tinelese/wivre/actions/runs/52728074614) · [网关联调](https://github.com/tinelese/wivre/actions/runs/52725941429) · [生成代码与插件工具](https://github.com/tinelese/wivre/actions/runs/52728088561) · [临时容器](https://github.com/tinelese/wivre/actions/runs/52725953301) · [来源清单](https://github.com/tinelese/wivre/actions/runs/52728067344) · [Windows 桌面测试](https://github.com/tinelese/wivre/actions/runs/52718897565) · [macOS 桌面测试](https://github.com/tinelese/wivre/actions/runs/52722102382) · [Linux 桌面测试](https://github.com/tinelese/wivre/actions/runs/52718910820)

测试只使用隔离资料和模拟供应商，未接入付费账号、未迁移生产库、未公开发布。验证记录列出了各次工作的源码版本。下文为历史版本结果。

## Beta23 候选版

[Beta23 候选包](https://github.com/tinelese/wivre/actions/runs/52652277371) · [Windows](https://github.com/tinelese/wivre/actions/runs/52652277371/artifacts/18201256960) · [Android ARM64](https://github.com/tinelese/wivre/actions/runs/52652277371/artifacts/18201595938) · [macOS](https://github.com/tinelese/wivre/actions/runs/52652277371/artifacts/18201715198) · [Linux](https://github.com/tinelese/wivre/actions/runs/52652277371/artifacts/18199559596) · [ARMv7](https://github.com/tinelese/wivre/actions/runs/52652277371/artifacts/18200409378) · [x86](https://github.com/tinelese/wivre/actions/runs/52652277371/artifacts/18200663584) · [x86_64](https://github.com/tinelese/wivre/actions/runs/52652277371/artifacts/18199609550) · [评审包](https://github.com/tinelese/wivre/actions/runs/52652277371/artifacts/18201915131)

候选源码 [b442edccdb](https://github.com/tinelese/wivre/tree/b442edccdbf44ec32d3638875872ca6e2af83c4b)。下载后按各目录的 SHA256SUMS 或[仓库内 17 项清单](../beta23/SHA256SUMS)核对文件。另附[验收数据](../beta23/verification.json)。GitHub 制品预计保留到 2027-01-29。查看[逐页截图和操作指南](../design/WIVRE-DESIGN.md)。

- **Windows**　在英文 Windows 上检查了实际安装器、目录选择与回填、取消卸载、系统消息字体和显示语言。开启高对比度后仍使用同一目录选择器。UI Automation 核对了 13 个控件的名称、类型与键盘可达性。在文件夹列表中选中一项，恢复普通配色后路径不变，Esc 取消后焦点回到浏览按钮。另用[中文控件预览](https://github.com/tinelese/wivre/actions/runs/52644163177)核对上述路径、150% 文字大小、两种动画偏好、正在运行提示、可收起的详情和完成页。
- **设置与入口**　移除了剩余的旧配色与字体选项样式和文案。[工作区专项检查](https://github.com/tinelese/wivre/actions/runs/52651660871)在强制配色下区分当前菜单和键盘焦点，验证记录开关和说明、菜单切换和未保存状态。按权限核对全部功能、侧栏、顶部和手机底栏，保留菜单溢出和替换入口的测试。模型路由只有完整列表，核对中英文详情、缺失参考价、零价和逐行操作名称。
- **侧栏**　[直接复验已打包的网关](https://github.com/tinelese/wivre/actions/runs/52659924533)。使用 Wivre Desktop 项目名，976、1024 和 1440 像素宽下的六次收放共采样 186 次，项目名没有重新挂载、移位或反向闪回。
- **前端**　两套类型检查、635 项前端单测、188 项浏览器检查、63 个工作区视图、45 个触控场景。自动化无障碍检查覆盖 26 个页面视图和 57 个工作区视图，未报告自动规则违规，仍有需要人工判断的条目。字号检查覆盖 102 个视图的正常和双倍根字号、1,178 个键盘焦点和 10,182 个文字对比度采样点，没有页面横向溢出。
- **桌面升级**　Windows、Ubuntu、macOS 15 与 macOS 26 的 Apple 芯片机型、macOS 26 的 Intel 机型完成 Beta22 到 Beta23 更新、重启和隔离备份恢复。分别写入原资料与恢复副本，核对两边的项目和文件。
- **Android 试用**　13 项单元测试。API 24、API 35 手机和 API 35 平板模拟器验证调试包，测试 HTTPS 使用单独的 QA 包。不同版本的调试包保留各自的数据。ARM64 调试包 57.86 MiB，未签名发行包 50.60 MiB。
- **Android 发行包升级**　在 [API 24](https://github.com/tinelese/wivre/actions/runs/52655104348)、[API 35](https://github.com/tinelese/wivre/actions/runs/52655098208)、[API 37.2](https://github.com/tinelese/wivre/actions/runs/52655111706) 手机模拟器上演练覆盖升级。每台模拟器用独立的临时密钥为两个版本签名。覆盖升级后核对应用 UID、网关实例、已保存的地址和停止状态。在 API 35 和 37.2 上另核对中文与个人工作区。退到桌面后的第 4、8、12 秒均能读取本机网关，强制停止后能够手动重启。上一轮 Beta21 至 Beta22 的 [API 24](https://github.com/tinelese/wivre/actions/runs/52642171744) 和 [API 35](https://github.com/tinelese/wivre/actions/runs/52641359780) 演练也已通过。
- **网关**　[迁移、回读和回退](https://github.com/tinelese/wivre/actions/runs/52655118090)与[同机串行对照](https://github.com/tinelese/wivre/actions/runs/52655125801)使用本次候选包和合成上游。另用 [Beta22 大库演练](https://github.com/tinelese/wivre/actions/runs/52638611254)逐条核对 33,000 组请求和响应并验证回退副本。详见[数据与性能报告](../operations/STORAGE.md)。
- **验收边界**　实体 Android 手机、厂商后台限制与耗电、中文 Windows 实机、人工读屏体验、真实供应商计费、生产迁移、正式分发签名和 macOS 公证仍待验证。临时密钥仅用于模拟器演练，不提供重签包。Windows 普通模式的折射使用安装器内置画面。

[Windows](https://github.com/tinelese/wivre/actions/runs/52655050987) · [Ubuntu](https://github.com/tinelese/wivre/actions/runs/52655086919) · [macOS 15](https://github.com/tinelese/wivre/actions/runs/52655045213) · [macOS 26](https://github.com/tinelese/wivre/actions/runs/52655057330) · [macOS 26 Intel](https://github.com/tinelese/wivre/actions/runs/52655092653) · [Android API 24](https://github.com/tinelese/wivre/actions/runs/52655081113) · [Android API 35](https://github.com/tinelese/wivre/actions/runs/52655069156) · [API 35 平板](https://github.com/tinelese/wivre/actions/runs/52655063243) · [字号与对比度](https://github.com/tinelese/wivre/actions/runs/52655074522) · [API 24 发行包升级](https://github.com/tinelese/wivre/actions/runs/52655104348) · [API 35 发行包升级](https://github.com/tinelese/wivre/actions/runs/52655098208) · [API 37.2 发行包升级](https://github.com/tinelese/wivre/actions/runs/52655111706) · [网关迁移与回退](https://github.com/tinelese/wivre/actions/runs/52655118090) · [串行对照](https://github.com/tinelese/wivre/actions/runs/52655125801)

## Beta22 候选版

[Beta22 候选包](https://github.com/tinelese/wivre/actions/runs/52614594217) · [Windows](https://github.com/tinelese/wivre/actions/runs/52614594217/artifacts/18185427958) · [Android ARM64](https://github.com/tinelese/wivre/actions/runs/52614594217/artifacts/18184672831) · [macOS](https://github.com/tinelese/wivre/actions/runs/52614594217/artifacts/18184458426) · [Linux](https://github.com/tinelese/wivre/actions/runs/52614594217/artifacts/18185427946) · [ARMv7](https://github.com/tinelese/wivre/actions/runs/52614594217/artifacts/18186230373) · [x86](https://github.com/tinelese/wivre/actions/runs/52614594217/artifacts/18186530331) · [x86_64](https://github.com/tinelese/wivre/actions/runs/52614594217/artifacts/18185737279) · [评审包](https://github.com/tinelese/wivre/actions/runs/52614594217/artifacts/18184044349)

候选源码 [d308fe438e](https://github.com/tinelese/wivre/tree/d308fe438e4eb81e4a4e1fe1dcdf209ab0ca9c8e)。下载后按各目录的 SHA256SUMS 或[仓库内 17 项清单](../beta22/SHA256SUMS)核对文件。GitHub 制品预计保留到 2027-01-28。查看[安装流程、快捷入口和设置目录](https://github.com/tinelese/wivre/blob/15c7b93900647d50f8a5329d90651ccd0747c765/WIVRE-DESIGN.md)。

- **快捷入口**　侧栏、顶部、手机底栏和全部功能按同一组权限逐项核对。手机底栏三个位置放满后仍可以直接选择其他功能。验证替换第二项、取消后焦点返回、重新打开、旧配置中超出三个入口和重置默认值。七档窗口宽度下检查顶部拖动范围，包括工具栏放不下已选项的情况。
- **安装器**　在 Windows 上使用实际候选包验证显示语言、系统消息字体、浏览、路径回填和取消卸载。工作区在距顶部 29 像素处拖动，实测窗口移动了 48 像素。另用[同版安装控件预览](https://github.com/tinelese/wivre/actions/runs/52613986794)验证中文、150% 系统字号、目录页回车与 Alt＋↑、取消、运行中提示、查看与收起日志和安装完成。关闭系统动画后，移动指针时龙标区域的采样点均保持不变。开启动画后，同一窗口内两次取样有 3,271 个点变化。中文控件预览没有安装内容。
- **前端**　[同一次候选构建](https://github.com/tinelese/wivre/actions/runs/52614594217)通过两套类型检查、635 项前端单测、188 项浏览器检查、62 个工作区视图和 45 项触控场景。自动化无障碍检查未报告违规。单独的字号测试在 102 个视图中检查原始和双倍根字号、1,178 个键盘焦点和 10,185 个文字对比度采样点，未发现页面横向溢出。
- **桌面**　五个环境均从 Beta21 更新到 Beta22 并完成重启与独立备份恢复，涵盖 Windows、Ubuntu、Apple 芯片的 macOS 15 和 macOS 26、Intel 的 macOS 26。用测试账户核对项目和备份，确认写入恢复副本不会更改原数据。
- **Android**　13 项单元测试。API 24 和 35 手机模拟器、API 35 平板模拟器使用候选调试包验证本机网关和拒绝未受信任的 HTTPS 证书。受信任测试服务单独使用 QA 包。调试包与 Beta21 包名不同，安装后不会自动接管旧数据。ARM64 调试包 57.87 MiB，未签名发行包 50.61 MiB。
- **验收边界**　Android 安装测试使用 x86 和 x86_64 模拟器，ARM64 包经过打包及文件校验。未执行生产迁移。OEM 真机功耗、系统后台策略、中文 Windows 实机、高对比度、读屏操作、正式签名及 macOS 公证仍待验证。

[Windows](https://github.com/tinelese/wivre/actions/runs/52617550492) · [Ubuntu](https://github.com/tinelese/wivre/actions/runs/52617590076) · [macOS 15](https://github.com/tinelese/wivre/actions/runs/52617543909) · [macOS 26](https://github.com/tinelese/wivre/actions/runs/52617556501) · [macOS 26 Intel](https://github.com/tinelese/wivre/actions/runs/52617596484) · [Android API 24](https://github.com/tinelese/wivre/actions/runs/52617583379) · [Android API 35](https://github.com/tinelese/wivre/actions/runs/52617570453) · [API 35 平板](https://github.com/tinelese/wivre/actions/runs/52617563608) · [字号与对比度](https://github.com/tinelese/wivre/actions/runs/52617576996)

## Beta21 候选版

[Beta21 候选包](https://github.com/tinelese/wivre/actions/runs/52599716339) · [Windows](https://github.com/tinelese/wivre/actions/runs/52599716339/artifacts/18179402439) · [Android ARM64](https://github.com/tinelese/wivre/actions/runs/52599716339/artifacts/18178918840) · [macOS](https://github.com/tinelese/wivre/actions/runs/52599716339/artifacts/18179446212) · [Linux](https://github.com/tinelese/wivre/actions/runs/52599716339/artifacts/18178772437) · [ARMv7](https://github.com/tinelese/wivre/actions/runs/52599716339/artifacts/18177609211) · [x86](https://github.com/tinelese/wivre/actions/runs/52599716339/artifacts/18178978584) · [x86_64](https://github.com/tinelese/wivre/actions/runs/52599716339/artifacts/18179915965) · [评审包](https://github.com/tinelese/wivre/actions/runs/52599716339/artifacts/18177684096)

候选源码 [db36daa4b7](https://github.com/tinelese/wivre/tree/db36daa4b7d26dfe1357bc8d55c219a0573a0ad0)。下载后按各目录的 SHA256SUMS 或[仓库中的 17 项清单](../beta21/SHA256SUMS)核对文件。GitHub Actions 制品预计保留到 2027-01-28。查看[安装过程、设置目录和模型界面](https://github.com/tinelese/wivre/blob/dcbafc38014f64d2505af5ee1ef3d69188ac36a2/WIVRE-DESIGN.md)。

- **设置和导航**　四组十五个目录入口。按角色过滤实际目的地，侧栏、顶栏和全部功能逐项核对。验证修改未保存时的离开提醒、存储清理预览与取消、侧栏项目名的位置和透明度，以及多入口顶栏在七档宽度下的拖动区域。
- **前端**　[前端单测与两套类型检查](https://github.com/tinelese/wivre/actions/runs/52599160152)通过，635 项单测无跳过。候选版重新通过两套类型检查和打包。188 项浏览器检查、59 个工作区视图、45 项触控场景、102 个原始和双倍根字号视图。最终候选的字号验收覆盖 1,178 个键盘焦点和 10,191 个文字对比度采样点，无页面水平溢出。自动化无障碍规则未报告违规，仍需读屏和实际操作评估。
- **桌面**　Windows、Ubuntu、macOS 15 和 macOS 26（Apple 芯片与 Intel）均完成从 Beta20 更新、重启和独立资料恢复。 Windows 使用分发的安装器验证系统语言、系统消息字体、选择目录与回填、工作区拖动和取消卸载。标题行距顶部 29 像素处的拖动测试实测移动 48 像素。另用[测试安装器](https://github.com/tinelese/wivre/actions/runs/52589763024)检查中文控件、目录取消、运行中提示、进度和完成页。
- **Android**　13 项单元测试。在 API 24、API 35 手机模拟器和 API 35 平板模拟器测试。候选版调试 APK 验证本地网关和拒绝未受信任的 HTTPS 证书，独立 QA 包验证受信任的测试服务。测试版使用独立包名，Beta20 数据保留在原应用。ARM64 调试包 57.88 MiB，未签名发行包 50.61 MiB。
- **边界**　未执行生产迁移。自动化使用隔离资料和测试上游。OEM 真机耗电、系统后台限制、Windows 中文系统实机与高对比度模式、正式签名和 macOS 公证仍未验证。调试版的安装测试使用模拟器架构，ARM64 包经过打包与文件检查。

[Windows](https://github.com/tinelese/wivre/actions/runs/52602568901) · [Ubuntu](https://github.com/tinelese/wivre/actions/runs/52602615761) · [macOS 15](https://github.com/tinelese/wivre/actions/runs/52602560879) · [macOS 26](https://github.com/tinelese/wivre/actions/runs/52602575952) · [macOS 26 Intel](https://github.com/tinelese/wivre/actions/runs/52602624530) · [Android API 24](https://github.com/tinelese/wivre/actions/runs/52602607645) · [Android API 35](https://github.com/tinelese/wivre/actions/runs/52602590687) · [API 35 平板](https://github.com/tinelese/wivre/actions/runs/52602583470) · [字号与对比度](https://github.com/tinelese/wivre/actions/runs/52602599689)

## Beta20 候选版

[Beta20 候选包](https://github.com/tinelese/wivre/actions/runs/52492925056) · [Windows](https://github.com/tinelese/wivre/actions/runs/52492925056/artifacts/18133018194) · [Android ARM64](https://github.com/tinelese/wivre/actions/runs/52492925056/artifacts/18133073097) · [macOS](https://github.com/tinelese/wivre/actions/runs/52492925056/artifacts/18133952066) · [Linux](https://github.com/tinelese/wivre/actions/runs/52492925056/artifacts/18134056787) · [ARMv7](https://github.com/tinelese/wivre/actions/runs/52492925056/artifacts/18132474321) · [x86](https://github.com/tinelese/wivre/actions/runs/52492925056/artifacts/18132988189) · [x86_64](https://github.com/tinelese/wivre/actions/runs/52492925056/artifacts/18133134192) · [评审包](https://github.com/tinelese/wivre/actions/runs/52492925056/artifacts/18132419435)

构建提交 [ae3e64acb5](https://github.com/tinelese/wivre/tree/ae3e64acb566b3def82df160417e724e008ab32d)。VPS 用于日常生产构建和回归。GitHub Actions 只在候选包需要验证时运行完整打包和平台验收。本次完整打包耗时 15 分 50 秒。安装包与评审包可按[本次 SHA-256 清单](../beta20/SHA256SUMS)独立核对。

- **桌面**　五个平台从 Beta19 完成更新、重启和隔离数据恢复。Windows 验证了实际安装包的自绘按钮、灰白分隔带检查，以及工作区顶部拖动。系统文件夹选择器沿用 Windows 原生样式。
- **前端**　VPS 的 633 项单测、类型检查、网关交互回归、45 项触控检查和 38 个字号视图通过。构建评审包有 188 项浏览器检查、53 个工作区视图和无障碍扫描。工作区的布局和选项见[实测操作指南](../design/WIVRE-DESIGN.md)。
- **Android**　API 24 和 35 模拟器检查本机网关和 HTTPS 连接。API 35 检查了系统桌面、240 dpi 平板横竖屏、草稿保留和中文大字号。ARM64 调试包为 59.89 MiB，未签名发行包为 52.41 MiB，其中 51.94 MiB 是压缩后的网关库。Beta20 调试包使用独立包名，安装不会迁移 Beta19 的应用数据。
- **已知显示问题**　API 35 模拟器在首次选模式及本机工作区竖屏出现局部遮挡。Beta20 的自动交互检查通过，但该视觉问题仍在处理。
- **验收范围**　托管和合成环境未覆盖各厂商真机后台策略、耗电、正式签名升级或付费上游。Android、Windows 和 macOS 面向正式发行的签名及公证按平台另行验证。

[Windows](https://github.com/tinelese/wivre/actions/runs/52495614539) · [Ubuntu](https://github.com/tinelese/wivre/actions/runs/52495635713) · [macOS 15](https://github.com/tinelese/wivre/actions/runs/52495643142) · [macOS 26](https://github.com/tinelese/wivre/actions/runs/52495650081) · [Intel macOS 26](https://github.com/tinelese/wivre/actions/runs/52495657070) · [Android API 24](https://github.com/tinelese/wivre/actions/runs/52495629051) · [Android API 35](https://github.com/tinelese/wivre/actions/runs/52495621559)

## Beta19 候选版

[Beta19 候选包](https://github.com/tinelese/wivre/actions/runs/52481747039) · [Windows](https://github.com/tinelese/wivre/actions/runs/52481747039/artifacts/18130010370) · [Android ARM64](https://github.com/tinelese/wivre/actions/runs/52481747039/artifacts/18128509260) · [macOS](https://github.com/tinelese/wivre/actions/runs/52481747039/artifacts/18130005819) · [Linux](https://github.com/tinelese/wivre/actions/runs/52481747039/artifacts/18130190112) · [ARMv7](https://github.com/tinelese/wivre/actions/runs/52481747039/artifacts/18129106933) · [x86](https://github.com/tinelese/wivre/actions/runs/52481747039/artifacts/18129536700) · [x86_64](https://github.com/tinelese/wivre/actions/runs/52481747039/artifacts/18128803488) · [评审包](https://github.com/tinelese/wivre/actions/runs/52481747039/artifacts/18129910972)

提交 `b85e313`。个人版默认 5 个快捷入口，团队版默认 6 个。设置独立固定，常用按访问次数生成。渠道编辑分为基础和高级，模型在同一列表完成批量选择和路由预览。详见[操作指南](../design/WIVRE-DESIGN.md)。

VPS 通过 633 项前端单测、类型检查、生产构建、浏览器登录和交互回归、45 项触控检查、38 个字号视图、桌面与移动网关测试。工作区记录了 53 个视图，其中 47 个执行了自动无障碍扫描。

[Windows](https://github.com/tinelese/wivre/actions/runs/52484907792) · [Ubuntu](https://github.com/tinelese/wivre/actions/runs/52484913747) · [macOS 15](https://github.com/tinelese/wivre/actions/runs/52484920034) · [macOS 26](https://github.com/tinelese/wivre/actions/runs/52484925958) · [Intel macOS 26](https://github.com/tinelese/wivre/actions/runs/52484932682) · [Android API 24](https://github.com/tinelese/wivre/actions/runs/52484945479) · [Android API 35](https://github.com/tinelese/wivre/actions/runs/52484939700)

桌面验收覆盖从 Beta18 更新、重启和隔离恢复。Windows 安装界面仍有原生白色按钮。Android 模拟器覆盖本机网关和 HTTPS 测试环境。API 35 还检查了系统启动器、平板旋转和中文双倍字号。ARM64 调试包 59.89 MiB，未签名发行包 52.41 MiB。调试包独立安装，无法覆盖 Beta18。尚未验证正式签名升级、厂商后台策略、真机耗电或付费上游。

## Beta16 候选版

[Beta16 候选包](https://github.com/tinelese/wivre/actions/runs/52435740009) · [Windows](https://github.com/tinelese/wivre/actions/runs/52435740009/artifacts/18108903339) · [Android ARM64](https://github.com/tinelese/wivre/actions/runs/52435740009/artifacts/18110505551) · [macOS](https://github.com/tinelese/wivre/actions/runs/52435740009/artifacts/18108698497) · [Linux](https://github.com/tinelese/wivre/actions/runs/52435740009/artifacts/18109911522) · [ARMv7](https://github.com/tinelese/wivre/actions/runs/52435740009/artifacts/18110505558) · [x86](https://github.com/tinelese/wivre/actions/runs/52435740009/artifacts/18108124710) · [x86_64](https://github.com/tinelese/wivre/actions/runs/52435740009/artifacts/18110350825) · [评审包](https://github.com/tinelese/wivre/actions/runs/52435740009/artifacts/18108094665)

提交 `3361e26`。VPS 已通过 633 项前端单测、类型检查、生产构建、交互回归、45 项触控和 38 个字号视图检查。53 个工作区视图中有 47 个执行自动无障碍扫描，未报告违规。

ARM64 构建通过 13 项 Android 单测。VPS 调试包 62,522,568 字节，未签名发行包 54,688,509 字节，其中网关库压缩后为 54,187,400 字节。试用选择 debug。调试包 `io.github.tinelese.wivre.debug.beta16` 使用独立数据目录，请保留旧版和备份。

### 候选包平台验收记录

[Windows](https://github.com/tinelese/wivre/actions/runs/52438639206) · [Ubuntu](https://github.com/tinelese/wivre/actions/runs/52438643730) · [macOS 15](https://github.com/tinelese/wivre/actions/runs/52438648139) · [macOS 26](https://github.com/tinelese/wivre/actions/runs/52438652943) · [Intel macOS 26](https://github.com/tinelese/wivre/actions/runs/52438656969) · [Android API 24](https://github.com/tinelese/wivre/actions/runs/52438661220) · [Android API 35](https://github.com/tinelese/wivre/actions/runs/52438665390)

模拟器不覆盖厂商后台策略、真实耗电或正式签名升级。后续提交不包含在本次下载中。

## Beta15 候选版

[Windows](https://github.com/tinelese/wivre/actions/runs/52332233612/artifacts/18067680579) · [Android ARM64](https://github.com/tinelese/wivre/actions/runs/52332233612/artifacts/18066363444) · [macOS](https://github.com/tinelese/wivre/actions/runs/52332233612/artifacts/18066478113) · [Linux](https://github.com/tinelese/wivre/actions/runs/52332233612/artifacts/18066014118) · [ARMv7](https://github.com/tinelese/wivre/actions/runs/52332233612/artifacts/18068060336) · [x86](https://github.com/tinelese/wivre/actions/runs/52332233612/artifacts/18067077080) · [x86_64](https://github.com/tinelese/wivre/actions/runs/52332233612/artifacts/18067171972) · [评审包](https://github.com/tinelese/wivre/actions/runs/52332233612/artifacts/18066841851)

提交 1f15cbf。VPS 已通过 633 项前端单测、类型检查、45 项触控检查、38 个原始与双倍字号视图、登录及浏览器流程。Android ARM64 本地构建通过 13 项单测，未签名发行包 54,670,189 字节。

## Beta13 预览版

[候选构建 52279006702](https://github.com/tinelese/wivre/actions/runs/52279006702) 使用 [a3fd96a366](https://github.com/tinelese/wivre/tree/a3fd96a366d7562bbd507c7da5089126afa06cd9)。请登录 GitHub 下载并核对包内 SHA256SUMS。Actions 制品有保留期限，请自行保留需要的安装包和校验清单。

| 平台 | 下载 |
| --- | --- |
| 桌面 | [Windows](https://github.com/tinelese/wivre/actions/runs/52279006702/artifacts/18045315555) · [macOS 通用版](https://github.com/tinelese/wivre/actions/runs/52279006702/artifacts/18042944248) · [Linux](https://github.com/tinelese/wivre/actions/runs/52279006702/artifacts/18044002322) |
| Android 手机及平板 | [arm64-v8a](https://github.com/tinelese/wivre/actions/runs/52279006702/artifacts/18042869351) · [armeabi-v7a](https://github.com/tinelese/wivre/actions/runs/52279006702/artifacts/18045035770) |
| Android x86 | [x86_64](https://github.com/tinelese/wivre/actions/runs/52279006702/artifacts/18044641884) · [x86](https://github.com/tinelese/wivre/actions/runs/52279006702/artifacts/18044306916) |
| 验收 | [评审包](https://github.com/tinelese/wivre/actions/runs/52279006702/artifacts/18044976330) · [检查结果和界面图册](https://github.com/tinelese/wivre/actions/runs/52279006702/artifacts/18044381815) |

### 首次使用

先选择本机或远程网关，再选个人版或团队版。个人版突出渠道、密钥和请求，团队版提供项目、成员、角色和成员用量入口。可随时切换，服务端仍按原有权限授权。新装跟随系统语言，已有语言偏好优先。桌面本机使用设备所有者身份，在浏览器访问时请从托盘获取一次性登录入口。远程网关使用账户或已配置的 OIDC。尚未内建独立的 Passkey 注册。

### 界面与兼容性

- [Windows 2025](https://github.com/tinelese/wivre/actions/runs/52281438743) 在英文系统空配置下打开双栏启动窗，进入工作区时顶部连续黑行数为 0。下图分别显示启动窗和首次模式选择。
- 在 [Ubuntu 24.04](https://github.com/tinelese/wivre/actions/runs/52281444093)、[macOS 15](https://github.com/tinelese/wivre/actions/runs/52281449108)、[macOS 26](https://github.com/tinelese/wivre/actions/runs/52281454408)、[macOS 26 Intel](https://github.com/tinelese/wivre/actions/runs/52281459509) 和上述 Windows 环境使用合成项目演练 Beta12 升级和备份恢复。
- 188 项浏览器检查没有错误。触控覆盖 15 种设备配置、320 至 1366 CSS 像素宽度、1.5 至 3 倍像素比。首页、渠道和请求共 45 个组合没有横向溢出。26 个视图未发现自动化无障碍违规，仍有颜色对比度等人工复核项。
- Android [API 24](https://github.com/tinelese/wivre/actions/runs/52281433285) 和 [API 35](https://github.com/tinelese/wivre/actions/runs/52286779746) 使用模拟器。试用请选择 debug APK。包名为 `io.github.tinelese.wivre.debug.beta13`，与 Beta12 并存，数据独立。发行 APK 未签名。以上测试不覆盖实体 iPad、各厂商手机桌面或生产数据库。

API 35 原始密度下切换平板时，默认模拟器渲染进程崩溃。改用软件渲染并关闭 Vulkan 后，同一候选 APK 通过了横竖屏、系统桌面图标、中文双倍字号和 HTTPS 检查。

**Beta 13 历史截图**

- [Windows 选择窗](../beta13/windows-launcher.png) · [首次选择](../beta13/windows-workspace.png) · [中文个人版](../beta13/workspace-personal-zh.png) · [团队版手机视图](../beta13/workspace-team-mobile.png)
- [Android 本机网关](../beta13/device-workspace.png) · [Android 平板竖屏](../beta13/tablet-workspace.png) · [Android 平板横屏](../beta13/tablet-workspace-wide.png) · [Android 桌面图标](../beta13/launcher-grid.png)

## Beta12 验收记录

- [Beta12](https://github.com/tinelese/wivre/actions/runs/52195725911) 提交 3f14e8eb，通过 182 项浏览器检查和五个桌面平台的隔离升级恢复演练。[Windows](https://github.com/tinelese/wivre/actions/runs/52200640485) 单独打开候选版首次选择窗，两侧操作可见，工具栏顶部连续纯黑行数为 0。
- Android [API 24](https://github.com/tinelese/wivre/actions/runs/52197731361) / [API 35](https://github.com/tinelese/wivre/actions/runs/52197735086) 完成 34 项调试包检查及 10 项独立 HTTPS 检查。API 35 在系统启动器中识别红龙图标并点击进入。调试包名为 `io.github.tinelese.wivre.debug.beta12`，可与 Beta11 并存。发行包未签名。
- 新装本机工作区跟随系统语言，已选偏好保留。模拟器验证中文系统与两倍字号。真机系统组合仍需核对。详见 [PREVIEW.md](PREVIEW.md)。

- 远程网页登录仍使用既有账户认证。桌面本地网关通过设备所有者身份自动登录。当前没有内建 WebAuthn/passkey。团队部署建议用 HTTPS OIDC 接入支持 passkey 的身份提供方，并保留可审计的恢复流程。完全无密码前须配置账户重置和设备撤销。

## Beta10 历史候选

- 当时的预览包为 1.0.0-beta10，源码提交 [5331574a02a0a05a194494be60b3431262e25278](https://github.com/tinelese/wivre/commit/5331574a02a0a05a194494be60b3431262e25278)，[GitHub Actions 构建成功](https://github.com/tinelese/wivre/actions/runs/52120070464)。已生成 Linux、Windows、macOS 通用版、Android 四种架构调试及未签名发行包和评审包。正式 Android 发行 APK 尚未签署。
- 这一轮旧 UI 的浏览器 182 项检查、TypeScript、插件工具、服务器、桌面构建、Windows/macOS 包结构、Linux 安装与隔离工作区检查均通过。语言与完整工作区能力说明见下方及 [PREVIEW.md](https://github.com/tinelese/wivre/blob/main/docs/releases/PREVIEW.md)。这些旧包不包含 Beta11 当前设计提交。
- 原生桌面系统语言优先于浏览器或设备语言，用户可另选并记住界面语言。该启动策略保留于 Beta11。
- Android Beta10 与 Beta11 的安装图标均使用红龙标，API 24 模拟器的 Beta11 图标信息页已核验。Beta12 沿用同一资源。
- Beta10 桌面第一次启动会自动使用设备本地所有者身份。远程网页登录有独立账户密码。当前推荐团队使用支持 passkey 的 HTTPS OIDC 身份提供方，并保留账户恢复流程。
- Beta10 验收时新 VPS 运行早期恢复候选 61f51b9994921d0fce5d947cdd2942fdaccc40e7，仅监听 127.0.0.1:18090。Beta11 与 Beta12 候选均未部署。数据库为空，没有创建所有者或导入旧资料。旧 VPS 文件和托管备份因服务商第 9 条不可访问。详见 RECOVERY.md。
- [10 GiB 合成存储续跑演练](https://github.com/tinelese/wivre/actions/runs/52118845287)的 7 项复制测试通过，41,728 条合成请求/用量记录经两次暂停后续跑并完成校验；源摘要不变、回复序列一致。此结果不代表 VPS 真实数据。

## Beta9 历史评审范围

以下是 beta9 的历史记录，不代表 beta10 验收。该独立快照源码基于 [原始代码快照](../../NOTICE)。原有版权和许可说明见 [NOTICE](https://github.com/tinelese/wivre/blob/main/NOTICE) 与 [修改清单](https://github.com/tinelese/wivre/blob/main/docs/legal/MODIFICATIONS.md)。产品源码和已签名的插件快照可从[公开主仓库](https://github.com/tinelese/wivre)取得，独立的目录维护仓库保留为私有。仅手动启动验证，换机及旧版迁移请参考[恢复说明](https://github.com/tinelese/wivre/blob/main/docs/operations/RECOVERY.md)。

## 可评审的内容

- 桌面启动器可在本机运行网关，或连接受信任的 HTTPS 管理地址。默认本机监听 `127.0.0.1:18090`。远程连接保留端口和部署子路径，展示网关身份，支持最近地址与忘记操作。桌面、浏览器和 Android 使用同一套管理页面。
- 桌面采用透明品牌标志、侧边导航和顶栏。手机提供底部导航与渠道、请求卡片，保留完整表格切换。支持深浅主题、减少动效、降低透明度和中英文。共享的基础控件覆盖保留的高级页面。部分复杂表格仍需要横向滚动。
- 项目密钥、模型、工作台、请求、逐次执行、统计、集成、账户、权限与系统设置沿用原有业务能力。接入页提供保留当前子路径的 Codex 和 Claude Code 配置预览和复制。没有修改宿主机上的客户端配置。
- 首页的今日、本周、上周和本月按网关时区统计全部请求。成功率只统计已完成与失败两种结果。取消、待处理和处理中计入请求量。无已结束结果时成功率显示为短横线。用量日志继续独立统计。旧接口 `requestStats` 保留原口径，新界面使用 `requestVolume`。
- [Android 客户端](https://github.com/tinelese/wivre/blob/main/android/README.md) 使用系统 WebView 管理已有网关。设备端保存地址和浏览配置，网关数据库仍保留在服务端。调试包有调试签名，发行包未签名。
- [插件 SDK](https://github.com/tinelese/wivre/blob/main/plugins/README.md) 包含独立签名目录、发布前本地打包验证、供应商预设、页面、入口和事件示例。随附四个插件共五个版本。内置签名快照的到期时间保存在 registry.json 的 expires 字段。到期前需要重新签发并更新快照。公开下载地址尚未启用。不要安装来源未经审查的代码插件。
- [存储](https://github.com/tinelese/wivre/blob/main/docs/operations/STORAGE.md) 将压缩档位和数据保留分开。旧 SQLite 库可只读清点，复制后分批优化、恢复进度、复核数据并生成独立文件。源库保持原状。完整迁移还需处理外部对象、证书、配置、插件和日志。

## Beta9 跨平台复测历史

本轮安装包对应 [源码 b89579796d](https://github.com/tinelese/wivre/tree/b89579796d14f20aef05293d768dcb338fe1d9be)。平台选择、SHA-256 清单与逐项证据见[预览包核验记录](https://github.com/tinelese/wivre/blob/main/docs/releases/PREVIEW.md)。

- [Linux 与管理界面](https://github.com/tinelese/wivre/actions/runs/52005553850)完成 182 次浏览器检查、51 个旧路由核对、供应商流式请求、插件升级与回退。20 个自动无障碍页面未报告违规。
- [Windows](https://github.com/tinelese/wivre/actions/runs/52007823198)、[Apple 芯片 Mac](https://github.com/tinelese/wivre/actions/runs/52007823173)及 [Intel Mac](https://github.com/tinelese/wivre/actions/runs/52007823286)验证同一 beta9 安装包。安装或移动应用后再次启动，实例标识保持一致。
- [换目录恢复](https://github.com/tinelese/wivre/blob/main/docs/releases/PREVIEW.md#用两次构建演练换机)使用两个提交的 beta9 构建，分别在 Windows、Linux 和两种 Mac 架构上核验。更新后从另一份用户目录打开数据库和所有者秘密的独立副本，确认本机 SQLite 与日志路径重建正确，项目可读写，源库和备份摘要未变。
- [Android 模拟器](https://github.com/tinelese/wivre/blob/main/android/README.md#本轮六个系统镜像)在 API 24、30、35、36、37.0 和 37.2 上完成 70 项原调试包检查和 34 项隔离 HTTPS 检查。API 35 和 36 另测中文、双倍字号和软键盘。
- [大字号、键盘和对比度](https://github.com/tinelese/wivre/actions/runs/52007829997)覆盖中英文 38 个视图、446 次可见焦点移动和 3,536 个背景采样位置。
- [Web 和构建工具](https://github.com/tinelese/wivre/actions/runs/52005952246)通过 634 个 Web 单测、类型检查、10 个存储用例和 1 个静态资源测试。[后端](https://github.com/tinelese/wivre/actions/runs/52005510307)记录 106 个 Go 包通过结果。[生成一致性](https://github.com/tinelese/wivre/actions/runs/52005510279)覆盖 Ent、GraphQL 和插件打包工具。
- [33,000 条完整网关数据迁移](https://github.com/tinelese/wivre/actions/runs/52007826397)和[五轮串行性能对照](https://github.com/tinelese/wivre/actions/runs/52007826479)使用合成内容和回环供应商。[容器](https://github.com/tinelese/wivre/actions/runs/52005952208)验证只读根目录与普通用户下重建后的实例身份。
- [生成变更清单](https://github.com/tinelese/wivre/actions/runs/52008702058)在固定的上游基线下复核新增的可再生成工具。此次安装包对应的旧构建来源另见[换目录演练记录](https://github.com/tinelese/wivre/blob/main/docs/releases/PREVIEW.md)。

## 统计口径


- 首页按网关时区计算当日和各周期的请求量。分析页显示筛选时区和每日统计时区。日期选择器以当前设备的本地时间取值，趋势图按网关日历日汇总。未指定日期范围时，概览和各维度统计全部匹配记录，趋势图默认显示最近 30 天。“首次使用至今”取可见请求和用量记录中更早的时间。
- 请求数涵盖所有状态。成功率为成功数除以成功和失败的合计。只有待处理、处理中或取消的记录时，成功率显示为横线。用量记录取自用量日志，筛选按各自表中的时间、项目、渠道、模型和密钥生效。用户筛选通过其密钥与显式密钥条件取交集。请求和用量的记账时间、路由后的模型或渠道可能不同。
- 已知费用只合计已记录金额。明确零价算已计价，空价格保留为缺价。部分计价时附小计标记和计价记录数。已知费用趋势在无价格时断开。用量和费用统计不能替代上游出账。
- 兼容字段 `analyticsOverview.totalRequests` 仍表示用量日志条数。页面另取 `requestVolume`。`pricedRecords` 表示已记录金额的用量行数。各维度按调用量排行的结果同时返回同一组的金额，避免跨排行匹配。会话和追踪沿用各自已完成请求的汇总范围。

## 复核方法与限制

按照 [构建说明](https://github.com/tinelese/wivre/blob/main/docs/development/BUILDING.md) 复测。评审压缩包的 `ACCEPTANCE.md` 和下载目录的 `SHA256SUMS` 记录对应二进制的测试结果和文件摘要。对照使用固定版本、合成 SQLite 数据和本地模拟供应商。浏览器测试会真实提交表单并完成请求。静态检查、自动化页面检查和虚拟显示器无法替代真实设备与实际使用者验收。

仍需使用目标 Android 设备确认不同系统材质、手势、软键盘、跨站登录、断线与恢复、升级和功耗。Windows 与 macOS 仍需在目标设备复核安装提示、升级流程和交互体验。真实供应商的推理、费用与额度需有可用的专用测试账户。现有 10 GB 数据库的空间收益、耗时、数据完整性及回切须在一致备份上验证。本版没有直接修改生产库、切换生产流量、签署发行 APK 或发布正式版本。

</details>
