<h1 align="center"><img src="frontend/public/wivre-mark.png" width="48" align="center" alt=""> Wivre</h1>

<p align="center"><strong>One self-hosted gateway for OpenAI, Anthropic and Gemini clients.</strong><br>Route requests across providers, inspect each attempt and track spending by project.</p>

<p align="center" class="languages"><a href="README.md" lang="en" aria-current="true"><strong>English</strong></a> · <a href="docs/zh/README.md" lang="zh-CN">简体中文</a> · <a href="docs/ja/README.md" lang="ja">日本語</a> · <a href="docs/ko/README.md" lang="ko">한국어</a> · <a href="docs/es/README.md" lang="es">Español</a> · <a href="docs/zh-TW/README.md" lang="zh-TW">繁體中文</a> · <a href="docs/fr/README.md" lang="fr">Français</a> · <a href="docs/ru/README.md" lang="ru">Русский</a></p>
<p align="center" class="actions"><a href="https://github.com/tinelese/wivre/releases/tag/v1.0.0-beta31"><strong>Download Beta 31</strong></a> &nbsp;·&nbsp; <a href="docs/en/index.md">Guide</a> &nbsp;·&nbsp; <a href="https://github.com/tinelese/wivre-plugins">Plugins</a> &nbsp;·&nbsp; <a href="https://github.com/tinelese/wivre/issues/new?template=01-en.yml">Report an issue</a></p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/showcase-en-overview-dark.png">
    <img src="docs/assets/showcase-en-overview-light.png" alt="Wivre team workspace showing recent requests, a failed request and the address for connecting clients." width="100%">
  </picture>
</p>

## Install Wivre

**[Windows x64](https://github.com/tinelese/wivre/releases/download/v1.0.0-beta31/wivre-desktop-setup-1.0.0-beta31-amd64.exe) · [macOS](https://github.com/tinelese/wivre/releases/download/v1.0.0-beta31/wivre-desktop-1.0.0-beta31-macos-universal.zip) · [Linux x64](https://github.com/tinelese/wivre/releases/download/v1.0.0-beta31/wivre-desktop-1.0.0-beta31-linux-amd64.tar.gz) · [Download for Android](docs/en/install.md) · [CLI](docs/en/cli.md)**

[All packages](https://github.com/tinelese/wivre/releases/tag/v1.0.0-beta31) · [Installation guide](docs/en/install.md) · [Offline manual](https://github.com/tinelese/wivre/releases/download/v1.0.0-beta31/wivre-manual-1.0.0-beta31.zip)

> Verify downloads with `SHA256SUMS`. Desktop and CLI packages are unsigned, macOS is not notarized, and Android uses a release signature from Beta 32. Export data from older debug builds before switching. [Back up your data](docs/en/operations.md) before upgrading.

## Run with Docker Compose

Save [compose.yaml](https://github.com/tinelese/wivre/releases/download/v1.0.0-beta31/compose.yaml) in an empty directory and run these commands there.

```sh
docker compose up -d --wait
docker compose exec wivre wivre doctor --json
```

Open [Wivre](http://127.0.0.1:8090/) and create the owner account before allowing network access. For a remote host, follow the [deployment guide](docs/en/deploy.md).

## Connect a client

1. In **Providers**, add a channel, choose an available model and enable the channel.
2. Create a project key in **API Keys**. In **Connect a client**, copy the address for your client. OpenAI-compatible clients use `http://127.0.0.1:8090/v1` by default.
3. Send a prompt. Check **Requests** for the route and **Gateway usage** for cost. Provider charges may apply.

[Client setup](docs/en/clients.md) · [Routing](docs/en/gateway.md) · [Build from source](docs/en/development.md) · [Release notes](docs/releases/CHANGELOG.md) · [Security](.github/SECURITY.md)

---

**Acknowledgments** · Wivre builds on [AxonHub](https://github.com/looplj/axonhub). [Changes](docs/legal/MODIFICATIONS.md) · [Licenses and credits](NOTICE) · [LICENSE](LICENSE)
