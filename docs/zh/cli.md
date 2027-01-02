**[Wivre](README.md)**  /  [Wivre 使用指南](index.md)  /  02

[English](../en/cli.md) · **简体中文** · [日本語](../ja/cli.md) · [한국어](../ko/cli.md) · [Español](../es/cli.md) · [繁體中文](../zh-TW/cli.md) · [Français](../fr/cli.md) · [Русский](../ru/cli.md)

# 命令行

同一个 `wivre` 程序既能启动带网页控制台的网关，也能作为客户端。`models` 等命令执行一次就退出。连接已有网关时，直接设置 `WIVRE_URL`，跳过初始化。

## 在本机启动

从[发布页](https://github.com/tinelese/wivre/releases)下载匹配系统和架构的 `wivre-cli` 包并解压。macOS 选 `darwin`，x64 选 `amd64`，Apple 芯片或 ARM64 选 `arm64`。示例假定 `wivre` 已加入 `PATH`。在解压目录直接运行时，请改用 `./wivre` 或 `.\wivre.exe`。

```sh
wivre init
wivre config validate
wivre serve
```

在新的私有目录里执行以上命令。`init` 只创建一次 `config.yml`。打开 `http://127.0.0.1:8090/` 初始化所有者。用 Ctrl+C 停止。下次回到同一目录，只需运行 `wivre serve`。即使指定了 `--config FILE`，SQLite 仍按工作目录解析相对路径 `wivre.db`。

> 直接运行 `wivre` 会启动服务。没有配置文件和环境覆盖时，默认监听 `0.0.0.0:8090`。初始化生成的文件将地址收窄到本机。首次启动前请核对环境变量。

**8090 被占用时怎么办？** 在交互终端运行 `wivre` 或 `wivre serve`，按提示输入 1 到 65535 的其他端口。怀疑另一实例正在使用同一数据库时，请输入 `q` 取消。选择仅对本次启动有效。用 `--url` 或 `WIVRE_URL` 指定启动时显示的实际地址。显式传入 `--config`、设置 `WIVRE_SERVER_PORT`、使用 PID 文件、JSON 模式或非交互运行时不会询问。

## 连接已有网关

```sh
wivre status --url http://127.0.0.1:8090
wivre doctor --url http://127.0.0.1:8090 --json
```

要连接同机的 Wivre Desktop，两条命令的端口都换成 `18090`。后续命令可设置 `WIVRE_URL`。

请填不含 `/v1` 的网关根地址。`--url` 优先于 `WIVRE_URL`。也可改用 `--config FILE` 选择本机监听地址，此时忽略 `WIVRE_URL`。远程须使用 HTTPS，只有回环地址允许 HTTP。CLI 不跟随重定向。只有下面三条命令会发送项目密钥。

另开终端，安全地把 **Wivre 项目密钥**设为 `WIVRE_API_KEY`，按需设置 `WIVRE_URL`。将 `MODEL_ID` 替换为 `models` 返回的完整 ID。发送提示词可能计费。

```sh
wivre models
wivre ask --model MODEL_ID
wivre usage --json
```

## 命令与脚本

| 命令 | 用途 |
|---|---|
| `wivre status` | 健康状态、版本与运行时长 |
| `wivre doctor` | 另查所有者是否已初始化 |
| `wivre models` | 当前密钥可用的模型 ID，每行一个 |
| `wivre usage` | 当前密钥的累计用量记录、token 数和已知费用 |
| `wivre ask --model ID` | 通过 Chat Completions 发送一次文本请求 |
| `wivre version` · `wivre build-info` | 离线查看本机版本和构建信息 |
| `wivre version --check --beta` | 查询含 Beta 的公开版本。只查正式版用 `--stable` |
| `wivre help COMMAND` | 查看指定命令的参数 |

`ask` 在交互终端读取一行，也可从管道读取最多 1 MiB 的 UTF-8 文本。客户端只发一条非流式请求，网关仍可能依路由策略重试上游。`ask` 的 `--timeout` 默认 `2m`，其他网关查询默认 `5s`，上限 `1h`。

脚本可传 `--json`。成功结果写入标准输出，错误写入标准错误。退出码 `0` 表示成功、`1` 表示执行失败、`2` 表示参数有误。`version --check` 的 JSON 包含 `has_update`。查到新版也算检查成功。

```sh
wivre config get server.port
wivre config preview --json
wivre config validate --config ./config.yml
wivre version --check --json
```

`config validate` 在本地检查配置，不连接数据库。`preview` 遮盖已知凭据和连接串，分享前仍需检查其他隐私信息。`WIVRE_*` 的优先级高于配置文件。在 Unix 上，`wivre reload` 要求已加载配置文件且设置了 `server.pid_file`。它只通知网关重载 IP 访问规则。其他变更需要重启。

## 使用安装脚本

如需用脚本管理 CLI，请在解压目录中，以实际运行用户的身份执行对应平台的命令并指定版本。`WIVRE_HOME` 指定资料目录，`WIVRE_BIN_DIR` 指定程序目录。安装脚本会核验归档，完成后网关保持停止。

| Linux · macOS | Windows · PowerShell |
|---|---|
| `bash ./deploy/install.sh v1.0.0-beta32` | `.\deploy\install.ps1 v1.0.0-beta32` |

离线时，将 `WIVRE_ARTIFACT_DIR` 指向存放 CLI 原始压缩包与同版 `SHA256SUMS` 的目录，并指定版本。同目录的 `start`、`stop`、`restart` 脚本负责管理进程。运行 `upgrade` 之前，先停止该实例并[备份](operations.md)。各步使用相同的目录变量。

---

← [桌面端与 Android](install.md)　 · 　[Docker 与 Kubernetes 部署](deploy.md) →
