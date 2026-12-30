# Wivre 工作区设计评审

## Beta23 操作指南

[候选构建](https://github.com/tinelese/wivre-recovery/actions/runs/52652277371) · [各平台验收和下载](WIVRE-STATUS.md) · [文件校验](docs/beta23/SHA256SUMS)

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

[Beta23 的逐帧检查](https://github.com/tinelese/wivre-recovery/actions/runs/52659924533)把临时项目命名为 Wivre Desktop。三档窗口各收起、展开一次，共 186 个浏览器采样点。项目名的左边缘固定在 54 CSS 像素，文字内容和尺寸保持稳定。收起时透明度只减不增，展开时只增不减。976 像素宽时，顶栏只显示龙标。1024 和 1440 像素宽时，顶栏品牌文字保持可见。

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

下面几张中文图取自[同版控件预览](https://github.com/tinelese/wivre-recovery/actions/runs/52644163177)。预览没有安装内容，所以空间显示为 0 KB。实际安装包会按文件计算空间。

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

调试版按版本区分应用数据。Beta22 和 Beta23 使用独立目录。正式发行使用固定包名，须签名后安装。[模拟器升级演练](https://github.com/tinelese/wivre-recovery/actions/runs/52655098208)只使用一次性签名。查看升级后[保存的地址](docs/beta23/upgrade-updated.png)和[中文个人工作区](docs/beta23/upgrade-workspace.png)。

## Beta22 历史操作指南

[查看 Beta22 原版操作指南](https://github.com/tinelese/wivre-recovery/blob/15c7b93900647d50f8a5329d90651ccd0747c765/WIVRE-DESIGN.md)

## Beta21 历史操作指南

[查看 Beta21 的界面和设置索引](https://github.com/tinelese/wivre-recovery/blob/dcbafc38014f64d2505af5ee1ef3d69188ac36a2/WIVRE-DESIGN.md)

## Beta20 实测界面

图片取自 [ae3e64acb5](https://github.com/tinelese/wivre-recovery/tree/ae3e64acb566b3def82df160417e724e008ab32d) 对应安装包和隔离网关。地址、请求、用量与账户均为测试示例。

| Windows 安装 | Windows 启动 | Windows 工作区 |
| --- | --- | --- |
| ![深色安装窗](docs/beta20/windows-setup.png) | ![启动选择](docs/beta20/windows-launcher.png) | ![概览与顶部工具区](docs/beta20/windows-workspace.png) |

[个人工作区](docs/beta20/workspace-personal-zh.png) · [团队工作区](docs/beta20/workspace-team-zh.png) · [手机概览](docs/beta20/workspace-personal-mobile.png) · [浅色模式](docs/beta20/workspace-personal-day.png) · [全部功能](docs/beta20/workspace-tools-personal-zh.png)

[渠道列表](docs/beta20/zh-1440-channels.png) · [密钥列表](docs/beta20/zh-1440-project-api-keys.png) · [手机插件](docs/beta20/zh-390-plugins.png) · [运维设置](docs/beta20/zh-390-system-operations.png)

[Android 系统桌面](docs/beta20/launcher-grid.png) · [系统应用信息](docs/beta20/installed-icon.png) · [平板横屏](docs/beta20/tablet-workspace-wide.png)

Beta20 的 API 35 模拟器在首次选模式和工作区竖屏出现局部遮挡。手机与平板竖屏截图暂不作为视觉通过的证据。

## Beta19 历史操作指南

[首次选择模式](docs/beta19/workspace-first-zh.png) · [个人首页](docs/beta19/workspace-personal-zh.png) · [浅色首页](docs/beta19/workspace-personal-day.png) · [自定义导航](docs/beta19/navigation-preferences.png)

截图来自 [b85e313](https://github.com/tinelese/wivre-recovery/tree/b85e313) 的隔离测试网关。页面里的地址、模型、用量和状态均为测试示例。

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
