<h1 align="center"><img src="../../frontend/public/wivre-mark.png" width="48" align="center" alt=""> Wivre</h1>

<p align="center"><strong>自托管 AI 网关，连接 OpenAI、Anthropic 和 Gemini 客户端。</strong><br>统一管理上游渠道，追踪每次请求的路由和重试，按项目核对费用。</p>

<p align="center" class="languages"><a href="../../README.md" lang="en">English</a> · <a href="README.md" lang="zh-CN" aria-current="true"><strong>简体中文</strong></a> · <a href="../ja/README.md" lang="ja">日本語</a> · <a href="../ko/README.md" lang="ko">한국어</a> · <a href="../es/README.md" lang="es">Español</a> · <a href="../zh-TW/README.md" lang="zh-TW">繁體中文</a> · <a href="../fr/README.md" lang="fr">Français</a> · <a href="../ru/README.md" lang="ru">Русский</a></p>
<p align="center" class="actions"><a href="https://github.com/tinelese/wivre/releases/tag/v1.0.0-beta32"><strong>下载 Beta 32</strong></a> &nbsp;·&nbsp; <a href="index.md">使用指南</a> &nbsp;·&nbsp; <a href="https://github.com/tinelese/wivre-plugins/blob/main/docs/zh/README.md">插件市场</a> &nbsp;·&nbsp; <a href="https://github.com/tinelese/wivre/issues/new?template=02-zh-CN.yml">反馈问题</a></p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="../assets/showcase-zh-overview-dark.png">
    <img src="../assets/showcase-zh-overview-light.png" alt="Wivre 团队工作区列出最近的请求，标出失败记录，并显示客户端接入地址。" width="100%">
  </picture>
</p>

## 安装 Wivre

**[Windows x64](https://github.com/tinelese/wivre/releases/download/v1.0.0-beta32/wivre-desktop-setup-1.0.0-beta32-amd64.exe) · [macOS](https://github.com/tinelese/wivre/releases/download/v1.0.0-beta32/wivre-desktop-1.0.0-beta32-macos-universal.zip) · [Linux x64](https://github.com/tinelese/wivre/releases/download/v1.0.0-beta32/wivre-desktop-1.0.0-beta32-linux-amd64.tar.gz) · [Android 安装包](install.md) · [CLI](cli.md)**

[全部下载](https://github.com/tinelese/wivre/releases/tag/v1.0.0-beta32) · [安装指南](install.md) · [离线手册](https://github.com/tinelese/wivre/releases/download/v1.0.0-beta32/wivre-manual-1.0.0-beta32.zip)

> 用同版本的 `SHA256SUMS` 校验下载文件。桌面端与 CLI 未正式签名，macOS 未公证，Android 从 Beta 32 开始使用正式签名。从旧调试版切换前请导出数据。升级前请[备份数据](operations.md)。

## 用 Docker Compose 启动

将 [compose.yaml](https://github.com/tinelese/wivre/releases/download/v1.0.0-beta32/compose.yaml) 保存到空目录，在该目录执行以下命令。

```sh
docker compose up -d --wait
docker compose exec wivre wivre doctor --json
```

打开[本机控制台](http://127.0.0.1:8090/)，先创建所有者账号，再开放网络访问。在远程服务器上运行时，请参考[部署指南](deploy.md)。

## 接入第一个客户端

1. 在「上游渠道」添加渠道，选择可用模型，保存并启用。
2. 在「API 密钥」创建项目密钥，到「接入客户端」复制对应地址。兼容 OpenAI 的客户端默认使用 `http://127.0.0.1:8090/v1`。
3. 发送一条消息，到「请求」查看路由和重试，在「网关用量」核对费用。供应商可能会对这次请求计费。

[客户端配置](clients.md) · [渠道与路由](gateway.md) · [源码构建](development.md) · [版本记录](../releases/CHANGELOG.md) · [安全报告](../../.github/SECURITY.md)

---

**致谢** · Wivre 基于 [AxonHub](https://github.com/looplj/axonhub) 开发。[改动记录](../legal/MODIFICATIONS.md) · [许可与署名](../../NOTICE) · [LICENSE](../../LICENSE)
