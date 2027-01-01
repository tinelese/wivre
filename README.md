<p align="center">
  <img src="frontend/public/wivre-mark.png" width="82" alt="">
</p>

<h1 align="center">Wivre</h1>

<p align="center">A self-hosted AI gateway for your tools and your team.</p>

<p align="center" class="languages">
  <a href="README.md" lang="en" aria-current="true"><strong>English</strong></a>&nbsp;·
  <a href="README.zh-CN.md" lang="zh-CN">简体中文</a>&nbsp;·
  <a href="README.ja-JP.md" lang="ja">日本語</a>&nbsp;·
  <a href="README.ko-KR.md" lang="ko">한국어</a>&nbsp;·
  <a href="README.es-ES.md" lang="es">Español</a>&nbsp;·
  <a href="README.zh-TW.md" lang="zh-TW">繁體中文</a>&nbsp;·
  <a href="README.fr-FR.md" lang="fr">Français</a>&nbsp;·
  <a href="README.ru-RU.md" lang="ru">Русский</a>
</p>

<p align="center" class="actions">
  <a href="https://github.com/tinelese/wivre/releases"><strong>Download the beta</strong></a>&nbsp;·
  <a href="docs/en/index.md">Read the guide</a>&nbsp;·
  <a href="docs/en/deploy.md">Deploy on a server</a>&nbsp;·
  <a href="docs/en/extensions.md">Build an extension</a>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/showcase-en-overview-dark.png">
    <img src="docs/assets/showcase-en-overview-light.png" alt="Wivre team workspace showing recent requests, a failed request and the address for connecting clients." width="100%">
  </picture>
</p>

<p align="center">
  Two of three requests to a simulated provider succeeded. You can open the failed request from the overview.<br>
  <a href="docs/assets/showcase-en-overview-light.png">Full size · Light</a> · <a href="docs/assets/showcase-en-overview-dark.png">Full size · Dark</a>
</p>

Connect your tools to OpenAI, Anthropic and Gemini APIs through one gateway. Configure each provider once, issue a separate project key to each tool and trace a failed request through every channel Wivre tried. [Explore this example](docs/en/gateway.md).

The console supports English, Simplified Chinese, Korean, Japanese, Spanish, Russian and French. The screenshots use sample data.

## Choose where to run Wivre

| Platform | Get started |
|---|---|
| **Desktop** | [Windows x64, macOS universal and Linux x64](docs/en/install.md) · Run locally or manage a remote HTTPS gateway. |
| **Android** | [Choose an APK](docs/en/install.md) for Android 7.0+ · Run on the phone or manage a remote gateway. |
| **Terminal** | [CLI for Linux, macOS and Windows](docs/en/cli.md) · Start a service or query a gateway from a script. |
| **Server** | [Docker Compose](deploy/compose.yaml) · [PostgreSQL](docker-compose.yml) · [Kubernetes](deploy/helm/) · [systemd](deploy/VPS-LOOPBACK.md) |

**Beta 30** · [Packages and SHA-256](https://github.com/tinelese/wivre/releases/tag/v1.0.0-beta30) · [Changes](CHANGELOG.md) · [Verification scope](WIVRE-STATUS.md)

[Move channels from AxonHub](plugins/migration/axonhub-channels/README.md) · [Public plugins and development guides](https://github.com/tinelese/wivre-plugins)

For offline reading, extract the entire archive `wivre-manual-1.0.0-beta30.zip` and open `index.html`.

> **Before installing.** This guide targets `v1.0.0-beta30`. Verify downloads against `SHA256SUMS` from the same release. Desktop and CLI packages have no production publisher signature. The macOS app is not notarized. Android uses a debug certificate and a separate profile for each beta.

> **Before upgrading.** [Back up the application and its data](docs/en/operations.md). Opening an older Wivre database can upgrade it. Use an empty profile for a fresh installation. Wivre rejects AxonHub databases.

## Start a local gateway

Choose one of the three methods below. All use port 8090. After startup, open <http://127.0.0.1:8090/> and create the owner account before exposing the gateway to other users. Desktop and Android use `127.0.0.1:18090` on their own devices by default.

### Docker Compose

Save [compose.yaml](deploy/compose.yaml) in a dedicated directory. With Docker and Compose v2 installed, start the gateway there and check its status.

```sh
docker compose up -d --wait
docker compose exec wivre wivre doctor --json
```

Until you create the owner account, a healthy gateway can report `false` for `isInitialized`.

SQLite data lives in the `wivre_data` volume. Keep the same Compose project name and run a single writer. Stop with `docker compose down` and keep the volume.

The [GHCR image](https://github.com/tinelese/wivre/pkgs/container/wivre) supports `linux/amd64` and `linux/arm64`. For an [offline installation](docs/en/deploy.md#offline-installation), use the container archive and Compose file from the same release.

### Docker CLI

To run without Compose, use the following commands instead. Docker stores the database in a separate volume named `wivre_standalone`. Use `docker stop wivre` and `docker start wivre` to stop and restart this container.

```sh
docker run -d --name wivre --restart unless-stopped \
  -p 127.0.0.1:8090:8090 -v wivre_standalone:/data \
  -e WIVRE_SERVER_HOST=0.0.0.0 -e WIVRE_SERVER_PORT=8090 \
  -e WIVRE_DB_DIALECT=sqlite3 \
  -e 'WIVRE_DB_DSN=file:/data/wivre.db?cache=shared&_fk=1&_pragma=journal_mode(WAL)' \
  ghcr.io/tinelese/wivre:1.0.0-beta30
docker inspect -f '{{.State.Health.Status}}' wivre
```

If the status is `starting`, wait a few seconds and repeat the last command. When it reads `healthy`, run `docker exec wivre wivre doctor --json` to check the gateway.

### Command line

Extract the [CLI archive](https://github.com/tinelese/wivre/releases) for your platform. With `wivre` on `PATH`, run these commands in a new, private directory.

```sh
wivre init
wivre config validate
wivre serve
```

For subsequent starts, run `wivre serve` in the same directory. To use an existing gateway, skip initialization and set `WIVRE_URL` to its root URL without `/v1`. Use HTTPS for remote connections.

## Connect a provider and issue a key

Open **Providers**, add an account and choose an authentication method the provider supports. Select a model available to that account, save the channel and enable it.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/showcase-en-channels-dark.png">
    <img src="docs/assets/showcase-en-channels-light.png" alt="Wivre provider and channel settings for connecting an upstream account and selecting models." width="100%">
  </picture>
</p>

<p align="center">
  A channel pairs a provider account with the models it can serve. Keep the provider credentials here.<br>
  Four green checks show the simulator returned usable results for both searches and both image operations.<br>
  <a href="docs/assets/showcase-en-channels-light.png">Full size · Light</a> · <a href="docs/assets/showcase-en-channels-dark.png">Full size · Dark</a>
</p>

Switch to the project you want to use. In **API Keys**, create a separate project key for each client. Give the client only its project key.

## Send your first request

For a gateway running in Docker, install the CLI on the host first. In a second terminal, [set `WIVRE_API_KEY` securely](docs/en/clients.md) to your project key. Run one command at a time. Pick a model that supports Chat Completions from `wivre models`. Replace `MODEL_ID` with its exact ID and enter a short prompt when asked.

> **Check the provider’s rates.** A test or a real prompt can incur charges.

```sh
wivre models
wivre ask --model MODEL_ID
wivre usage --json
```

Open **Connect a client** on the overview to copy the configuration for your tool. If the gateway runs under a path prefix, keep it in the URL. [See client examples](docs/en/clients.md).

| Client | Base URL for the local gateway |
|---|---|
| Wivre CLI · Claude Code | `http://127.0.0.1:8090` |
| Codex · OpenAI SDK · Cursor | `http://127.0.0.1:8090/v1` |
| Gemini REST | `http://127.0.0.1:8090/v1beta` |

## Trace a request and check usage

Open a request in **Requests** to see which channels Wivre tried, how long each attempt took and any saved response. In **Gateway usage**, filter by the same project and time period to compare requests with reported usage.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/showcase-en-usage-dark.png">
    <img src="docs/assets/showcase-en-usage-light.png" alt="Gateway usage for three requests, two successful responses and two usage records totalling 120 tokens." width="100%">
  </picture>
</p>

<p align="center">
  Only the two successful requests reported usage. At 60 tokens each, the two records total 120 tokens.<br>
  <a href="docs/assets/showcase-en-usage-light.png">Full size · Light</a> · <a href="docs/assets/showcase-en-usage-dark.png">Full size · Dark</a>
</p>

`wivre usage --json` shows cumulative totals for the current key. Its `request_count` counts usage records. A missing price leaves the cost unknown. When only some records have prices, the amount shown is a subtotal. [How Wivre counts requests and costs](docs/en/gateway.md).

## Guides and reference

| Task | Resources |
|---|---|
| Operate a gateway | [Routing and pricing](docs/en/gateway.md) · [Storage](STORAGE.md) · [Recovery](RECOVERY.md) |
| Extend a provider | [First package](docs/en/extensions.md) · [Provider quotas](docs/en/quota.md) · [Hooks and pages](docs/en/sdk.md) · [Signing and publishing](docs/en/publishing.md) |
| Connect a client | [API routes](docs/en/reference.md) · [Detailed guides in English](docs/en/advanced.md) |
| Contribute | [Source guide](docs/en/development.md) · [Build instructions](BUILDING.md) · [Android](android/README.md) · [Issues](https://github.com/tinelese/wivre/issues/new/choose) · [Private security reports](SECURITY.md) |

## Star History

<p align="center">Follow Wivre’s GitHub stars over time on <a href="https://www.star-history.com/?repos=tinelese%2Fwivre&amp;type=date&amp;legend=top-left">Star History</a>.</p>

<!-- live-chart -->
<p align="center">
  <a href="https://www.star-history.com/?repos=tinelese%2Fwivre&amp;type=date&amp;legend=top-left">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/chart?repos=tinelese/wivre&amp;type=date&amp;theme=dark&amp;legend=top-left">
      <img src="https://api.star-history.com/chart?repos=tinelese/wivre&amp;type=date&amp;legend=top-left" alt="Wivre GitHub stars over time, plotted by date." width="560">
    </picture>
  </a>
</p>
<!-- /live-chart -->

## Credits and licenses

Wivre began with a [documented AxonHub snapshot](MODIFICATIONS.md) and is maintained independently. See [NOTICE](NOTICE) for the original credits and component licenses, including the [main license](LICENSE), [LLM module license](llm/LICENSE) and [frontend notices](frontend/THIRD-PARTY-NOTICES.md).
