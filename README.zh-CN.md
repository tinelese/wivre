<p align="center">
  <img src="frontend/public/wivre-mark.png" width="82" alt="">
</p>

<h1 align="center">Wivre</h1>

<p align="center">自托管 AI 网关，连接你和团队常用的工具。</p>

<p align="center" class="languages">
  <a href="README.md" lang="en">English</a>&nbsp;·
  <a href="README.zh-CN.md" lang="zh-CN" aria-current="true"><strong>简体中文</strong></a>&nbsp;·
  <a href="README.ja-JP.md" lang="ja">日本語</a>&nbsp;·
  <a href="README.ko-KR.md" lang="ko">한국어</a>&nbsp;·
  <a href="README.es-ES.md" lang="es">Español</a>&nbsp;·
  <a href="README.zh-TW.md" lang="zh-TW">繁體中文</a>&nbsp;·
  <a href="README.fr-FR.md" lang="fr">Français</a>&nbsp;·
  <a href="README.ru-RU.md" lang="ru">Русский</a>
</p>

<p align="center" class="actions">
  <a href="https://github.com/tinelese/wivre/releases"><strong>下载测试版</strong></a>&nbsp;·
  <a href="docs/zh/index.md">阅读指南</a>&nbsp;·
  <a href="docs/zh/deploy.md">部署到服务器</a>&nbsp;·
  <a href="docs/zh/extensions.md">开发扩展</a>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/showcase-zh-overview-dark.png">
    <img src="docs/assets/showcase-zh-overview-light.png" alt="Wivre 团队工作区列出最近的请求，标出失败记录，并显示客户端接入地址。" width="100%">
  </picture>
</p>

<p align="center">
  发往模拟供应商的 3 次请求中有 2 次成功。在概览中点击失败的那条记录，就能查看详情。<br>
  <a href="docs/assets/showcase-zh-overview-light.png">查看浅色原图</a> · <a href="docs/assets/showcase-zh-overview-dark.png">查看深色原图</a>
</p>

通过一个网关就能接入 OpenAI、Anthropic 和 Gemini API。配置好供应商后，你可以为每个工具单独发放项目密钥。请求失败时，还能查到网关依次尝试了哪些渠道。[查看示例](docs/zh/gateway.md)。

控制台支持简体中文、英文、韩语、日语、西班牙语、俄语和法语。截图使用演示数据。

## 选择运行环境

| 平台 | 从这里开始 |
|---|---|
| **桌面端** | [Windows x64、macOS 通用版和 Linux x64](docs/zh/install.md) · 在本机运行，或通过 HTTPS 管理远程网关。 |
| **Android** | 为 Android 7.0+ [选择合适的 APK](docs/zh/install.md) · 在手机上运行，或管理远程网关。 |
| **终端** | [Linux、macOS 和 Windows 版 CLI](docs/zh/cli.md) · 启动服务，或从脚本查询网关。 |
| **服务器** | [Docker Compose](deploy/compose.yaml) · [PostgreSQL](docker-compose.yml) · [Kubernetes](deploy/helm/) · [systemd](deploy/VPS-LOOPBACK.md) |

**Beta 30** · [安装包与 SHA-256](https://github.com/tinelese/wivre/releases/tag/v1.0.0-beta30) · [更新记录](CHANGELOG.md) · [验证范围](WIVRE-STATUS.md)

[从 AxonHub 迁移渠道](plugins/migration/axonhub-channels/README.md) · [公开插件与开发指南](https://github.com/tinelese/wivre-plugins/blob/main/README.zh-CN.md)

离线阅读时，完整解压手册 `wivre-manual-1.0.0-beta30.zip`，再打开 `index.html`。

> **安装前请核对版本和校验值。** 本页适用于 `v1.0.0-beta30`。请用同一版本的 `SHA256SUMS` 校验下载文件。桌面端和 CLI 尚无正式的发布者签名，macOS 应用尚未通过 Apple 公证。Android 使用调试证书，每个测试版都有独立的数据目录。

> **升级前请[备份程序和数据](docs/zh/operations.md)。** 打开旧版 Wivre 数据库时，程序可能会升级数据库。全新安装请使用空白的数据目录。Wivre 会拒绝打开 AxonHub 数据库。

## 在本机启动网关

以下三种方式都使用 8090 端口，任选一种即可。启动后打开 <http://127.0.0.1:8090/>，先创建所有者账号，再向其他用户开放网关。桌面端和 Android 默认使用各自设备上的 `127.0.0.1:18090`。

### Docker Compose

将 [compose.yaml](deploy/compose.yaml) 保存到单独的目录。安装 Docker 和 Compose v2 后，在该目录中启动网关并查看运行状态。

```sh
docker compose up -d --wait
docker compose exec wivre wivre doctor --json
```

创建所有者账号前，即使网关运行正常，`isInitialized` 也会显示为 `false`。

SQLite 数据保存在 `wivre_data` 卷中。请沿用同一个 Compose 项目名，并确保只有一个实例写入。用 `docker compose down` 停止服务并保留数据卷。

[GHCR 镜像](https://github.com/tinelese/wivre/pkgs/container/wivre) 支持 `linux/amd64` 和 `linux/arm64`。[离线安装](docs/zh/deploy.md#离线安装)时，请使用同一版本发布的容器归档和 Compose 文件。

### Docker CLI

也可以直接用 Docker 运行，和 Compose 任选一种。下面的命令会把数据库保存在独立卷 `wivre_standalone` 中。用 `docker stop wivre` 停止容器，用 `docker start wivre` 重新启动。

```sh
docker run -d --name wivre --restart unless-stopped \
  -p 127.0.0.1:8090:8090 -v wivre_standalone:/data \
  -e WIVRE_SERVER_HOST=0.0.0.0 -e WIVRE_SERVER_PORT=8090 \
  -e WIVRE_DB_DIALECT=sqlite3 \
  -e 'WIVRE_DB_DSN=file:/data/wivre.db?cache=shared&_fk=1&_pragma=journal_mode(WAL)' \
  ghcr.io/tinelese/wivre:1.0.0-beta30
docker inspect -f '{{.State.Health.Status}}' wivre
```

如果状态为 `starting`，请稍等片刻，重复最后一条命令。看到 `healthy` 后运行 `docker exec wivre wivre doctor --json` 检查网关。

### 命令行

解压适用于当前平台的 [CLI 压缩包](https://github.com/tinelese/wivre/releases)，将 `wivre` 加入 `PATH`，然后在新建的私有目录中运行以下命令。

```sh
wivre init
wivre config validate
wivre serve
```

下次启动时，在同一目录运行 `wivre serve` 即可。连接已有网关时可跳过初始化，将 `WIVRE_URL` 设为网关根地址，末尾省略 `/v1`。远程连接请使用 HTTPS。

## 接入供应商并创建密钥

打开「上游渠道」，添加账号，选择供应商支持的认证方式。选好该账号可用的模型，保存并启用渠道。

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/showcase-zh-channels-dark.png">
    <img src="docs/assets/showcase-zh-channels-light.png" alt="Wivre 的供应商与渠道设置，可在此接入上游账号并选择模型。" width="100%">
  </picture>
</p>

<p align="center">
  渠道把供应商账号和该账号可用的模型关联起来。请把供应商凭据留在渠道中。<br>
  四个绿色对勾表示模拟供应商的联网搜索、Alpha 搜索、图像生成和编辑均已通过验证。<br>
  <a href="docs/assets/showcase-zh-channels-light.png">查看浅色原图</a> · <a href="docs/assets/showcase-zh-channels-dark.png">查看深色原图</a>
</p>

切换到目标项目，在「API 密钥」中为每个客户端单独创建项目密钥。每个客户端只需拿到自己的项目密钥。

## 发送第一条请求

如果网关在 Docker 中运行，请先在宿主机上安装 CLI。另开一个终端，[将项目密钥安全地写入环境变量 `WIVRE_API_KEY`](docs/zh/clients.md)。请逐条执行下列命令。从 `wivre models` 的输出中选择支持 Chat Completions 的模型，用完整的模型 ID 替换 `MODEL_ID`，再按提示输入一个简短的问题。

> **请先确认供应商的计费标准。** 测试渠道和发送实际请求都可能产生费用。

```sh
wivre models
wivre ask --model MODEL_ID
wivre usage --json
```

在概览打开「接入客户端」即可复制配置。如果网关部署在子路径下，请保留对应的路径前缀。[查看客户端配置示例](docs/zh/clients.md)。

| 客户端 | 本机网关的基础地址 |
|---|---|
| Wivre CLI · Claude Code | `http://127.0.0.1:8090` |
| Codex · OpenAI SDK · Cursor | `http://127.0.0.1:8090/v1` |
| Gemini REST | `http://127.0.0.1:8090/v1beta` |

## 追踪请求，核对用量

在「请求」中打开一条记录，可以查看网关尝试过的渠道、每次尝试的耗时和已保存的回复。在「网关用量」中选择同一项目和时段，核对请求数和用量记录。

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/showcase-zh-usage-dark.png">
    <img src="docs/assets/showcase-zh-usage-light.png" alt="网关收到 3 次请求，其中 2 次成功，2 条用量记录合计 120 个 token。" width="100%">
  </picture>
</p>

<p align="center">
  只有两次成功的请求上报了用量，每次 60 个 token，合计 120 个 token。<br>
  <a href="docs/assets/showcase-zh-usage-light.png">查看浅色原图</a> · <a href="docs/assets/showcase-zh-usage-dark.png">查看深色原图</a>
</p>

`wivre usage --json` 返回当前密钥的累计用量，其中 `request_count` 表示用量记录数。缺少单价时，费用未知。如果只有部分记录有单价，页面显示的是这些记录的费用小计。[了解请求和费用的统计方式](docs/zh/gateway.md)。

## 指南与参考资料

| 任务 | 参考资料 |
|---|---|
| 运维网关 | [路由与定价](docs/zh/gateway.md) · [存储](STORAGE.md) · [恢复](RECOVERY.md) |
| 扩展供应商功能 | [第一个扩展包](docs/zh/extensions.md) · [供应商配额](docs/zh/quota.md) · [钩子与页面](docs/zh/sdk.md) · [签名与发布](docs/zh/publishing.md) |
| 接入客户端 | [API 路径](docs/zh/reference.md) · [简体中文专题资料](docs/zh/advanced.md) |
| 参与开发 | [源码指南](docs/zh/development.md) · [构建说明](BUILDING.md) · [Android](android/README.md) · [问题反馈](https://github.com/tinelese/wivre/issues/new/choose) · [私下报告安全问题](SECURITY.md) |

## Star History

<p align="center">在 <a href="https://www.star-history.com/?repos=tinelese%2Fwivre&amp;type=date&amp;legend=top-left">Star History</a> 查看 Wivre 在 GitHub 上的获星趋势。</p>

<!-- live-chart -->
<p align="center">
  <a href="https://www.star-history.com/?repos=tinelese%2Fwivre&amp;type=date&amp;legend=top-left">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/chart?repos=tinelese/wivre&amp;type=date&amp;theme=dark&amp;legend=top-left">
      <img src="https://api.star-history.com/chart?repos=tinelese/wivre&amp;type=date&amp;legend=top-left" alt="Wivre 在 GitHub 上获得的星标数量随日期的变化。" width="560">
    </picture>
  </a>
</p>
<!-- /live-chart -->

## 致谢与许可

Wivre 以一份 [AxonHub 源码快照](MODIFICATIONS.md) 为基础，由团队独立维护。原作者署名和各组件的许可信息见 [NOTICE](NOTICE)，另请参阅[主许可证](LICENSE)、[LLM 模块许可证](llm/LICENSE)和[前端第三方声明](frontend/THIRD-PARTY-NOTICES.md)。
