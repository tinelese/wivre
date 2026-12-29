# Wivre 工作区设计评审

## Beta20 实测界面

图片取自 [ae3e64acb5](https://github.com/tinelese/wivre-recovery/tree/ae3e64acb566b3def82df160417e724e008ab32d) 对应安装包和隔离网关。地址、请求、用量与账户均为测试示例。

| Windows 安装 | Windows 启动 | Windows 工作区 |
| --- | --- | --- |
| ![深色安装窗](docs/beta20/windows-setup.png) | ![启动选择](docs/beta20/windows-launcher.png) | ![概览与顶部工具区](docs/beta20/windows-workspace.png) |

[个人工作区](docs/beta20/workspace-personal-zh.png) · [团队工作区](docs/beta20/workspace-team-zh.png) · [手机概览](docs/beta20/workspace-personal-mobile.png) · [浅色模式](docs/beta20/workspace-personal-day.png) · [全部功能](docs/beta20/workspace-tools-personal-zh.png)

[渠道列表](docs/beta20/zh-1440-channels.png) · [密钥列表](docs/beta20/zh-1440-project-api-keys.png) · [手机插件](docs/beta20/zh-390-plugins.png) · [运维设置](docs/beta20/zh-390-system-operations.png)

[Android 系统桌面](docs/beta20/launcher-grid.png) · [系统应用信息](docs/beta20/installed-icon.png) · [平板横屏](docs/beta20/tablet-workspace-wide.png)

Beta20 的 API 35 模拟器在首次选模式和工作区竖屏出现局部遮挡。手机与平板竖屏截图暂不作为视觉通过的证据。

## Beta19 起的操作指南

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
