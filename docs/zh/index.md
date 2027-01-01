**[Wivre](../../README.zh-CN.md)**  /  [v1.0.0-beta29](https://github.com/tinelese/wivre/actions/workflows/hosted.yml)

[English](../en/index.md) · **简体中文** · [日本語](../ja/index.md) · [한국어](../ko/index.md) · [Español](../es/index.md) · [繁體中文](../zh-TW/index.md) · [Français](../fr/index.md) · [Русский](../ru/index.md)

# Wivre 使用指南

Beta 29 目前为候选版。公开下载、Docker 示例和服务器安装命令仍指向已发布的 Beta 28。下文新增的操作需要 Beta 29。

Wivre 把常用的 AI 工具接到你选择的供应商。配置好上游后，可以给每个客户端单独发放密钥，查看一次请求尝试过哪些渠道、花了多久、记了多少费用。

## 选择网关运行位置

| 我想做什么 | 从这里开始 |
|---|---|
| 在本机运行，或管理已有的 HTTPS 网关 | [桌面端与 Android](install.md) |
| 启动服务，在脚本里调用网关 | [命令行](cli.md) |
| 让网关在服务器上持续运行 | [Docker 与 Kubernetes 部署](deploy.md) |

**准备升级已有实例？** 请先做一致性备份。用新版本打开数据库前，先读[备份与恢复](operations.md)。

## 跑通第一条请求

1. 在**上游渠道**添加供应商，按账号实际支持的方式登录或填写凭据。选一个账号可用的模型，保存并启用渠道。测试上游可能计费。

2. 切换到目标项目，在 **API 密钥**中创建项目密钥。供应商凭据留在渠道里。在概览打开**接入客户端**，复制当前网关的地址。

3. 从客户端发一句短提示词。在**请求**中核对实际渠道、回复和耗时，再到**网关用量**核对 token 与费用。

## 按任务查阅

[接入客户端](clients.md) · [渠道、路由与用量](gateway.md) · [备份与恢复](operations.md) · [API 速查](reference.md)

## 扩展开发

[开发扩展](extensions.md) · [钩子、页面与权限](sdk.md) · [查询供应商配额](quota.md) · [扩展签名与分发](publishing.md) · [参与开发](development.md)

控制台支持简体中文、英文、韩语、日语、西班牙语、俄语和法语。截图使用演示数据。

---

[桌面端与 Android](install.md) →
