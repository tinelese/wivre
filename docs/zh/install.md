**[Wivre](README.md)**  /  [Wivre 使用指南](index.md)  /  01

[English](../en/install.md) · **简体中文** · [日本語](../ja/install.md) · [한국어](../ko/install.md) · [Español](../es/install.md) · [繁體中文](../zh-TW/install.md) · [Français](../fr/install.md) · [Русский](../ru/install.md)

# 桌面端与 Android

前往 [GitHub Releases](https://github.com/tinelese/wivre/releases) 按系统下载。无桌面环境的服务器请选[命令行](cli.md)包。桌面启动器和 CLI 都可以独立启动网关。

## 选哪个包

**Windows x64** · 运行 `wivre-desktop-setup-1.0.0-beta31-amd64.exe` 为当前用户安装。便携版只需解压文件名以 `windows-amd64-portable.zip` 结尾的压缩包，运行其中唯一的 `Wivre.exe`。图标已内嵌。

点击**浏览**打开 Windows 原生目录选择器。选择父目录后，安装器会补上一个 `Wivre` 子目录。若已选中同名目录，则沿用原路径。取消选择会保留输入框中的内容。

安装版和便携版都把本地数据库、日志和浏览器缓存放在 `Wivre.exe` 同级的 `data` 文件夹中。请选用仅自己可访问、可写的目录。升级前从托盘退出旧版并[备份数据](operations.md)。移动程序时请一起移动数据目录。

**macOS** · 解压文件名以 `macos-universal.zip` 结尾的压缩包，将 `Wivre.app` 移到“应用程序”。Intel 和 Apple 芯片机型使用同一个包。

**Linux x64** · 用系统包管理器安装桌面版 `.deb` 或 `.rpm`，也可以解压 `wivre-desktop` 压缩包。通过应用菜单或 `wivre-desktop` 命令启动。

**Android 7.0 及以上** · 按设备 ABI 选择。多数新手机使用 `arm64-v8a`，另有 `armeabi-v7a`、`x86_64` 和 `x86`。安装对应的 `release.apk`。 从 Beta 32 起，正式包名固定为 `io.github.tinelese.wivre`。先在旧调试版导出备份，停止旧网关，再到 Wivre 恢复。确认数据完整后再卸载旧版。 [Android APK](https://github.com/tinelese/wivre/releases/tag/android-v1.0.0-beta32)

## 核对下载文件

将 `FILE` 换成下载文件的路径，按系统执行以下一条命令，与同一版本 `SHA256SUMS` 中该文件名对应的摘要逐字核对。

| | SHA-256 |
|---|---|
| Windows · PowerShell | `Get-FileHash -LiteralPath 'FILE' -Algorithm SHA256` |
| macOS | `shasum -a 256 'FILE'` |
| Linux | `sha256sum 'FILE'` |

**Beta 签名状态** · 桌面安装包与 CLI 压缩包未使用正式发行证书签名，macOS 版本未经过 Apple 公证。 Android 发行包使用固定签名证书。校验不符时请停止安装。

## 本机和远程网关

**本机** · 桌面端与 Android 默认各自使用本机的 `127.0.0.1:18090`。桌面端可从托盘菜单在浏览器登录本机控制台。Android 以前台服务运行网关，可从通知中停止。

选择本机网关后，桌面端和 Android 会先显示启动状态，再进入工作区。启动过渡遵循系统的减少动态效果设置。

**远程** · 填写可信的 HTTPS 管理根地址，保留端口和子路径，例如 `https://gateway.example.org/studio`，末尾不要加 `/v1`。登录前核对实例身份。手机上的 `127.0.0.1` 只指向手机自己。

## 在局域网共享本机 API

**局域网访问默认关闭。** 在桌面端或 Android 应用内，所有者可从本机工作区首页点击「局域网访问 · 已关闭」。个人和团队视图都有该入口。普通浏览器和远程工作区不显示此入口。

桌面端点击首页入口，直接在工作区弹窗确认私有 IPv4 网络，点「开启共享」即可复制地址。需要断开时，在同一弹窗点「停止共享」。主窗口收起时也能用托盘操作。此功能要求本机网关启用身份验证并使用 HTTP。Android 需确认共享，按提示授予本地网络权限。再次点首页入口可复制地址或关闭共享，也可从运行中的本机网关卡片操作。

将显示的 `/v1` 地址复制给同一子网的客户端，并为它创建专用项目密钥。HTTP 明文传输密钥和请求内容，仅在可信网络使用。管理界面仍仅限本机。

浏览器打开显示的地址或网关根地址，就能复制客户端地址并查看模型列表命令。红色表示已开启，黑色表示已关闭。琥珀色会提示开启失败或中断的原因，并提供重试操作。

若 Windows 拦截连接，点击「防火墙 → 允许专用网络」并确认管理员提示，只为当前程序、TCP 端口和本地子网放行。关闭共享会立即断开客户端，防火墙规则需另点「防火墙 → 移除规则」删除。其他系统可能提示允许传入连接。切换网络前请关闭共享，Android 更换网络时也会自动关闭。

## 检查更新

在**设置 → 版本与更新**检查所连接的网关。要接收测试版，开启**包含 Beta 预发行版**。启用自动检查后，打开工作区时每天至多检查一次。

**Windows** · 从 Beta 30 升级需手动安装一次 Beta 31。以后在本机工作区点**更新 Wivre**，或在托盘设置中检查更新，程序会下载并校验新版本。备份后点**安装并重启**，即可在原路径替换 `Wivre.exe`。安装前可以取消。远端网关、浏览器和其他平台仍使用发布页。

---

← [Wivre 使用指南](index.md)　 · 　[命令行](cli.md) →
