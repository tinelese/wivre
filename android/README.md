# Wivre Android

Android 客户端管理已有网关。调试版包名为 `io.github.tinelese.wivre.debug`，发行版为 `io.github.tinelese.wivre`。最低 API 24，目标 API 37，版本号 1.0.0-beta9。使用 [AndroidX Activity 1.13.1](https://developer.android.com/jetpack/androidx/releases/activity#1.13.1)、[Core 1.20.0](https://developer.android.com/jetpack/androidx/releases/core#1.20.0) 和 WebKit 1.18.0。调试包使用调试签名。发行 APK 必须由发布者正式签名后才能安装。

1. 先在桌面或服务器完成初始化，为远程访问配置有效的 HTTPS 证书。
2. 添加管理根 URL 和自定义名称。入口可使用域名、非默认端口或部署子路径。不要填入推理接口地址。
3. 核对首次连接的实例标识。如果服务器身份改变，先核实迁移或恢复情况，再确认重新连接。证书验证失败时不会继续载入。
4. WebView 支持多配置时，每个实例使用独立浏览器配置。旧内核不支持隔离时，切换到另一实例会提供外部浏览器入口。设备可记录至多八个实例。忘记地址与服务器端注销是独立操作。
5. 系统返回键和顶部返回按钮优先浏览管理界面历史，没有可返回页面时进入实例列表。网页打开期间通过 AndroidX Activity 处理系统返回，离开网页后交回系统。外部链接和下载要在确认后交给浏览器。应用不保存网关数据库。

Android 12 及以上的原生弹窗使用系统公开的跨窗口模糊能力并监听开关。低内存、节电、高对比度或不支持时使用实色。网页导航由 Web 管理界面自身绘制。没有启用隐藏 API、私有反射或基于品牌猜测的厂商调用。ColorOS、OriginOS、HyperOS 的原生效果、手势、软键盘、功耗和性能需要对应设备验证。

构建方法见 [BUILDING.md](../BUILDING.md)。设备验收应覆盖同域不同子路径、变更实例身份、离线恢复、失效证书、切换网络、进程重建、移除、旧 WebView 回退、长文本与大字号，并在不同 OEM 上分别检查深浅主题、节电和高对比度。

应用使用 [AndroidX 返回回调](https://developer.android.com/guide/navigation/custom-back)协调系统按键与手势。Android 12 及以上的[数据导出规则](https://developer.android.com/identity/data/autobackup)排除云备份和设备间转移。旧系统沿用禁用备份配置。图标按 Android 版本提供普通、圆形、自适应与[单色图层](https://developer.android.com/develop/ui/views/launch/icon_design_adaptive)。

Android Lint 会提示 `SetJavaScriptEnabled`。网关管理界面需要 JavaScript。只连接你信任的 HTTPS 服务。客户端禁用文件与内容访问，无原生脚本桥，证书验证失败时取消加载。

## 原生材质切换验收

保持添加网关弹窗打开，分别切换系统模糊与节电设置。在 Android 14 及以上切换对比度，在 Android 16 及以上同时检查高对比度文字。任一限制生效时应切回实色，全部解除时再按系统窗口能力恢复。应用退到后台或弹窗关闭后不再监听。需要在目标 ROM 上实测。

使用 Android 公开的[跨窗口模糊](https://source.android.com/docs/core/display/window-blurs)、[系统对比度](https://developer.android.com/reference/android/app/UiModeManager)和[高对比度文字](https://developer.android.com/reference/android/view/accessibility/AccessibilityManager)接口。WebView 内部导航的材质由网页处理。
