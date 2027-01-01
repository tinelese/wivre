# Wivre workspace

[Current guide](docs/en/gateway.md) · [简体中文操作指南](docs/zh/gateway.md) · [Installation](docs/en/install.md)

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/showcase-en-overview-dark.png">
    <img src="docs/assets/showcase-en-overview-light.png" alt="Wivre workspace with today’s activity and recent requests" width="100%">
  </picture>
</p>

The [browser fixture](https://github.com/tinelese/wivre/actions/runs/53132494088) records three requests to a simulated provider for the overview and usage pages. The channel screenshots show the results of a single verification run across four tools. Use the overview to open failed requests or copy a client endpoint. Open **Gateway usage** to compare activity, token counts, performance and costs. A single date range applies to the summary, trends and rankings. The initial range is 30 days.

| Task | Where to begin |
|---|---|
| Set up or edit a provider | **Providers** keeps model selection in the same form. Advanced options hold routing, transport and retries. |
| Customize access | **All features** opens destinations. **Navigation & workspace** controls the sidebar and toolbar. |
| Inspect a provider balance | **Provider quotas** shows the account and endpoint for each [extension query](docs/en/quota.md). |
| Manage stored data | **Storage & cleanup** separates capture, retention and storage location. [Back up before removing data](docs/en/operations.md). |

## Channels

Start a channel in the [provider directory](docs/assets/zh-editor-directory-1320.png). On a [phone](docs/assets/zh-editor-directory-390.png), type a name or host to reduce the list. For New API and Sub2API, choose [Custom gateway](docs/assets/zh-editor-gateway.png) and enter the base URL and request format. Paste several model IDs with commas or line breaks. You can undo the last group.

When editing a channel, open the provider list at the top left. Esc closes the list and returns focus to the provider button. Check the destination before entering credentials. Switching to another address requires its own credentials.

[View the desktop dropdown](docs/assets/zh-editor-providers-1320.png) · [View the phone dropdown](docs/assets/zh-editor-providers-390.png) · [Keyboard and layout checks](https://github.com/tinelese/wivre/actions/runs/53133854464)

Edit a weight or remark with a double-click or the pencil button. Open **Columns** to show or move fields. **Endpoints** lists protocol formats. In **Tools**, select a model and click **Verify all**. Wivre makes up to four requests. Each may incur charges. The [compact results](docs/assets/channel-tool-observations.png) fit on a [320-pixel-wide phone](docs/assets/channel-tools-320.png). Open **Details** for timestamps and formats. Closing the panel or cancelling stops the remaining work. Results belong to the selected model and saved channel settings in this tab.

Open [System load balancing](docs/assets/channel-routing-1440.png) from **Channel tools** without leaving the list. Use **Bulk import** to [preview channels](docs/assets/channel-import.png) from a Wivre file or CSV. Check each address before adding credentials. Imported channels start disabled.

**Rate Limit** can [read a declared limit](docs/assets/probe-concurrency.png) or show how many requests overlapped successfully. **Model Price** can [fill missing prices](docs/assets/probe-prices.png) from a provider catalog. Review the drafts before saving. See the [walkthrough](docs/en/gateway.md) for units and exceptions.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/showcase-en-channels-dark.png">
    <img src="docs/assets/showcase-en-channels-light.png" alt="A channel with four verified tools and an editable remark" width="100%">
  </picture>
</p>

## Sharing the local API

In the local desktop or Android workspace, open **LAN access** on Home. The desktop tray also opens the sharing panel. The [setup guide](docs/en/install.md) covers project keys and private-network access. Remote workspaces and ordinary browser tabs have no device controls.

## Windows setup

Setup and removal follow the Windows display language for English, Simplified Chinese, Korean, Japanese, Spanish, Russian and French. Select **Browse** to open the system folder picker. It returns the selected path to the installer and appends a single Wivre folder when needed. The colored foreground and Windows Composition surface have separate clips. The installer never reads desktop pixels.

<p align="center">
  <img src="docs/assets/installer-browse.png" width="46%" alt="Windows system folder picker in an English Windows session">
  <img src="docs/assets/installer-progress.png" width="46%" alt="Chinese installer preview with the progress indicator and details button">
</p>

These [Windows Server previews](https://github.com/tinelese/wivre/actions/runs/53095421070) use the installation controls with a small test payload. The operating system supplies the folder picker language. The controlled progress and disk sizes are for the preview only.

<p align="center">
  <img src="docs/assets/installer-surface-SteelBlue.png" width="46%" alt="Installer surface against a steel-blue background">
  <img src="docs/assets/installer-surface-Goldenrod.png" width="46%" alt="The same surface against a golden background">
</p>

The backing color changes the tint while the four corners expose the background. This desktop showed transmission only. A [separate test](BUILDING.md) verifies blur on a known pattern. Live desktop blur still needs confirmation on Windows 11.

[Earlier Windows installer motion](docs/beta26/setup-flow.mp4) · [Previous custom folder chooser](docs/beta26/setup-browse.png) · [Tablet](docs/beta26/tablet-workspace-wide.png)

<details>
<summary>Screenshots and design history · 历史截图与设计评审</summary>

## Beta26 操作指南

[下载安装包](https://github.com/tinelese/wivre/actions/runs/52864680220) · [安装过程](docs/beta26/setup-flow.mp4) · [验证记录](WIVRE-STATUS.md) · [备份和回退](RECOVERY.md) · [性能和存储](STORAGE.md)

### 升级前先保留副本

退出网关和托盘，保存完整资料目录、原程序、外部文件、配置和密钥。用副本试运行，尤其注意从 Beta23 升级时的历史转换和首次索引更新。回退时用旧程序打开另一份升级前副本。Android 调试版按版本隔离，先在旧版通知里停用本机网关。

### Windows 上安装与选库

![Windows 安装窗口](docs/beta26/windows-setup.png)

安装器读取 Windows 显示语言、消息字体和文字缩放，提供中文与英文。窗口用连续圆角，路径控制区保留系统输入法和键盘操作。右上角可以最小化和关闭。进度跟随实际安装，流动纹理、高光和阴影独立变化。高对比度和减少动态效果各自生效。

点 **浏览** 后，可以从左侧直达桌面、下载、文档和磁盘，也可以粘贴地址。使用前进、后退和上一级浏览目录。选定一个文件夹或进入后使用当前目录，新建文件夹也在这里。核对下方的实际路径。选择父目录时会追加 `Wivre`，已有同名末级目录时不会再嵌套一层。主窗口仍可直接编辑最终路径。

![选择目录](docs/beta26/windows-browse.png)

在支持桌面 Acrylic 的本机系统上，安装器请求 Windows 合成毛玻璃。Windows Server 可透出背景，测量未观察到模糊。关闭透明效果、高对比度和节电模式下优先保证文字清晰。[中文演示](docs/beta26/setup-flow.mp4)使用同一套安装控件和受控进度，实际包的磁盘占用请看上方截图。

在[离线预览](docs/beta26/index.html#material)选择“打开本机对照底色”，把安装窗口放到蓝色和金色的交界处，保持安装窗口在前台。窗口下方空白处能透出两种底色，表示存在透景。中间的细条纹在窗口内变柔和，才说明有模糊。可用右上角关闭，无需继续安装。

托盘中切换数据库后先检查连接字符串。SQLite、MySQL 和 PostgreSQL 分别记住本次编辑。新选的引擎不再带入 SQLite 文件路径。连接测试只作用于当前引擎和当前地址。保存会重启本机网关，旧库保留。**切换数据库不会复制业务记录。**

### 添加、编辑和复制渠道

![编辑渠道](docs/beta26/zh-editor-connection.png)

三种操作共用一张表单。桌面左边检查连接和身份，右边维护模型。大批量修改模型可以预览和撤销。手机依次显示连接和模型，标题、关闭和保存留在可操作区域。点顶部的模型计数直接定位模型。只有调整路由、传输或重试时才打开底部的 **高级**。保存有误时展开相应区域，定位到第一个需要修改的字段。

选择 OpenAI、Claude、Gemini 或 Grok 后再选登录方式。Codex OAuth 和 Claude Code OAuth 与 API 格式分开。编辑密钥渠道时，空白表示沿用原凭据。查看旧密钥不会自动填入替换框。渠道价格优先采用明确配置，其次采用模型库和能唯一关联的参考价。未知型号或计费项缺失会保留未定价状态。

**多轮图片会话**　先确认上游支持 `previous_response_id`。原生渠道选择 **OpenAI (Responses WebSocket)** 和正确的 WebSocket 地址，打开 [复用已验证的图片历史](docs/beta26/zh-editor-history.png)。Codex 渠道可选优先 WebSocket。仅同一个连接、相同目标、已核对的完整前缀和已确认的上一轮输出可以复用。正文透传和不确定的历史保留原始发送方式。真实命中与费用请以供应商返回为准。

**供应商配额**　连接支持的账号后，在设置或顶部菜单查询。显示的余额来自供应商，查询失败与余额为零分别显示。新增提供商可参考[扩展开发指南](docs/zh/development/plugins.md#读取供应商配额)。

连续使用图片时，支持续传的客户端可以读取上一轮 `response.completed` 事件中的 `response.id`，把它填入下一次请求的 `previous_response_id`，只提交新增内容。单次请求原文及解压后都要在 64 MiB 内。保持原连接能继续对话，断线后还需要在恢复预算内。重连时若提示上下文不可用，先核对大小。超限时用较短的上下文新开会话。[大图与重连实测](STORAGE.md)

### 概览与网关用量

概览优先展示当日请求、成功率、失败数与最近活动。可从最近请求直接查看耗时、Token、缓存和状态。网关用量集中提供趋势、渠道、模型、API 密钥、系统用户与性能分析。可用时还会显示项目成员。当前项目的可见范围与网关汇总分开。

![网关用量](docs/beta26/zh-usage-1320.png)

点 **用量记录**、**总消耗 Token** 或 **已知费用** 的任意位置切换指标。键盘可用 Enter 或空格。常用日期直接选，其他范围进入更多日期。排行内可以下钻明细，返回后保留焦点。费用只包含可计价的部分，旁边显示覆盖条数。

### 设置和导航

记录、清理、位置与备份采用相同的页签。转发选项在对应行给出说明。客户端策略、高级选项和可订阅事件使用相同的展开方式。切换二级内容保持一级目录位置。侧栏和顶部工具栏可以分别从当前权限允许的功能中选择入口。

### 119 张画面

[交互式预览](docs/beta26/index.html)可在完整检出仓库后用浏览器打开。无需服务器即可查看各个平台的截图，逐轮比较传输、首字、完成和分配量。

[Windows 安装与桌面](#v26-setup) · [实际安装包的透景效果](#v26-material) · [安装器专项检查](#v26-fixture) · [概览](#v26-home) · [网关用量](#v26-analysis) · [添加、复制与编辑渠道](#v26-editor) · [在手机上编辑](#v26-phone-editor) · [接入账号](#v26-accounts) · [供应商配额与用量](#v26-limits) · [模型自动关联](#v26-auto) · [英文账号与配额](#v26-provider) · [英文定价菜单](#v26-price) · [设置与导航](#v26-settings) · [侧栏收放](#v26-side) · [Android](#v26-devices)


<a id="v26-setup"></a>

### Windows 安装与桌面

以下来自实际安装包。Windows Server 用透明合成显示背景。桌面 Acrylic 依赖本机系统支持，服务器截图无法验证模糊效果。

[安装位置](docs/beta26/windows-setup.png) · [选择目录](docs/beta26/windows-browse.png) · [确认所选目录](docs/beta26/windows-selected-browse.png) · [选择本地或远程网关](docs/beta26/windows-launcher.png)

[选择个人版和团队版](docs/beta26/windows-workspace.png) · [进入个人版后的工作区](docs/beta26/windows-personal.png) · [卸载与保留数据](docs/beta26/windows-uninstall.png) · [系统高对比度](docs/beta26/windows-contrast.png)

[高对比度下选择文件夹](docs/beta26/windows-contrast-browse.png) · [桌面原生控件 · 切到 MySQL 后不带入 SQLite 路径](docs/beta26/tray-mysql.png)

<a id="v26-material"></a>

### 实际安装包的透景效果

Windows Server 2025 上同一安装程序的实测。更换背后的窗口颜色，观察玻璃、路径框与按钮的透色。细条纹仍清晰，说明兼容模式下未测到背景模糊。本机 Windows 11 的 Acrylic 效果仍需单独确认。

[主窗口 · 蓝色背景](docs/beta26/windows-surface-SteelBlue.png) · [主窗口 · 金色背景](docs/beta26/windows-surface-Goldenrod.png) · [目录窗口 · 蓝色背景](docs/beta26/windows-picker-surface-SteelBlue.png) · [目录窗口 · 金色背景](docs/beta26/windows-picker-surface-Goldenrod.png)

[主窗口 · 条纹背景](docs/beta26/windows-surface-stripes.png) · [目录窗口 · 条纹背景](docs/beta26/windows-picker-surface-stripes.png)

<a id="v26-fixture"></a>

### 安装器专项检查

中英文、150% 字号、动画过程和高对比度使用同一组控件的预览程序。预览程序中的所需空间为占位值。

[简体中文](docs/beta26/setup-zh.png) · [中文目录选择窗口](docs/beta26/setup-browse.png) · [入场文字逐帧采样](docs/beta26/setup-entrance.png) · [中文进度界面](docs/beta26/setup-progress.png)

[进度条逐帧采样](docs/beta26/setup-progress-motion.png) · [放大字体](docs/beta26/setup-large.png) · [放大字体下选择文件夹](docs/beta26/setup-large-browse.png) · [高对比度](docs/beta26/setup-contrast.png)

[安装完成面板](docs/beta26/setup-finish.png) · [进度固定时的岩浆与周边反光](docs/beta26/setup-held.png) · [中文卸载窗口](docs/beta26/setup-uninstall.png) · [目标路径预览](docs/beta26/setup-preview-browse.png)

[选定目录](docs/beta26/setup-selected-browse.png) · [受控蓝色背景 · 主窗口](docs/beta26/setup-surface-SteelBlue.png) · [受控金色背景 · 主窗口](docs/beta26/setup-surface-Goldenrod.png) · [受控蓝色背景 · 目录窗口](docs/beta26/setup-picker-surface-SteelBlue.png)

[受控金色背景 · 目录窗口](docs/beta26/setup-picker-surface-Goldenrod.png)

<a id="v26-home"></a>

### 概览

首次接入后，概览优先显示请求状态。团队模式可以切换到项目与权限。

[个人网关](docs/beta26/zh-home-personal-1320.png) · [团队工作区](docs/beta26/zh-home-active-1320.png) · [个人版 · 手机](docs/beta26/zh-home-personal-390.png) · [团队版 · 手机](docs/beta26/zh-home-active-390.png)

[320 像素宽的首屏](docs/beta26/zh-home-active-320.png)

<a id="v26-analysis"></a>

### 网关用量

进入一个页面切换维度。常用日期直接选，完整日历放在更多日期。费用只汇总已计价部分。

[趋势图](docs/beta26/zh-plot-trend-1320.png) · [模型排行与明细](docs/beta26/zh-usage-model-1320.png) · [时段对比](docs/beta26/zh-plot-period-1320.png) · [性能](docs/beta26/zh-plot-performance-1320.png)

[手机 · 更多日期](docs/beta26/zh-usage-dates-390.png) · [手机 · 模型明细](docs/beta26/zh-usage-model-390.png) · [手机 · 性能图](docs/beta26/zh-plot-performance-390.png)

<a id="v26-editor"></a>

### 添加、复制与编辑渠道

桌面两列并排处理连接和模型。沿用已有密钥时，修改其他字段无需重新输入。路由、传输和重试收在同一个高级区，保存时自动定位出错字段。

[添加渠道](docs/beta26/zh-editor-create.png) · [复制渠道](docs/beta26/zh-editor-duplicate.png) · [编辑渠道](docs/beta26/zh-editor-connection.png) · [模型与测试](docs/beta26/zh-editor-models.png)

[WebSocket · 复用已验证的图片历史](docs/beta26/zh-editor-history.png) · [路由与配额策略](docs/beta26/zh-editor-routing.png) · [请求透传和超时](docs/beta26/zh-editor-runtime.png) · [重试与整理](docs/beta26/zh-editor-reliability.png)

[定位需补充的字段](docs/beta26/zh-editor-validation.png) · [管理已选模型](docs/beta26/zh-editor-model-list-1320.png)

<a id="v26-phone-editor"></a>

### 在手机上编辑

保存和取消位于底部。各页保留相同的任务顺序。

[连接](docs/beta26/zh-editor-connection-390.png) · [模型](docs/beta26/zh-editor-models-390.png) · [路由](docs/beta26/zh-editor-routing-390.png) · [传输](docs/beta26/zh-editor-runtime-390.png)

[重试](docs/beta26/zh-editor-reliability-390.png) · [窄屏连接](docs/beta26/zh-editor-connection-320.png) · [窄屏模型](docs/beta26/zh-editor-models-320.png) · [窄屏管理列表](docs/beta26/zh-editor-model-list-320.png)

<a id="v26-accounts"></a>

### 接入账号

选择服务商后，在“连接与身份”里选择登录方式。以下为手机宽度下的中文实测。

[OpenAI 的 API 格式](docs/beta26/zh-channel-formats.png) · [Codex OAuth](docs/beta26/zh-oauth-openai.png) · [Claude Code OAuth](docs/beta26/zh-oauth-anthropic.png) · [Gemini OAuth](docs/beta26/zh-oauth-gemini.png)

[Grok OAuth](docs/beta26/zh-oauth-xai.png)

<a id="v26-limits"></a>

### 供应商配额与用量

点击查询向测试供应商发起 HTTPS 请求。账户剩余积分、已用和重置时间来自接口。用量记录、总消耗 Token、已知费用三块均可整块点击。图中的 60 Token 和费用取自同一次模拟调用。

[尚未连接可查询账号时](docs/beta26/zh-quota.png) · [供应商余额与账号](docs/beta26/zh-provider-reading.png) · [从顶部工具栏查询](docs/beta26/zh-provider-toolbar.png) · [手机查看余额](docs/beta26/zh-provider-reading-390.png)

[供应商确实返回零余额](docs/beta26/zh-provider-zero-320.png) · [直接点指标切换趋势](docs/beta26/zh-usage-1320.png) · [手机用量与估算费用](docs/beta26/zh-usage-390.png)

<a id="v26-auto"></a>

### 模型自动关联

渠道菜单中的“模型价格”会列出来源。下拉框分别在桌面、平板和窄屏上实测。

[模型价格来源和缺失项](docs/beta26/zh-pricing.png) · [桌面服务商菜单](docs/beta26/zh-price-provider-1320.png) · [桌面模型菜单](docs/beta26/zh-price-model-1320.png) · [平板服务商菜单](docs/beta26/zh-price-provider-820.png)

[平板模型菜单](docs/beta26/zh-price-model-820.png) · [手机服务商菜单](docs/beta26/zh-price-provider-390.png) · [手机模型菜单](docs/beta26/zh-price-model-390.png) · [窄屏服务商菜单](docs/beta26/zh-price-provider-320.png)

[窄屏模型菜单](docs/beta26/zh-price-model-320.png)

<a id="v26-provider"></a>

### 英文账号与配额

账号授权检查只生成授权地址。已接入的供应商支持查询时，设置页显示该账号及读取入口。

[查看可查询的供应商](docs/beta26/channel-quota.png) · [Codex OAuth](docs/beta26/channel-oauth-openai.png) · [Claude Code OAuth](docs/beta26/channel-oauth-anthropic.png) · [Gemini OAuth](docs/beta26/channel-oauth-gemini.png)

[Grok OAuth](docs/beta26/channel-oauth-xai.png)

<a id="v26-price"></a>

### 英文定价菜单

支持的模型先匹配已有渠道定价，再查模型库和内置参考。未知、歧义或缺少必要单价的记录保留为未定价。

[参考价、时段与缓存单价](docs/beta26/price-automatic.png) · [桌面服务商列表](docs/beta26/price-picker-1320.png) · [平板选择服务商](docs/beta26/price-picker-820.png) · [手机价格菜单](docs/beta26/price-picker-390.png)

<a id="v26-settings"></a>

### 设置与导航

一级目录和内容区分别滚动。进入记录、清理、位置时保留目录位置。侧栏和工具栏分别固定常用功能。

[记录与存储策略](docs/beta26/zh-settings-storage.png) · [备份与恢复](docs/beta26/zh-settings-backup.png) · [请求转发](docs/beta26/zh-settings-forwarding.png) · [客户端兼容](docs/beta26/zh-settings-clients.png)

[事件通知](docs/beta26/zh-settings-events.png) · [存储与清理](docs/beta26/workspace-settings-storage-desktop.png) · [手机清理菜单](docs/beta26/workspace-storage-cleanup-phone.png) · [手机记录偏好](docs/beta26/workspace-settings-storage-phone.png)

[手机设置目录](docs/beta26/workspace-settings-hub-mobile.png) · [独立固定侧栏与工具栏](docs/beta26/workspace-preferences-display.png) · [全部功能](docs/beta26/workspace-tools-personal-zh.png) · [模型完整详情](docs/beta26/zh-1440-model-details.png)

[手机完整详情](docs/beta26/zh-390-model-details.png)

<a id="v26-side"></a>

### 侧栏收放

以 Wivre Desktop 为项目名称。验证每次展开和收起过程中的标题位置及透明度变化，保留收放两端的截图。

[976 像素，展开](docs/beta26/sidebar-976-expanded.png) · [976 像素，收起](docs/beta26/sidebar-976-collapsed.png) · [1024 像素，展开](docs/beta26/sidebar-1024-expanded.png) · [1024 像素，收起](docs/beta26/sidebar-1024-collapsed.png)

[1440 像素，展开](docs/beta26/sidebar-1440-expanded.png) · [1440 像素，收起](docs/beta26/sidebar-1440-collapsed.png)

<a id="v26-devices"></a>

### Android

图片来自隔离模拟器。不同版本的调试包可以并存，发行包原地升级演练使用一次性签名。

[Android 首次启动](docs/beta26/device-welcome.png) · [手机工作区](docs/beta26/device-workspace.png) · [平板旋转后保留未提交的名称](docs/beta26/tablet-editor-wide.png) · [平板竖屏](docs/beta26/tablet-workspace.png)

[平板横屏](docs/beta26/tablet-workspace-wide.png) · [发行包升级后保留网关地址](docs/beta26/upgrade-updated.png) · [升级后恢复工作区](docs/beta26/upgrade-workspace.png)

---

## Beta25 操作指南

[候选包](https://github.com/tinelese/wivre/actions/runs/52728060357) · [平台验证](WIVRE-STATUS.md) · [升级前备份](RECOVERY.md) · [存储和速度](STORAGE.md) · [SHA-256](docs/beta25/SHA256SUMS)

从 Beta23 或 Beta24 升级前先退出网关和托盘，另存整个资料目录、程序、配置和外部文件。首次打开 Beta23 的副本时会转换历史记录。旧版本回退要使用升级前的独立副本。Android 调试版有单独的资料目录。

### 安装和桌面

- **安装目录**　安装器读取 Windows 界面语言与系统消息字体。安装、卸载与目录选择支持简体中文、英文、韩语、日语、西班牙语、俄语和法语。点“浏览”可选择父目录，返回后确认实际安装路径。目录选择、确认和卸载延续同一套布局。安装到当前用户。
- **材质与动效**　在支持的本机 Windows 11 桌面上使用系统 Acrylic 毛玻璃和外窗圆角。外窗、输入路径与操作按钮共用暗红色玻璃。顶缘的红色细流与进度条保持运动，玻璃边缘的反光和下方暗影跟随亮部移动。进度长度取自实际安装器。打开目录选择时暂停底层动画。系统关闭动画后保留静态进度和文字。可查看[安装器动效录像](docs/beta25/setup-flow.mp4)。远程会话、Server、关闭透明效果或系统不支持时使用实色背景，高对比度模式跟随系统配色。
- **窗口与语言**　拖动顶部中间的空白即可移动窗口。宽度不足时，最右侧的常用工具收进“更多”。在本机网关的“设置 → 显示与提示”选择中文、English 或跟随系统，托盘菜单同步变化。托盘更改也会传回本机工作区。远程网页无权改写本机语言。
- **固定入口**　在“设置 → 导航与工作区”选择侧栏或顶部，从有权访问的全部功能逐项固定。例如可以分别固定请求、追踪、线程和存储与清理。桌面用 Ctrl+K 搜索。手机底栏最多固定三项，另保留“更多”。切换个人版和团队版会分开记住顺序。
- **设置与模型**　一级菜单和内容分别滚动。存储页直接显示占用，记录、清理、位置为同级小菜单。切换它们保留左侧位置。模型列表保留完整详情，桌面和手机按可用宽度排版。

### 接入渠道

进入“上游渠道 → 添加渠道”，先选择服务商，再到“连接”选择凭据。使用 API 密钥时选择实际协议。使用账号时点相应的 OAuth 按钮，进入授权界面。Codex 和 Claude Code 的旧“兼容”选项表示第三方 API 密钥接口，容易和账号授权混淆。已有的第三方配置仍可编辑。

|服务商|账号入口|说明|
|---|---|---|
|OpenAI|Codex OAuth|保留已有 auth.json 导入入口|
|Anthropic|Claude Code OAuth|独立于 API 密钥模式|
|Google|Gemini OAuth|沿用 Gemini 的 Antigravity 授权流程|
|xAI|Grok OAuth|沿用 xAI 的订阅账号流程|

自动测试检查了四个入口和授权起始地址，未提交真实账号或调用付费服务。

### 编辑已有渠道

进入“上游渠道”，点渠道行上的编辑按钮。切换任务会保留草稿。统一用底部的“保存更改”提交，出错时会转到对应分区并定位字段。

|任务|可改内容|
|---|---|
|连接|名称、服务商、API 格式、地址、凭据、标签和备注。保留已有密钥或 OAuth 账号时无需再次填写。更换账号时再授权。|
|模型|获取、搜索、添加或移除模型，配置测试与同步。|
|路由|设置路由层级、流式策略与供应商配额策略。多密钥渠道还可选择密钥使用方式。|
|传输|设置透传方式、代理与超时。|
|重试|查看重试条件和请求整理规则。|

### 自动定价

模型价格中，渠道定价优先，其次是模型库和内置参考价。选择已有明确价格的模型即可自动计算后续记录，无需为每个渠道逐项保存。修改渠道定价不会回写历史。订阅兑换、折扣和第三方转售价格可能不同。仅有美元参考价而网关使用其他币种时，请在渠道定价中确认换算。自动估算缺少必需的缓存费率时不记为免费。

DeepSeek Flash 和 V4 Pro 支持[人民币时段价](https://api-docs.deepseek.com/zh-cn/quick_start/pricing/)及[美元时段价](https://api-docs.deepseek.com/quick_start/pricing/)。快照取自 2026 年 12 月 30 日，节假日采用[2026 年](https://www.beijing.gov.cn/cs/gncs/zcwj/202603/t20260327_4568275.html)和[2027 年](https://www.forestry.gov.cn/lyj/1/szxx/20261105/695102.html)公布的假期安排。后续年份如无法判定高峰时段，保留为未定价。既有模型 ID 和用户设置保持原样。

在“上游渠道 → 渠道行菜单 → 模型价格”查看自动关联结果。只想更改单个渠道的价格时，切换到“渠道定价”。

### 查询供应商配额

- 在“设置 → 供应商配额”查看已连接且能查询的渠道。已有内置采集器沿用自己的采集设置。顶部配额入口按需开启。
- 供应商提供余额接口时，可用[扩展清单](plugins/examples/quota-preset/manifest.json)声明路径和字段。打开页面只列出扩展来源。点击“查询配额”后网关才向显示的地址发出一次请求。真实零余额显示为零，接口异常会明确提示。扩展查询结果只用于展示。
- 没有对应接口时，无法推算真实余额。渠道路由策略决定内置采集器判定配额耗尽后如何处理。阅读[接入示例和支持范围](docs/zh/development/plugins.md#读取供应商配额)。

### 继续中断的请求

如果 Responses 的上游在输出前拒绝完整历史，返回特定的无参数 `30000` 错误，Wivre 在符合条件且还有重试次数时尝试一次同渠道恢复。它保留消息、代理交付内容、调用与工具结果，清除旧轮次的可选传输信息。只带未解析历史引用、请求已取消或已向客户端输出内容时，不启动这项恢复。连续拒绝会保留错误和追踪编号。该机制不会猜测上游未指出的参数。

### 网关用量

在“网关用量”点击“用量记录”“总消耗 Token”或“已知费用”会切换到对应趋势。标题、数字、说明与四角都能点击。键盘用户可用 Tab 聚焦后按空格键或 Enter。费用下的覆盖数用于判断还有多少条记录缺少定价。

### 界面实测

[Windows 安装与桌面](#setup) · [安装器专项检查](#fixture) · [编辑渠道](#editor) · [在手机上编辑](#phone-editor) · [接入账号](#accounts) · [供应商配额与用量](#limits) · [模型自动关联](#auto) · [英文账号与配额](#provider) · [英文定价菜单](#price) · [设置与导航](#settings) · [侧栏收放](#side) · [Android](#devices)

以下共 86 张原始图。桌面、网页和 Android 来自[同一次打包](https://github.com/tinelese/wivre/actions/runs/52728060357)，Windows 中文、放大字体及动画样本另用[控件预览程序](https://github.com/tinelese/wivre/actions/runs/52727422248)采集。Windows Server 的截图只能说明实色回退效果。[查看进度条与光影录像](docs/beta25/setup-flow.mp4)。

<a id="setup"></a>

### Windows 安装与桌面

在安装包内直接选择目录。支持系统消息字体、高对比度和减少动画。以下安装窗口来自 Windows Server，使用纯色回退。

[安装位置](docs/beta25/windows-setup.png) · [选择目录](docs/beta25/windows-browse.png) · [确认所选目录](docs/beta25/windows-selected-browse.png) · [选择本地或远程网关](docs/beta25/windows-launcher.png)

[选择个人版和团队版](docs/beta25/windows-workspace.png) · [进入个人版后的工作区](docs/beta25/windows-personal.png) · [卸载与保留数据](docs/beta25/windows-uninstall.png) · [系统高对比度](docs/beta25/windows-contrast.png)

[高对比度下选择文件夹](docs/beta25/windows-contrast-browse.png)

<a id="fixture"></a>

### 安装器专项检查

中英文、150% 字号、动画过程和高对比度使用同一组控件的预览程序。预览程序中的所需空间为占位值。

[简体中文](docs/beta25/setup-zh.png) · [中文目录选择窗口](docs/beta25/setup-browse.png) · [入场文字逐帧采样](docs/beta25/setup-entrance.png) · [中文进度界面](docs/beta25/setup-progress.png)

[进度条逐帧采样](docs/beta25/setup-progress-motion.png) · [放大字体](docs/beta25/setup-large.png) · [放大字体下选择文件夹](docs/beta25/setup-large-browse.png) · [高对比度](docs/beta25/setup-contrast.png)

[安装完成面板](docs/beta25/setup-finish.png) · [进度固定时的岩浆与周边反光](docs/beta25/setup-held.png) · [中文卸载窗口](docs/beta25/setup-uninstall.png)

<a id="editor"></a>

### 编辑渠道

在已有渠道里按任务切换。切换时保留未保存的内容。默认隐藏凭据，改名或修改模型后无需重新输入。保存时会定位到需要补全的字段。

[连接与身份](docs/beta25/zh-editor-connection.png) · [模型与测试](docs/beta25/zh-editor-models.png) · [路由与配额策略](docs/beta25/zh-editor-routing.png) · [请求透传和超时](docs/beta25/zh-editor-runtime.png)

[重试与整理](docs/beta25/zh-editor-reliability.png) · [定位需补充的字段](docs/beta25/zh-editor-validation.png) · [管理已选模型](docs/beta25/zh-editor-model-list-1320.png)

<a id="phone-editor"></a>

### 在手机上编辑

保存和取消位于底部。各页保留相同的任务顺序。

[连接](docs/beta25/zh-editor-connection-390.png) · [模型](docs/beta25/zh-editor-models-390.png) · [路由](docs/beta25/zh-editor-routing-390.png) · [传输](docs/beta25/zh-editor-runtime-390.png)

[重试](docs/beta25/zh-editor-reliability-390.png) · [窄屏连接](docs/beta25/zh-editor-connection-320.png) · [窄屏模型](docs/beta25/zh-editor-models-320.png) · [窄屏管理列表](docs/beta25/zh-editor-model-list-320.png)

<a id="accounts"></a>

### 接入账号

选择服务商后，在“连接与身份”里选择登录方式。以下为手机宽度下的中文实测。

[OpenAI 的 API 格式](docs/beta25/zh-channel-formats.png) · [Codex OAuth](docs/beta25/zh-oauth-openai.png) · [Claude Code OAuth](docs/beta25/zh-oauth-anthropic.png) · [Gemini OAuth](docs/beta25/zh-oauth-gemini.png)

[Grok OAuth](docs/beta25/zh-oauth-xai.png)

<a id="limits"></a>

### 供应商配额与用量

点击查询向测试供应商发起 HTTPS 请求。账户剩余积分、已用和重置时间来自接口。用量记录、总消耗 Token、已知费用三块均可整块点击。图中的 60 Token 和费用取自同一次模拟调用。

[尚未连接可查询账号时](docs/beta25/zh-quota.png) · [供应商余额与账号](docs/beta25/zh-provider-reading.png) · [从顶部工具栏查询](docs/beta25/zh-provider-toolbar.png) · [手机查看余额](docs/beta25/zh-provider-reading-390.png)

[供应商确实返回零余额](docs/beta25/zh-provider-zero-320.png) · [直接点指标切换趋势](docs/beta25/zh-usage-1320.png) · [手机用量与估算费用](docs/beta25/zh-usage-390.png)

<a id="auto"></a>

### 模型自动关联

渠道菜单中的“模型价格”会列出来源。下拉框分别在桌面、平板和窄屏上实测。

[模型价格来源和缺失项](docs/beta25/zh-pricing.png) · [桌面服务商菜单](docs/beta25/zh-price-provider-1320.png) · [桌面模型菜单](docs/beta25/zh-price-model-1320.png) · [平板服务商菜单](docs/beta25/zh-price-provider-820.png)

[平板模型菜单](docs/beta25/zh-price-model-820.png) · [手机服务商菜单](docs/beta25/zh-price-provider-390.png) · [手机模型菜单](docs/beta25/zh-price-model-390.png) · [窄屏服务商菜单](docs/beta25/zh-price-provider-320.png)

[窄屏模型菜单](docs/beta25/zh-price-model-320.png)

<a id="provider"></a>

### 英文账号与配额

账号授权检查只生成授权地址。已接入的供应商支持查询时，设置页显示该账号及读取入口。

[查看可查询的供应商](docs/beta25/channel-quota.png) · [Codex OAuth](docs/beta25/channel-oauth-openai.png) · [Claude Code OAuth](docs/beta25/channel-oauth-anthropic.png) · [Gemini OAuth](docs/beta25/channel-oauth-gemini.png)

[Grok OAuth](docs/beta25/channel-oauth-xai.png)

<a id="price"></a>

### 英文定价菜单

支持的模型先匹配已有渠道定价，再查模型库和内置参考。未知、歧义或缺少必要单价的记录保留为未定价。

[参考价、时段与缓存单价](docs/beta25/price-automatic.png) · [桌面服务商列表](docs/beta25/price-picker-1320.png) · [平板选择服务商](docs/beta25/price-picker-820.png) · [手机价格菜单](docs/beta25/price-picker-390.png)

<a id="settings"></a>

### 设置与导航

一级目录和内容区分别滚动。进入记录、清理、位置时保留目录位置。侧栏和工具栏分别固定常用功能。

[存储与清理](docs/beta25/workspace-settings-storage-desktop.png) · [手机清理菜单](docs/beta25/workspace-storage-cleanup-phone.png) · [手机记录偏好](docs/beta25/workspace-settings-storage-phone.png) · [手机设置目录](docs/beta25/workspace-settings-hub-mobile.png)

[独立固定侧栏与工具栏](docs/beta25/workspace-preferences-display.png) · [全部功能](docs/beta25/workspace-tools-personal-zh.png) · [模型完整详情](docs/beta25/zh-1440-model-details.png) · [手机完整详情](docs/beta25/zh-390-model-details.png)

<a id="side"></a>

### 侧栏收放

以 Wivre Desktop 为项目名称。验证每次展开和收起过程中的标题位置及透明度变化，保留收放两端的截图。

[976 像素，展开](docs/beta25/sidebar-976-expanded.png) · [976 像素，收起](docs/beta25/sidebar-976-collapsed.png) · [1024 像素，展开](docs/beta25/sidebar-1024-expanded.png) · [1024 像素，收起](docs/beta25/sidebar-1024-collapsed.png)

[1440 像素，展开](docs/beta25/sidebar-1440-expanded.png) · [1440 像素，收起](docs/beta25/sidebar-1440-collapsed.png)

<a id="devices"></a>

### Android

图片来自隔离模拟器。不同版本的调试包可以并存，发行包原地升级演练使用一次性签名。

[Android 首次启动](docs/beta25/device-welcome.png) · [手机工作区](docs/beta25/device-workspace.png) · [平板旋转后保留未提交的名称](docs/beta25/tablet-editor-wide.png) · [平板竖屏](docs/beta25/tablet-workspace.png)

[平板横屏](docs/beta25/tablet-workspace-wide.png) · [发行包升级后保留网关地址](docs/beta25/upgrade-updated.png) · [升级后恢复工作区](docs/beta25/upgrade-workspace.png)

## Beta23 操作指南

[候选构建](https://github.com/tinelese/wivre/actions/runs/52652277371) · [各平台验收和下载](WIVRE-STATUS.md) · [文件校验](docs/beta23/SHA256SUMS)

[安装器和目录选择](#windows-安装流程) · [设置目录](#一个设置目录) · [模型列表与详情](#模型接入) · [Android 试用和升级](#android)

### 先选目的地，再选固定位置

在 **设置 → 导航与工作区** 选择侧栏、顶部或手机底栏。搜索某一项，勾选即可固定。已选列表可以调整顺序或移除入口。修改立即生效，恢复默认只重置当前位置。个人版和团队版分别保存。

例如可以把“上游渠道”和“模型路由”同时放在侧栏，把“存储与清理”放在顶栏。点“存储与清理”直接看到数据库占用。桌面可以用 Ctrl+K 打开全部功能。手机用底部的“更多”打开同一份目录。

![独立选择侧栏与顶部](docs/beta23/workspace-preferences-display.png)

[全部功能](docs/beta23/workspace-tools-personal-zh.png) · [桌面个人版](docs/beta23/workspace-personal-zh.png) · [桌面团队版](docs/beta23/workspace-team-zh.png) · [手机个人版](docs/beta23/workspace-personal-mobile.png)

- 侧栏和顶栏使用同一份有权访问的页面清单，支持逐项固定。侧栏可滚动，顶栏按可用宽度保留拖动区域，超出的项目在“更多”中。已选项目不会因窗口变窄而丢失。
- 完整权限测试账户的个人版有 34 个候选项，团队版有 39 个。权限、项目和安装的插件会影响可选项。两种模式默认都固定六个侧栏入口。
- 手机底栏最多固定三个入口，保留“更多”。默认显示概览、上游渠道和请求，团队版用项目替换上游渠道。常用按使用记录生成，可以移除。
- “全部功能”中的快捷入口能直接打开地区、品牌、Claude Code 和 Codex 的对应页面。地区和品牌在目录中共用一个标题，Claude Code 和 Codex 共用另一个标题。四个编辑页均可单独固定。

<details>
<summary>从 Beta20 迁移旧侧栏</summary>

Beta20 个人版列出四个日常入口和三个资源入口，最多固定六项。每个分组只保留一个快捷入口。例如“请求排查”同时包含请求、追踪和线程，用户无法把追踪单独固定。这会让查一次调用链的用户每次多走一步。

在原来保存了侧栏偏好的浏览器中，新版按原顺序为每组保留一个有权访问的页面。需要同时使用的页面可以逐项加回，位置和顺序分别保存。没有旧偏好时使用新版默认值。Android 各测试版使用独立应用数据。

| 旧分组 | 可分别固定的页面 | 适合单独固定的情况 |
| --- | --- | --- |
| 工作台 | 工作台、提示词 | 整理模板时直接进入提示词 |
| 请求排查 | 请求、追踪、线程 | 查一次请求的执行过程时直接进入追踪 |
| 用量与成本 | 网关用量、项目用量 | 看某个项目的消耗时直接进入项目用量 |
| 模型接入 | 上游渠道、模型路由 | 调整关联和规则时直接进入模型路由 |
| 项目与成员 | 项目、项目成员、项目角色 | 维护一个项目的授权时进入项目角色 |
| 全局账号 | 用户、角色 | 调整网关级权限时进入角色 |
| 插件 | 插件管理、插件市场、插件提供的页面 | 找新插件时直接进入市场 |

</details>

<details>
<summary>逐项核对 34 个个人版入口和 5 个团队版新增入口</summary>

| 分组 | 数量 | 可分别固定的页面 |
| --- | --- | --- |
| 工作区 | 8 | 概览、工作台、提示词、请求、追踪、线程、网关用量、项目用量 |
| 网关 | 8 | 上游渠道、模型路由、API 密钥、插件管理、插件市场、提示保护、数据存储、渠道成功率 |
| 项目与权限（团队版） | 5 | 项目、项目成员、项目角色、用户、角色 |
| 设置与帮助 | 18 | 账户与登录、显示与提示、导航与工作区、地区、品牌、访问限制、版本与更新、重试与路由、请求转发、代理预设、供应商配额、事件通知、Claude Code、Codex、存储与清理、备份与恢复、缓存诊断、帮助中心 |

查一条失败请求时，可以只固定“请求”和“追踪”。维护模型时，可以同时固定“上游渠道”和“模型路由”。页面上的相关标签仍然可以互相切换。

“数据存储”管理存储服务。“存储与清理”查看本机占用、设置记录和清理历史。两者可以分别固定。

</details>

对照团队版的[桌面搜索](docs/beta23/workspace-tools-team-1440.png)和[手机更多](docs/beta23/workspace-tools-team-390.png)。两种尺寸共用同一份可用功能列表。

### 侧栏收放时的文字

[Beta23 的逐帧检查](https://github.com/tinelese/wivre/actions/runs/52659924533)把临时项目命名为 Wivre Desktop。三档窗口各收起、展开一次，共 186 个浏览器采样点。项目名的左边缘固定在 54 CSS 像素，文字内容和尺寸保持稳定。收起时透明度只减不增，展开时只增不减。976 像素宽时，顶栏只显示龙标。1024 和 1440 像素宽时，顶栏品牌文字保持可见。

以下是同一窗口左上角的局部截图。完整的[透明度与时间记录](docs/beta23/verification.json)保存在 sidebar 字段中。这组数据来自 Chromium 的页面布局和渲染帧，无法反映每台设备的显卡合成情况。

| 宽度 | 展开 | 收起 |
| --- | --- | --- |
| 976 px | ![976 展开](docs/beta23/sidebar-976-expanded.png) | ![976 收起](docs/beta23/sidebar-976-collapsed.png) |
| 1024 px | ![1024 展开](docs/beta23/sidebar-1024-expanded.png) | ![1024 收起](docs/beta23/sidebar-1024-collapsed.png) |
| 1440 px | ![1440 展开](docs/beta23/sidebar-1440-expanded.png) | ![1440 收起](docs/beta23/sidebar-1440-collapsed.png) |

### 换一个手机底栏入口

底栏放满时，点选想加入的功能，然后选要换下的入口。新入口会放到原来的位置。弹窗取消后，搜索词和顺序都会保留。被换下的页面仍可从“更多”打开。

| 当前底栏 | 在第二位替换项目 | 重开后的底栏 |
| --- | --- | --- |
| ![原来的入口](docs/beta23/workspace-dock-mobile.png) | ![选择换下项目](docs/beta23/workspace-dock-replace.png) | ![已固定模型路由](docs/beta23/workspace-dock-replaced.png) |

### 一个设置目录

“显示与提示”保留语言、浅色、深色、跟随系统、透明度、动态效果和提示时长。旧的配色和字体偏好不会改写 Wivre 的界面。插件仍可获取 Wivre 的明暗模式。

手机从“更多 → 设置”进入目录，点开设置后可以用左上方的“设置”回到目录。桌面在左边查找，右边编辑。搜索同时识别中英文和部分旧名称。无权访问的页面不会作为候选项。

| 分组 | 目录入口 |
| --- | --- |
| 我的偏好 | 账户与登录、显示与提示、导航与工作区 |
| 网关 | 地区与品牌、访问限制、版本与更新 |
| 请求与集成 | 重试与路由、请求转发、代理预设、供应商配额、事件通知、客户端兼容 |
| 数据与维护 | 存储与清理、备份与恢复、缓存诊断 |

| 设置目录 | 数据库占用 | 自动清理 | 重试与超时 |
| --- | --- | --- | --- |
| ![目录](docs/beta23/workspace-settings-hub-mobile.png) | ![数据库](docs/beta23/workspace-settings-storage-phone.png) | ![清理](docs/beta23/workspace-storage-cleanup-phone.png) | ![重试](docs/beta23/workspace-settings-retry-phone.png) |

- 打开“存储与清理”就能看到占用。SQLite 的主文件、预写日志和共享内存是文件统计。表、索引及可复用页描述数据库内部构成，不能把六项相加。无法读取的明细用横线表示。
- 在“记录”中用下拉菜单选择新数据压缩方式。“清理”按数据类型设置自动保留天数，手动清理默认不选数据。先预览数量和范围，再确认执行。清理后可复用空间可能增加，数据库文件大小未必同步减少。“位置”只给具备相应权限的用户显示。
- “重试与路由”把次数、间隔和超时放在前面。关闭重试后，超时、渠道选择和异常处理仍可调整。修改后可以撤销，离开未保存的表单时会提示。
- “显示与提示”保留语言、外观、减少透明度、减少动态效果和延长提示显示时间。图表色板与字体选择已移除。自动检查正式版更新在“版本与更新”中，手动检查可选择包含 Beta 版。

[手机账户与登录](docs/beta23/workspace-profile-phone.png) · [版本与更新](docs/beta23/workspace-settings-about-phone.png) · [桌面数据库明细](docs/beta23/workspace-settings-storage-desktop.png) · [清理确认](docs/beta23/workspace-cleanup-confirm.png)

<details>
<summary>查看全部 15 个设置入口和 17 个编辑页</summary>

| 分组 | 打开截图 | 可以做什么 |
| --- | --- | --- |
| 我的偏好 | [账户与登录](docs/beta23/workspace-preferences-profile.png) · [手机](docs/beta23/workspace-profile-phone.png) | 修改姓名或头像后可保存或撤销。密码和已配置的第三方登录方式在同页展开。 |
| 我的偏好 | [显示与提示](docs/beta23/workspace-preferences-appearance.png) | 语言、明暗主题、透明度、动态效果及提示时长在这里调整。旧通知链接仍可打开。 |
| 我的偏好 | [导航与工作区](docs/beta23/workspace-preferences-display.png) | 切换个人版或团队版。侧栏、顶部、手机底栏分别选择和排序，顶部还可控制名称、配额和插件按钮。 |
| 网关 | [地区与品牌 · 地区](docs/beta23/workspace-settings-general-desktop.png) · [手机](docs/beta23/workspace-settings-general-phone.png) | 修改费用显示货币或时区，先看金额和时间示例。 |
| 网关 | [地区与品牌 · 品牌](docs/beta23/workspace-settings-brand-desktop.png) · [手机](docs/beta23/workspace-settings-brand-phone.png) | 修改名称、页面标题或上传标志，在提交前核对预览。 |
| 网关 | [访问限制](docs/beta23/workspace-settings-security-desktop.png) · [手机](docs/beta23/workspace-settings-security-phone.png) | 管理拒绝访问的 IP 和网段，决定是否在请求日志显示封禁按钮。 |
| 网关 | [版本与更新](docs/beta23/workspace-settings-about-desktop.png) · [手机](docs/beta23/workspace-settings-about-phone.png) | 查看版本，按需手动查询。所有者可设置自动检查正式版，构建和运行信息可展开。 |
| 请求与集成 | [重试与路由](docs/beta23/workspace-settings-retry-desktop.png) · [手机](docs/beta23/workspace-settings-retry-phone.png) | 配置换渠道与原渠道重试次数、间隔和超时。展开渠道选择与异常处理可调整路由、错误输出和停用规则。 |
| 请求与集成 | [请求转发](docs/beta23/workspace-settings-forwarding-desktop.png) · [手机](docs/beta23/workspace-settings-forwarding-phone.png) | 分别控制客户端 User-Agent、原样转发和费用字段。开关立即保存，原样转发的适用条件和影响在控件旁说明。 |
| 请求与集成 | [代理预设](docs/beta23/workspace-settings-proxy-desktop.png) · [手机](docs/beta23/workspace-settings-proxy-phone.png) | 在渠道里配置代理，在这里改名和删除。无预设时可直接前往渠道，删除前再次确认。 |
| 请求与集成 | [供应商配额](docs/beta23/workspace-settings-quota-desktop.png) · [手机](docs/beta23/workspace-settings-quota-phone.png) | 选择自动查询的供应商，设定配额不足时的路由策略。采集和路由可以分别保存。 |
| 请求与集成 | [事件通知](docs/beta23/workspace-settings-webhook-desktop.png) · [手机](docs/beta23/workspace-settings-webhook-phone.png) | 为每个 Webhook 地址选择订阅事件、请求头与模板。列表显示当前启用状态。 |
| 请求与集成 | [客户端兼容 · Claude Code](docs/beta23/workspace-settings-claude-code-desktop.png) · [手机](docs/beta23/workspace-settings-claude-code-phone.png) | 选择工具调用审查模型、备用模型与策略。恢复服务器默认值需要确认。 |
| 请求与集成 | [客户端兼容 · Codex](docs/beta23/workspace-settings-codex-desktop.png) · [手机](docs/beta23/workspace-settings-codex-phone.png) | 控制 /codex 入口，选择模型目录来源。可以先测试当前选择，测试不会保存。 |
| 数据与维护 | [存储与清理](docs/beta23/workspace-settings-storage-desktop.png) · [手机](docs/beta23/workspace-settings-storage-phone.png) | 占用明细常显。记录、清理和位置按任务切换，位置入口取决于存储权限。 |
| 数据与维护 | [备份与恢复](docs/beta23/workspace-settings-backup-desktop.png) · [手机](docs/beta23/workspace-settings-backup-phone.png) | 所有者可按需选择备份范围，配置自动备份，或导入文件并指定冲突处理方式。 |
| 数据与维护 | [缓存诊断](docs/beta23/workspace-settings-diagnostics-desktop.png) · [手机](docs/beta23/workspace-settings-diagnostics-phone.png) | 所有者可导出诊断快照。清理缓存会先确认，再重载渠道数据。 |

</details>

### 强制配色下的键盘操作

打开“存储与清理”时，“记录”保持选中。按 Tab 把焦点移到“清理”，虚线框表示当前位置。按空格才切换任务。每个菜单按钮关联同一个内容区，四个记录开关附有对应说明。下图来自 Chromium 的强制配色模拟。

![选中记录，键盘焦点位于清理](docs/beta23/workspace-storage-contrast.png)

### 模型接入

上游渠道负责连接与可用性，模型路由负责能力、价格和关联。两页都保留一个完整列表，窄屏按行换位。支持多选、排序、筛选和就地展开。下图使用隔离环境的测试数据，价格横线表示未提供，零价仍显示为零。

展开模型后，分别查看它是否支持推理，以及默认是否启用推理。每行的选择、编辑、更多菜单和关联操作都带有该模型 ID，便于使用键盘和辅助技术区分操作对象。

| 完整列表 | 展开详情 |
| --- | --- |
| ![桌面模型路由](docs/beta23/zh-1440-models.png) | ![桌面模型详情](docs/beta23/zh-1440-model-details.png) |
| [手机模型路由](docs/beta23/zh-390-models.png) | [手机展开详情](docs/beta23/zh-390-model-details.png) |

[上游渠道](docs/beta23/zh-1440-channels.png) · [手机渠道](docs/beta23/zh-390-channels.png) · [英文桌面模型列表](docs/beta23/model-list-desktop.png) · [英文手机模型列表](docs/beta23/model-list-390.png)

### Windows 安装流程

安装器读取 Windows 显示语言，中文环境使用简体中文，其余语言回退到英文。文字取自系统消息字体，并按显示缩放、文字大小和工作区尺寸适配。玻璃面板对内置光带做模糊与边缘折射，龙标和按钮高光跟随指针。关闭 Windows 动画时，反光保持静止。打开 Windows 高对比度后，背景、文字、输入框和列表改用系统配色，停用装饰和指针高光，保留相同的步骤和目录选择器。

点“浏览”后可以直接输入路径，按回车进入目录，按 Alt＋↑ 返回上一级。选中子目录时，输入框会显示长路径的末尾。点“选择此目录”后，焦点回到已填好的安装路径。按 Esc 取消后，焦点回到“浏览”，原路径保持不变。安装中可以展开、收起详情。

| 候选安装器 | 选择安装目录 | 卸载前确认 |
| --- | --- | --- |
| ![安装](docs/beta23/windows-setup.png) | ![目录](docs/beta23/windows-browse.png) | ![卸载确认](docs/beta23/windows-uninstall.png) |

下面几张中文图取自[同版控件预览](https://github.com/tinelese/wivre/actions/runs/52644163177)。预览没有安装内容，所以空间显示为 0 KB。实际安装包会按文件计算空间。

[中文安装页](docs/beta23/setup-zh.png) · [目录选择](docs/beta23/setup-browse.png) · [运行中提示](docs/beta23/setup-running.png) · [安装进度](docs/beta23/setup-progress.png) · [完成页](docs/beta23/setup-finish.png) · [卸载确认](docs/beta23/setup-uninstall.png)

<details>
<summary>查看 150% 系统字号、展开日志和两种指针位置</summary>

[展开安装详情](docs/beta23/setup-details.png) · [150% 文字大小](docs/beta23/setup-large.png) · [放大后的文件夹选择器](docs/beta23/setup-large-browse.png)

在同一个开启 Windows 动画的窗口中移动鼠标，右上角龙标的高光随指针位置变化。下图截取安装器客户区，系统鼠标指针没有出现在截图中。

| 指针在左侧 | 指针靠近龙标 |
| --- | --- |
| ![指针在左侧](docs/beta23/setup-large-light-left.png) | ![指针在右侧](docs/beta23/setup-large-light-right.png) |

</details>

<details>
<summary>查看 Windows 高对比度与键盘操作</summary>

启动时开启系统高对比度，Tab 从地址框依次经过打开、上一级、用户目录、应用目录、本机磁盘和文件夹列表。在列表中按 Home 选择第一项。关闭系统高对比度后，打开的目录、选中项和路径保留。按 Esc 退出选择器。

| 操作 | 实际英文安装包 | 中文控件预览 |
| --- | --- | --- |
| 启动安装器 | [安装位置](docs/beta23/windows-contrast.png) | [安装位置](docs/beta23/setup-contrast.png) |
| 打开目录 | [浏览目录](docs/beta23/windows-contrast-browse.png) | [浏览目录](docs/beta23/setup-contrast-browse.png) |
| 键盘选中 | [系统配色](docs/beta23/windows-selected-browse.png) | [系统配色](docs/beta23/setup-selected-browse.png) |
| 恢复原配色 | [同一选中项](docs/beta23/windows-restored-browse.png) | [同一选中项](docs/beta23/setup-restored-browse.png) |
| 取消浏览 | [焦点回到浏览](docs/beta23/windows-restored.png) | [焦点回到浏览](docs/beta23/setup-restored.png) |

</details>

[Windows 启动](docs/beta23/windows-launcher.png) · [Windows 工作区](docs/beta23/windows-workspace.png)

### Android

[手机首屏](docs/beta23/device-welcome.png) · [手机工作区](docs/beta23/device-workspace.png) · [平板竖屏](docs/beta23/tablet-workspace.png) · [平板横屏](docs/beta23/tablet-workspace-wide.png) · [系统图标](docs/beta23/installed-icon.png) · [系统桌面](docs/beta23/launcher-grid.png)

按 CPU 架构独立打包，保留网关的重定位压缩。ARM64 调试包 57.86 MiB，未签名发行包 50.60 MiB。调试包没有开启额外的资源裁剪。两者都在安装时解压本地网关，安装后的占用会更大。

API 35 模拟器的 WebView 124.0.6367.219 在平板竖屏上曾重复绘制内容。最小屏宽达到 600 dp 且版本完全匹配时，应用仅对工作区 WebView 使用软件渲染。其他设备沿用默认合成方式。此处为模拟器结果，未测量真机流畅度和功耗。

调试版按版本区分应用数据。Beta22 和 Beta23 使用独立目录。正式发行使用固定包名，须签名后安装。[模拟器升级演练](https://github.com/tinelese/wivre/actions/runs/52655098208)只使用一次性签名。查看升级后[保存的地址](docs/beta23/upgrade-updated.png)和[中文个人工作区](docs/beta23/upgrade-workspace.png)。

## Beta22 历史操作指南

[查看 Beta22 原版操作指南](https://github.com/tinelese/wivre/blob/15c7b93900647d50f8a5329d90651ccd0747c765/WIVRE-DESIGN.md)

## Beta21 历史操作指南

[查看 Beta21 的界面和设置索引](https://github.com/tinelese/wivre/blob/dcbafc38014f64d2505af5ee1ef3d69188ac36a2/WIVRE-DESIGN.md)

## Beta20 实测界面

图片取自 [ae3e64acb5](https://github.com/tinelese/wivre/tree/ae3e64acb566b3def82df160417e724e008ab32d) 对应安装包和隔离网关。地址、请求、用量与账户均为测试示例。

| Windows 安装 | Windows 启动 | Windows 工作区 |
| --- | --- | --- |
| ![深色安装窗](docs/beta20/windows-setup.png) | ![启动选择](docs/beta20/windows-launcher.png) | ![概览与顶部工具区](docs/beta20/windows-workspace.png) |

[个人工作区](docs/beta20/workspace-personal-zh.png) · [团队工作区](docs/beta20/workspace-team-zh.png) · [手机概览](docs/beta20/workspace-personal-mobile.png) · [浅色模式](docs/beta20/workspace-personal-day.png) · [全部功能](docs/beta20/workspace-tools-personal-zh.png)

[渠道列表](docs/beta20/zh-1440-channels.png) · [密钥列表](docs/beta20/zh-1440-project-api-keys.png) · [手机插件](docs/beta20/zh-390-plugins.png) · [运维设置](docs/beta20/zh-390-system-operations.png)

[Android 系统桌面](docs/beta20/launcher-grid.png) · [系统应用信息](docs/beta20/installed-icon.png) · [平板横屏](docs/beta20/tablet-workspace-wide.png)

Beta20 的 API 35 模拟器在首次选模式和工作区竖屏出现局部遮挡。手机与平板竖屏截图暂不作为视觉通过的证据。

## Beta19 历史操作指南

[首次选择模式](docs/beta19/workspace-first-zh.png) · [个人首页](docs/beta19/workspace-personal-zh.png) · [浅色首页](docs/beta19/workspace-personal-day.png) · [自定义导航](docs/beta19/navigation-preferences.png)

截图来自 [b85e313](https://github.com/tinelese/wivre/tree/b85e313) 的隔离测试网关。页面里的地址、模型、用量和状态均为测试示例。

### 按任务找功能

| 操作 | 入口 | 设计取舍 |
| --- | --- | --- |
| 接入上游 | 模型接入 → 渠道 | 先连接供应商，启停、测试和编辑在列表行内完成 |
| 分配模型 | 模型接入 → 模型路由 | 按开发者分组，在原列表展开价格与能力。共用规则和单模型规则各有入口 |
| 授权客户端 | API 密钥 | 项目密钥与供应商密钥分别管理 |
| 排查请求 | 请求排查 → 请求、调用链、会话 | 从列表查看详情，继续定位渠道。只读查看与工作台发起调用分开 |
| 看账单 | 用量与成本 | 网关与项目分开统计，缺失价格和零价分别显示 |
| 管理团队 | 项目与成员、账户与角色 | 项目内授权和全局权限分开。切换工作区模式保留原账户、数据和权限 |

个人版桌面默认选中 5 个快捷入口，团队版默认 6 个。权限不足的项目不占用名额。设置固定在底部。打开「设置 → 个人 → 自定义导航」可切换模式、调整最多 6 个侧栏快捷入口和顶部品牌名称、配额、插件操作。

手机底部提供概览、渠道、请求和更多。团队版以项目替换渠道。手机「更多」与桌面「全部功能」共用目录，桌面可按 Ctrl 或 Cmd 加 K。当前账户在同一实例上访问两次的入口可进入常用，按次数展示前四项。悬停、键盘聚焦或触控可移除。

| 个人首页 | 渠道列表 | 选择品牌 |
| --- | --- | --- |
| ![个人版](docs/beta19/workspace-personal-mobile.png) | ![渠道](docs/beta19/390-channels.png) | ![品牌](docs/beta19/channel-brands-390.png) |

### 添加渠道

内置入口收敛为 OpenAI、Claude、Gemini、Grok、DeepSeek、MiniMax、Z.ai 和小米 MIMO。已保存的旧渠道仍可使用。主动安装的插件可以提供额外预设，选择后请先核对地址。

- 普通兼容网关直接选对应品牌，保留 API 密钥，选择 API 格式并填写地址。采用 Codex 或 Claude Code 协议的第三方服务，在格式中选对应兼容项。
- 账户登录与 API 密钥分开。Codex 归入 OpenAI，Claude Code 归入 Claude，Antigravity 归入 Gemini，xAI 订阅归入 Grok。Codex 的传输策略集中在一个控件。
- 基础区填写身份、地址、密钥和模型。高级区管理代理、传输及重试等选项。切换分区保留草稿。
- 手机模型页将批量添加、检测未关联模型和模型设置放在搜索旁的工具菜单里。批量添加按窗口宽度排列字段，首次进入不会自动展开候选列表。

| 渠道基础配置 | 模型列表 | 批量添加 |
| --- | --- | --- |
| ![基础配置](docs/beta19/channel-default-390.png) | ![分组](docs/beta19/model-list-390.png) | ![批量添加](docs/beta19/model-batch-390.png) |

<details>
<summary>逐项核对 34 个个人版入口和 5 个团队版新增入口</summary>

| 分组 | 数量 | 可分别固定的页面 |
| --- | --- | --- |
| 工作区 | 8 | 概览、工作台、提示词、请求、追踪、线程、网关用量、项目用量 |
| 网关 | 8 | 上游渠道、模型路由、API 密钥、插件管理、插件市场、提示保护、数据存储、渠道成功率 |
| 项目与权限（团队版） | 5 | 项目、项目成员、项目角色、用户、角色 |
| 设置与帮助 | 18 | 账户与登录、显示与提示、导航与工作区、地区、品牌、访问限制、版本与更新、重试与路由、请求转发、代理预设、供应商配额、事件通知、Claude Code、Codex、存储与清理、备份与恢复、缓存诊断、帮助中心 |

查一条失败请求时，可以只固定“请求”和“追踪”。维护模型时，可以同时固定“上游渠道”和“模型路由”。页面上的相关标签仍然可以互相切换。

“数据存储”管理存储服务。“存储与清理”查看本机占用、设置记录和清理历史。两者可以分别固定。

</details>

### 一个设置目录

| 分组 | 二级入口 |
| --- | --- |
| 个人 | 账户、外观、自定义导航、通知 |
| 网关 | 常规、安全、品牌、关于 |
| 请求 | 重试、转发、代理、配额 |
| 集成 | Webhook、Claude Code、Codex 兼容 |
| 运维 | 存储、诊断、备份 |

[常规设置](docs/beta19/workspace-settings-index.png) · [存储占用、策略和清理](docs/beta19/workspace-settings-storage-desktop.png)

中英文关键词可跨组搜索，结果按权限过滤。仅所有者可访问诊断和备份。每次只标记一个当前页面，旧书签保留。语言、明暗主题、字体、减少动效和透明度在「个人 → 外观」中调整。手机点分组查看二级目录。

| 重试 | 代理 | Codex 兼容 |
| --- | --- | --- |
| ![重试](docs/beta19/workspace-settings-retry-phone.png) | ![代理](docs/beta19/workspace-settings-proxy-phone.png) | ![兼容](docs/beta19/workspace-settings-codex-phone.png) |

### Android 35 模拟器

[系统桌面](docs/beta19/launcher-grid.png) · [平板横屏](docs/beta19/tablet-workspace-wide.png) · [中文双倍字号](docs/beta19/zh-large-start.png)

## 历史设计记录

以下内容保留各版当时的布局和选择，当前行为以上方 Beta20 实测与操作指南为准。
## 浏览器实测截图

以下图片来自 e4f2e0a 的隔离测试网关，使用示例账号。Beta15 安装包早于这次改动。

[桌面首次接入](docs/workspace/personal-zh.png) · [网关设置](docs/workspace/settings-index.png)

| 个人版首页 | 团队版渠道接入 | 团队版功能目录 |
| --- | --- | --- |
| ![个人版手机首页](docs/workspace/personal-mobile.png) | ![渠道接入](docs/workspace/layout-390.png) | ![按任务分组的目录](docs/workspace/tools-team-390.png) |

VPS 的单测共 633 项。工作区检查记录 53 个视图，其中 47 个运行了自动无障碍扫描，未发现违规。另有 15 种触控配置的 45 项检查。浏览器模拟不覆盖真机输入法、系统导航手势和设备后台策略。

## Beta16 编辑流程

[手机渠道配置](docs/workspace/channel-editor-390.png) · [窄屏路由](docs/workspace/routing-320.png) · [桌面规则与预览](docs/workspace/routing-1180.png) · [角色权限](docs/workspace/role-system.png)

以上来自 `3361e26` 隔离网关。渠道按连接、模型、传输和重试分区，切换时保留输入。路由宽屏并排核对规则与预览，窄屏分开查看。工作台可手动追加项目提示词到草稿，发出请求仍需确认发送。用量排行进入单项明细后可返回原统计维度。全局角色与项目角色共用筛选交互，权限范围独立。

截图记录了两处滚动问题。长权限列表会把搜索栏推到屏幕外，路由说明会滚出编辑区。后续开发提交将筛选操作固定在足够高的窗口顶部，并在规则与预览之间共用一个始终可见的目标标识。

## Beta17 交互验收

[个人手机首页](docs/workspace/workspace-personal-mobile.png) · [常用与搜索](docs/workspace/workspace-tools-personal-zh.png) · [集成](docs/workspace/workspace-settings-codex-desktop.png) · [存储](docs/workspace/workspace-settings-storage-desktop.png) · [导航定制](docs/workspace/navigation-preferences.png)

截图来自 99d71f8 的隔离环境。个人及团队模式在个人偏好的自定义导航中切换。顶部工具栏可选择品牌名称、配额和插件入口。外观统一管理明暗主题。手机更多和桌面搜索共用常用目录，按当前模式和权限过滤。

渠道列表按行对齐。新渠道默认第三方兼容，常见品牌直接可选，其余可搜索或展开。小米 MIMO 保留 xiaomi 和 xiaomi_anthropic。Codex 传输策略用一个选择器表示 HTTP、允许 WebSocket 和优先 WebSocket。

</details>
