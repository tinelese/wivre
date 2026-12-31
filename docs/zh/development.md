**[Wivre](../../README.zh-CN.md)**  /  [Wivre 使用指南](index.md)  /  12

[English](../en/development.md) · **简体中文** · [日本語](../ja/development.md) · [한국어](../ko/development.md) · [Español](../es/development.md) · [繁體中文](../zh-TW/development.md) · [Français](../fr/development.md) · [Русский](../ru/development.md)

# 参与开发

先准备一个能复现问题的最小示例。供应商预设与请求钩子请看[扩展开发指南](extensions.md)。修改网关时，请写明客户端格式、最小合成请求和预期结果。安全问题通过[私密渠道](../../SECURITY.md)报告。

## 从源码构建

原生依赖见[构建指南](../../BUILDING.md)。网关的 GitHub Actions 环境使用 Go 1.27.5、Node.js 26.15.1 和 pnpm 12.31.0。在配好 Git、Make 和 C 编译器的 Linux 环境中，从全新检出的源码开始。

```sh
git clone https://github.com/tinelese/wivre.git
cd wivre
pnpm --dir frontend install --frozen-lockfile
make build
./wivre version
```

`make build` 会把控制台打入服务端。按[命令行](cli.md)指南使用空数据库启动。[CI 工作流](../../.github/workflows/)列出了发版检查项。发布由项目维护者执行。

## 修改位置

| Wivre | Git |
|---|---|
| CLI | [cmd/wivre](../../cmd/wivre/) · [cmd/wivre-plugin](../../cmd/wivre-plugin/) |
| HTTP · GraphQL | [internal/server](../../internal/server/) · [internal/ent/schema](../../internal/ent/schema/) |
| LLM | [llm/pipeline](../../llm/pipeline/) · [llm/transformer](../../llm/transformer/) |
| Web · Desktop · Android | [frontend/src](../../frontend/src/) · [cmd/wivre-desktop](../../cmd/wivre-desktop/) · [android](../../android/) |
| CI | [scripts/wivre](../../scripts/wivre/) · [.github/workflows](../../.github/workflows/) |

仓库根目录、`llm/` 和 `cmd/wivre-desktop/` 是独立的 Go 模块。请在对应模块执行 Go 命令。修改 Ent schema 或 GraphQL 源定义后，在根目录运行 `make generate` 并核对差异。请附上回归检查，说明对延迟、内存和存储的影响。

## 面向读者翻译

八种语言的指南应覆盖相同任务、示例和链接，行文按当地习惯调整。产品名、路径、参数、模型 ID、API 字段和界面原文保持不变。例如 `axonhubVersion` 和 `window.axonhub` 属于扩展 API。界面文案同时维护英文与简体中文。

[Issues](https://github.com/tinelese/wivre/issues/new/choose) · [Pull requests](https://github.com/tinelese/wivre/pulls) · [LICENSE](../../LICENSE) · [NOTICE](../../NOTICE) · [MODIFICATIONS](../../MODIFICATIONS.md)

---

← [API 速查](reference.md)　 · 　[Wivre 使用指南](index.md) →
