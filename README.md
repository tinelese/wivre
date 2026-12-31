<p align="center">
  <img src="frontend/public/wivre-mark.png" width="78" alt="">
</p>

<h1 align="center">Wivre</h1>

<p align="center">A self-hosted AI gateway for your tools and your team.</p>

<p align="center">
  <a href="https://github.com/tinelese/wivre/releases"><strong>Download the beta</strong></a>
  &nbsp; · &nbsp; <a href="docs/en/index.md">Read the guide</a>
  &nbsp; · &nbsp; <a href="docs/en/deploy.md">Deploy on a server</a>
  &nbsp; · &nbsp; <a href="docs/en/extensions.md">Build an extension</a>
</p>

[English](docs/en/index.md) · [简体中文](docs/zh/index.md) · [日本語](docs/ja/index.md) · [한국어](docs/ko/index.md) · [Español](docs/es/index.md) · [繁體中文](docs/zh-TW/index.md) · [Français](docs/fr/index.md) · [Русский](docs/ru/index.md)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/gateway-overview-dark.png">
  <img src="docs/assets/gateway-overview-light.png" alt="Wivre team workspace with recent requests, one failure and the client endpoint" width="100%">
</picture>

[Explore this example](docs/en/gateway.md) · Three requests to a simulated provider, two successes and 120 tokens.

## Choose a gateway

Connect a provider once, give each client a project key and follow requests across channels, retries and costs. Use the same workspace on a laptop, a phone or a server.

| Where | Get started |
|---|---|
| **Desktop** | [Windows x64, macOS universal, Linux x64](docs/en/install.md) · Launch a local gateway or connect to an HTTPS server. |
| **Android** | [Choose an APK](android/README.md) · Run on the device or manage a remote gateway. |
| **Terminal** | [CLI for Linux, macOS and Windows](docs/en/cli.md) · Start the service or query an existing gateway from a script. |
| **Server** | [Docker Compose](deploy/compose.yaml) · [PostgreSQL](docker-compose.yml) · [Kubernetes](deploy/helm/) · [systemd](deploy/VPS-LOOPBACK.md) |

**Beta 27** · [Packages and SHA-256](https://github.com/tinelese/wivre/releases) · [Changes](CHANGELOG.md) · [Verification](WIVRE-STATUS.md)

Desktop and CLI packages have no production publisher signature. Android test builds use a debug certificate. [Back up before upgrading](docs/en/operations.md). Opening an earlier Wivre database can upgrade it. Use an empty profile for a new installation. Wivre rejects AxonHub databases.

## Run locally

Extract the [CLI archive](https://github.com/tinelese/wivre/releases) for your platform. In a new, private directory, with `wivre` on `PATH`, run

```sh
wivre init
wivre config validate
wivre serve
```

Open <http://127.0.0.1:8090/> and create the owner. For Docker, save [compose.yaml](deploy/compose.yaml) in its own directory and run `docker compose up -d --wait` there. Both examples use port 8090. The [GHCR image](https://github.com/tinelese/wivre/pkgs/container/wivre) supports Linux on x64 and ARM64. [Offline deployment](docs/en/deploy.md#offline-installation) uses the same image from the release archives.

### Send one request

1. Under **Providers**, connect an account, select a model and enable the channel.
2. Create a project key under **API Keys**. Keep the provider credential in the gateway.
3. In a second terminal, set `WIVRE_API_KEY` to that project key and replace `MODEL_ID` with an ID from `wivre models`. A real prompt may incur charges.

```sh
wivre models
wivre ask --model MODEL_ID
wivre usage --json
```

Use **Connect a client** to copy your endpoint. [Codex, Claude Code, OpenAI and Gemini](docs/en/clients.md) use different URL conventions. Keep any deployment prefix.

## Learn more

| Work with Wivre | Reference |
|---|---|
| Operate a gateway | [Routing and pricing](docs/en/gateway.md) · [Storage](STORAGE.md) · [Recovery](RECOVERY.md) |
| Extend a provider | [First package](docs/en/extensions.md) · [Quota queries](docs/en/quota.md) · [Hooks and pages](docs/en/sdk.md) · [Signing](docs/en/publishing.md) |
| Integrate a client | [API routes](docs/en/reference.md) · [Detailed guides](docs/en/advanced.md) |
| Contribute | [Source guide](docs/en/development.md) · [Build](BUILDING.md) · [Issues](https://github.com/tinelese/wivre/issues/new/choose) · [Private security reports](SECURITY.md) |

## Credits and licensing

Wivre is maintained independently from a [documented AxonHub snapshot](MODIFICATIONS.md). See [NOTICE](NOTICE) for original credits and licensing by component, including the [main license](LICENSE), [LLM module](llm/LICENSE) and [frontend notices](frontend/THIRD-PARTY-NOTICES.md).
