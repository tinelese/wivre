# Wivre Android

Android 客户端可以在用户明确启动后运行仅供本机回环访问的网关，也可以通过 HTTPS 管理已有网关。两种模式使用与桌面端相同的 Wivre 工作区和业务功能，手机布局为触控操作调整。远程模式的数据保留在网关所在服务器，本机网关的数据保存在应用私有目录。

[下载 Beta23](https://github.com/tinelese/wivre-recovery/actions/runs/52652277371) · [查看安装包摘要](../docs/beta23/SHA256SUMS) · [手机和平板界面](../WIVRE-DESIGN.md) · [全部验证记录](../WIVRE-STATUS.md)

## 选择安装包

- 在 ARM64 手机上试用，请选 [arm64-v8a](https://github.com/tinelese/wivre-recovery/actions/runs/52652277371/artifacts/18201595938) 里的 `wivre-1.0.0-beta23-arm64-v8a-debug.apk`，大小为 57.86 MiB。其他架构有 [armeabi-v7a](https://github.com/tinelese/wivre-recovery/actions/runs/52652277371/artifacts/18200409378)、[x86](https://github.com/tinelese/wivre-recovery/actions/runs/52652277371/artifacts/18200663584) 和 [x86_64](https://github.com/tinelese/wivre-recovery/actions/runs/52652277371/artifacts/18199609550)。登录 GitHub 后可下载。
- 调试包名为 `io.github.tinelese.wivre.debug.beta23`。它能与 Beta22 等早期调试版并存，各自保留独立数据。启动新版前请先在旧版通知中停止网关，释放 `127.0.0.1:18090`。卸载旧版之前先备份需要的数据。
- 发行包名为 `io.github.tinelese.wivre`。ARM64 的 `release-unsigned` 文件为 50.60 MiB，尚未签名。版本 1.0.0-beta23，versionCode 1023，最低 API 24，目标 API 37。Android 依赖和包名见 [build.gradle](app/build.gradle)。
- 使用 [API 24 手机](https://github.com/tinelese/wivre-recovery/actions/runs/52655081113)、[API 35 手机](https://github.com/tinelese/wivre-recovery/actions/runs/52655069156)、[API 35 平板](https://github.com/tinelese/wivre-recovery/actions/runs/52655063243)模拟器验证候选调试包。ARM64 包已完成文件检查，尚未在实体手机上验证。

## 覆盖升级与调试版并存

[API 24](https://github.com/tinelese/wivre-recovery/actions/runs/52655104348)、[API 35](https://github.com/tinelese/wivre-recovery/actions/runs/52655098208)、[API 37.2](https://github.com/tinelese/wivre-recovery/actions/runs/52655111706) 的手机模拟器分别取 Beta22 和 Beta23 的未签名发行包。每次演练都为两个版本生成一份共用的临时签名身份。安装 Beta22、保存带路径的地址、启动网关并停止后，以保留应用数据的方式安装 Beta23。检查版本号和应用 UID，核对网关实例标识、地址与停止状态。API 35 和 37.2 另核对中文与个人版工作区。设备返回桌面后第 4、8、12 秒均可访问网关，强制停止后可手动重启。此结果仅反映这些模拟器的短时行为。

[升级后的地址](../docs/beta23/upgrade-updated.png) · [升级后的工作区](../docs/beta23/upgrade-workspace.png) · [前一轮 Beta21 到 Beta22 的 API 35 记录](https://github.com/tinelese/wivre-recovery/actions/runs/52641359780)

上述演练没有上传临时签名密钥或重签包。调试版仍然使用版本独立的包名，安装 Beta23 调试包不会导入 Beta22 的本机资料。

## 使用网关

1. 选择运行方式。点击“启动本机网关”时，应用前台服务在 Android 设备本机启动网关，数据写入应用私有目录。连接远程实例时，先在服务器完成初始化，并为远程访问配置有效的 HTTPS 证书。
2. 添加管理根 URL 和自定义名称。入口可使用域名、非默认端口或部署子路径。不要填入推理接口地址。
3. 连接远程实例时核对首次连接的实例标识。如果服务器身份改变，先核实迁移或恢复情况，再确认重新连接。证书验证失败时不会继续载入。
4. WebView 支持多配置时，每个实例使用独立浏览器配置。旧内核不支持隔离时，切换到另一实例会提供外部浏览器入口。设备可记录至多八个实例。忘记地址与服务器端注销是独立操作。
5. 系统返回键和顶部返回按钮优先浏览管理界面历史，没有可返回页面时进入实例列表。网页打开期间通过 AndroidX Activity 处理系统返回，离开网页后交回系统。外部链接和下载要在确认后交给浏览器。远程模式不保存网关数据库，本机模式数据库由应用私有目录保存。

网关名称支持中文输入。地址栏单独向输入法请求适用于网址的拉丁字母和半角符号，具体键盘布局取决于输入法。若输入法使用了中文标点，请核对管理地址，应用不会自动替换主机名。

Android 12 及以上的原生弹窗使用系统公开的跨窗口模糊能力并监听开关。低内存、节电、高对比度或不支持时使用实色。系统字号倍率达到 1.5 时，弹窗直接使用实色，不启用模糊监听。说明与输入框共同滚动，为键盘和校验提示留出空间。网页导航由 Web 管理界面自身绘制。没有启用隐藏 API、私有反射或基于品牌猜测的厂商调用。ColorOS、OriginOS、HyperOS 的原生效果、手势、软键盘、功耗和性能需要对应设备验证。

构建方法见 [BUILDING.md](https://github.com/tinelese/wivre-recovery/blob/main/BUILDING.md)。设备验收应覆盖同域不同子路径、变更实例身份、离线恢复、失效证书、切换网络、进程重建、移除、旧 WebView 回退、长文本与大字号，并在不同 OEM 上分别检查深浅主题、节电和高对比度。

应用使用 [AndroidX 返回回调](https://developer.android.com/guide/navigation/custom-back)协调系统按键与手势。Android 12 及以上的[数据导出规则](https://developer.android.com/identity/data/autobackup)排除云备份和设备间转移。旧系统沿用禁用备份配置。图标按 Android 版本提供普通、圆形、自适应与[单色图层](https://developer.android.com/develop/ui/views/launch/icon_design_adaptive)。

Android Lint 会提示 `SetJavaScriptEnabled`。网关管理界面需要 JavaScript。只连接你信任的 HTTPS 服务。客户端禁用文件与内容访问，无原生脚本桥，证书验证失败时取消加载。

## 本机网关与后台运行

手动启动后，独立的 :gateway 进程使用 specialUse 前台服务。返回实例列表可以停止网关。系统终止进程后需手动启动，未注册开机启动，也不要求关闭电池优化。需要长时间在线时建议把网关部署到常开设备。APK 内的原生网关库会在安装时解压到应用目录，下载体积和占用空间不同。

## 手机底栏

在“更多 → 设置 → 导航与工作区 → 手机底栏”选择最多三个入口。底栏已满时，直接点想加入的功能，再点要换下的入口。新功能会放到原来的位置。切换工作区模式时，个人版和团队版分别读取各自的排列。

## Beta12 历史验收

[Beta12](https://github.com/tinelese/wivre-recovery/actions/runs/52195725911) 调试包使用 `io.github.tinelese.wivre.debug.beta12`，可与 Beta11 并存。[API 24](https://github.com/tinelese/wivre-recovery/actions/runs/52197731361) / [API 35](https://github.com/tinelese/wivre-recovery/actions/runs/52197735086) 的网关、地址验证和 HTTPS 隔离流程通过，API 35 另核验系统启动器图标。

## Beta9 六个历史系统镜像

[统一验收记录](https://github.com/tinelese/wivre-recovery/blob/main/PREVIEW.md#android)逐项列出六个 API 版本的工作流。API 35 和 36 验证中文、两倍系统字号、软键盘保持显示时的网址输入、校验和取消操作。API 37.0 与 37.2 采用默认显示系统镜像。真机厂商材质、耗电、交互式安装和最终签名尚未验证。

## 原生材质切换验收

保持添加网关弹窗打开，分别切换系统模糊与节电设置。在 Android 14 及以上切换对比度，在 Android 16 及以上同时检查高对比度文字。任一限制生效时应切回实色，全部解除时再按系统窗口能力恢复。应用退到后台或弹窗关闭后不再监听。需要在目标 ROM 上实测。

使用 Android 公开的[跨窗口模糊](https://source.android.com/docs/core/display/window-blurs)、[系统对比度](https://developer.android.com/reference/android/app/UiModeManager)和[高对比度文字](https://developer.android.com/reference/android/view/accessibility/AccessibilityManager)接口。WebView 内部导航的材质由网页处理。

## 设备演练

[API 35 模拟器记录](https://github.com/tinelese/wivre-recovery/actions/runs/51936109281)覆盖调试 APK 的安装、HTTP 拒绝、输入错误时的按钮可达性、离线子路径、未验证实例提示、重启、覆盖安装及深色模式的移除操作。点击添加时，校验信息显示在输入项下方。键盘弹出时仍可修改内容或点取消。

同一任务还验证了调试包拒绝临时证书。另一个仅用于本次隔离模拟器的 `deviceqa` 测试变体信任指向 127.0.0.1 的临时证书，测试同域子路径隔离、系统与工具栏返回、HTTP 503 后重试、实例身份变化，以及实际网关的首次设置页。该包不进入交付目录。普通调试包和发行包的信任设置保持不变。

[设备工作流](https://github.com/tinelese/wivre-recovery/blob/main/.github/workflows/device.yml)可填写 `candidate_run` 复测指定评审包，报告使用 `candidate.json` 和 `debug-sha256.txt` 关联原始 APK。任务临时编译的调试包与其他构建不保证使用相同的调试签名。
