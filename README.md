<p align="center"><img src="frontend/public/wivre-icon.png" alt="Wivre" width="88"></p>

# Wivre

[Beta19 候选包](https://github.com/tinelese/wivre-recovery/actions/runs/52481747039) · [Windows](https://github.com/tinelese/wivre-recovery/actions/runs/52481747039/artifacts/18130010370) · [Android ARM64](https://github.com/tinelese/wivre-recovery/actions/runs/52481747039/artifacts/18128509260) · [macOS](https://github.com/tinelese/wivre-recovery/actions/runs/52481747039/artifacts/18130005819) · [Linux](https://github.com/tinelese/wivre-recovery/actions/runs/52481747039/artifacts/18130190112) · [ARMv7](https://github.com/tinelese/wivre-recovery/actions/runs/52481747039/artifacts/18129106933) · [x86](https://github.com/tinelese/wivre-recovery/actions/runs/52481747039/artifacts/18129536700) · [x86_64](https://github.com/tinelese/wivre-recovery/actions/runs/52481747039/artifacts/18128803488) · [评审包](https://github.com/tinelese/wivre-recovery/actions/runs/52481747039/artifacts/18129910972)

登录 GitHub 下载。Android 试用请选择 debug，release 尚未签名。Beta19 调试包与 Beta18 并存，数据独立。请先保留旧版和备份。查看[界面与操作指南](WIVRE-DESIGN.md)和[平台验收](WIVRE-STATUS.md)。

[English](https://github.com/tinelese/wivre-recovery/blob/main/README.en-US.md) · [日本語](https://github.com/tinelese/wivre-recovery/blob/main/README.ja-JP.md) · [版本与核验记录](https://github.com/tinelese/wivre-recovery/blob/main/PREVIEW.md) · [换机恢复](https://github.com/tinelese/wivre-recovery/blob/main/RECOVERY.md) · [版本与验收范围](https://github.com/tinelese/wivre-recovery/blob/main/WIVRE-STATUS.md) · [插件开发](https://github.com/tinelese/wivre-recovery/blob/main/plugins/README.md) · [存储与迁移](https://github.com/tinelese/wivre-recovery/blob/main/STORAGE.md)

Wivre 是跨桌面和 Android 的 AI 网关。一个渠道连接上游供应商，一个项目为客户端签发独立密钥。桌面、手机和浏览器使用同一套管理工作区。Android 可以按需在设备本机启动网关，也可以连接使用 HTTPS 的远程网关。

### 历史版本

**[Beta13 预览版](https://github.com/tinelese/wivre-recovery/actions/runs/52279006702)**　[Windows](https://github.com/tinelese/wivre-recovery/actions/runs/52279006702/artifacts/18045315555) · [Android ARM64](https://github.com/tinelese/wivre-recovery/actions/runs/52279006702/artifacts/18042869351) · [macOS 通用版](https://github.com/tinelese/wivre-recovery/actions/runs/52279006702/artifacts/18042944248) · [Linux](https://github.com/tinelese/wivre-recovery/actions/runs/52279006702/artifacts/18044002322) · [其他架构和实测截图](WIVRE-STATUS.md)

登录 GitHub 下载并解压，按包内 SHA256SUMS 核对。Android 试用选 debug APK，发行版 APK 尚未签名。Beta13 调试版与 Beta12 并存，两者的应用数据彼此独立。

桌面版使用本机身份自动登录。要在系统浏览器打开同一网关，请使用 Wivre 托盘菜单的浏览器登录操作。直接输入本机管理地址时浏览器使用独立会话。团队成员请使用管理员分配的账号或已配置的 OIDC 登录。

[beta9 历史安装包](https://github.com/tinelese/wivre-recovery/actions/runs/52005553850/artifacts/17935685517) · [SHA-256 校验清单](https://github.com/tinelese/wivre-recovery/blob/main/PREVIEW.SHA256SUMS) · [换机与恢复资料](https://github.com/tinelese/wivre-recovery/blob/main/RECOVERY.md)

这批安装包对应[提交 b89579796d](https://github.com/tinelese/wivre-recovery/tree/b89579796d14f20aef05293d768dcb338fe1d9be)。下载时请先登录 GitHub。按[构建记录](https://github.com/tinelese/wivre-recovery/actions/runs/52005553850)的保留设置，预计可下载至 2027 年 1 月 25 日 20:58 UTC。需要长期使用时，请另存安装包和清单。

解压后在同一目录运行 `sha256sum -c SHA256SUMS`。macOS 可用 `shasum -a 256 -c SHA256SUMS`，Windows 可用 `Get-FileHash -Algorithm SHA256 文件名` 与本仓库清单核对。Android 试用选 `debug.apk` 结尾的文件。发行 APK 尚未签名。

## 从第一条请求开始

1. **启动网关**。Windows 可用当前用户安装包，或解压后运行 `Wivre.exe`。macOS 解压通用包后得到 `Wivre.app`。Linux 从应用菜单打开或运行 `wivre-desktop`。桌面版选择“启动本机网关”时默认监听 `127.0.0.1:18090`。也可连接已有的 Wivre HTTPS 管理地址，保留端口和部署子路径。
2. **添加渠道**。进入“渠道”选择协议、上游地址、模型和默认测试模型。供应商密钥仅保存在渠道中。也可先在插件市场启用供应商预设。请核对预设和供应商当前可用模型。测试上游可能计费。
3. **选择模型和项目**。确认模型可通过目标渠道路由。切换到目标项目，创建只供当前客户端使用的 API 密钥。
4. **接入客户端**。在概览打开“接入客户端”，复制 API 地址、Codex 配置片段或 Claude Code 环境变量示例。把项目密钥保存在本机的 `WIVRE_API_KEY` 环境变量中。示例保留当前部署子路径，不读取或修改本地配置文件。[Codex 配置](https://developers.openai.com/codex/config-advanced/)与 [Claude Code 网关配置](https://code.claude.com/docs/en/llm-gateway-connect)分别使用 Responses 和 Messages。
5. **验证结果**。用工作台发出一次短请求。到“请求”打开详情核对返回结果、耗时和用量。失败时先查看每次尝试的渠道和原因，再修改路由或启停渠道。趋势和成功率图表按周期更新。

## 如何核对用量

例如发送三次请求，其中两次成功并各有一条用量日志，一次失败且没有用量。此时请求总数为 3，成功率为 66.7%，用量记录为 2。分析页的时间和维度筛选同时用于两类记录。请求取发起时间，用量取入账时间，跨日时两者可能分属不同日期。

费用由网关按已有价格计算。已设置的免费价格可显示为零。没有价格的记录会标为“暂无价格”。只为部分记录计价时，金额是这些记录的小计。请用供应商账单复核实际扣费。

## 独立服务端与 Android

在一个空目录内执行以下命令。示例仅监听本机。服务器的内置默认地址为 `0.0.0.0:8090`，请显式配置监听范围。留意当前环境中遗留的 `AXONHUB_*` 变量。对应的 `WIVRE_*` 配置优先。

```bash
mkdir -m 700 wivre-data
cd wivre-data
WIVRE_SERVER_HOST=127.0.0.1 WIVRE_SERVER_PORT=8090 /path/to/wivre
```

浏览器打开 `http://127.0.0.1:8090/` 完成初始化。默认 SQLite 文件为 `wivre.db`。可将 [示例](https://github.com/tinelese/wivre-recovery/blob/main/config.example.yml) 保存为工作目录下的 `config.yml` 并按需修改。请先在受控网络设置所有者，再发布受信任的 HTTPS 入口。

Android 与桌面使用同一套完整管理工作区。用户可在设备本机启动前台网关，也可填写 HTTPS 管理根路径连接远程实例。本机数据保存在应用私有目录，远程数据保留在服务器。应用验证实例身份并在变化时请求确认。旧版 WebView 无法隔离多个实例时，应用会提供浏览器入口。详见 [Android 说明](https://github.com/tinelese/wivre-recovery/blob/main/android/README.md)。

## 维护与构建

[主仓库](https://github.com/tinelese/wivre-recovery) 提供完整应用源码和已经签名的插件快照。更换开发服务器、恢复签名目录或迁移旧插件前，请参阅[恢复说明](https://github.com/tinelese/wivre-recovery/blob/main/RECOVERY.md)。[GitHub Actions](https://github.com/tinelese/wivre-recovery/actions) 按提交记录每次手动验证的结果。

- [存储与迁移](https://github.com/tinelese/wivre-recovery/blob/main/STORAGE.md) 包含三档策略、合成样本和只读清点、可中断的副本重压缩与回退步骤。
- [扩展开发](https://github.com/tinelese/wivre-recovery/blob/main/plugins/README.md) 包含 SDK、独立签名市场、更新和回退。默认内置四个示例，程序化插件需要代码审查。
- [源码构建与验证](https://github.com/tinelese/wivre-recovery/blob/main/BUILDING.md) 包含四个 Go 模块、前端、Android、隔离测试和重建材料。
- [版本范围](https://github.com/tinelese/wivre-recovery/blob/main/WIVRE-STATUS.md) 说明已经验证的能力和仍需设备或授权的项目。`docs/` 中继承的协议文档保留历史术语，命名与交付以本版本入口为准。

Wivre 从 [AxonHub 6a11623f](https://github.com/StarTrai1/axonhub/commit/6a11623f8f9b77339b3a3f7154dc701bec9448fe) 的代码快照独立维护。版权与变更见 [NOTICE](https://github.com/tinelese/wivre-recovery/blob/main/NOTICE)、[LICENSE](https://github.com/tinelese/wivre-recovery/blob/main/LICENSE)、[前端声明](https://github.com/tinelese/wivre-recovery/blob/main/frontend/NOTICE)、[llm/LICENSE](https://github.com/tinelese/wivre-recovery/blob/main/llm/LICENSE)、[llm/COPYING](https://github.com/tinelese/wivre-recovery/blob/main/llm/COPYING) 和 [Bedrock 声明](https://github.com/tinelese/wivre-recovery/blob/main/llm/bedrock/NOTICE)。Wivre 名称和图标是单独提供的品牌素材。公开分发前需确认相应权利。
