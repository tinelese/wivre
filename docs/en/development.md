**[Wivre](../../README.md)**  /  [Wivre guide](index.md)  /  12

**English** · [简体中文](../zh/development.md) · [日本語](../ja/development.md) · [한국어](../ko/development.md) · [Español](../es/development.md) · [繁體中文](../zh-TW/development.md) · [Français](../fr/development.md) · [Русский](../ru/development.md)

# Contributing to Wivre

Start with a reproducible example. For provider presets and request hooks, use the [extension guide](extensions.md). For a gateway change, include the client format, a minimal synthetic request and the expected result. Use the [private reporting channel](../../.github/SECURITY.md) for security issues.

## Build from source

Use the [build guide](../development/BUILDING.md) for native dependencies. GitHub Actions uses Go 1.27.5, Node.js 26.15.1 and pnpm 12.31.0 for the gateway. On Linux, with Git, Make and a C compiler available, start at a clean checkout.

```sh
git clone https://github.com/tinelese/wivre.git
cd wivre
pnpm --dir frontend install --frozen-lockfile
make build
./wivre version
```

`make build` packs the console into the server. Follow [Command line](cli.md) to start with a fresh database. The [CI workflows](../../.github/workflows/) define the release checks. Publication requires the project maintainer.

## Where to make a change

| Wivre | Git |
|---|---|
| CLI | [cmd/wivre](../../cmd/wivre/) · [cmd/wivre-plugin](../../cmd/wivre-plugin/) |
| HTTP · GraphQL | [internal/server](../../internal/server/) · [internal/ent/schema](../../internal/ent/schema/) |
| LLM | [llm/pipeline](../../llm/pipeline/) · [llm/transformer](../../llm/transformer/) |
| Web · Desktop · Android | [frontend/src](../../frontend/src/) · [cmd/wivre-desktop](../../cmd/wivre-desktop/) · [android](../../android/) |
| CI | [scripts/wivre](../../scripts/wivre/) · [.github/workflows](../../.github/workflows/) |

The root, `llm/` and `cmd/wivre-desktop/` are separate Go modules. Run Go commands in the relevant module. Edit Ent schemas and GraphQL definitions at their source, then regenerate with `make generate` from the root and review the diff. Include a regression check and show any effect on latency, memory or stored data.

## Translate for the reader

Keep the same tasks, examples and links across all eight guides. Use the labels visible in the selected interface. Preserve product names, commands, paths, model IDs and API fields such as `wivreVersion` and `window.wivre`. Update all seven interface languages together.

[Issues](https://github.com/tinelese/wivre/issues/new/choose) · [Pull requests](https://github.com/tinelese/wivre/pulls) · [LICENSE](../../LICENSE) · [NOTICE](../../NOTICE) · [MODIFICATIONS](../legal/MODIFICATIONS.md)

---

← [API reference](reference.md)　 · 　[Wivre guide](index.md) →
