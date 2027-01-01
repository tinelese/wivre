**[Wivre](../../README.md)**  /  [v1.0.0-beta29](https://github.com/tinelese/wivre/actions/workflows/hosted.yml)

**English** · [简体中文](../zh/index.md) · [日本語](../ja/index.md) · [한국어](../ko/index.md) · [Español](../es/index.md) · [繁體中文](../zh-TW/index.md) · [Français](../fr/index.md) · [Русский](../ru/index.md)

# Wivre guide

Beta 29 is a preview build. The public downloads, Docker examples and server install commands use Beta 28 until the next release. The new controls below require Beta 29.

Wivre connects your AI tools to the providers you choose. Set up a provider once, issue a separate key to each client and follow a request from its first attempt to its recorded cost.

## Choose where to run the gateway

| I want to… | Start here |
|---|---|
| Run locally or manage an existing HTTPS gateway | [Desktop and Android](install.md) |
| Run a service and use it from scripts | [Command line](cli.md) |
| Keep a gateway online on a server | [Docker and Kubernetes](deploy.md) |

**Upgrading an existing installation?** Take a consistent backup first. See [Backup and recovery](operations.md) before opening your database with a new version.

## Send the first request

1. In **Providers**, add a provider and select the authentication method it supports. Choose a model available to your account, save the channel and enable it. A test can incur charges.

2. Switch to the intended project. Create a project key in **API Keys** and keep the provider’s credential in the channel. Open **Connect a client** on the overview to copy the correct address.

3. Use the client to send a short prompt. In **Requests**, check the selected channel, response and timings. Open **Gateway usage** to reconcile tokens and cost.

## Explore the gateway

[Connect a client](clients.md) · [Channels, routing and usage](gateway.md) · [Backup and recovery](operations.md) · [API reference](reference.md)

## Develop extensions

[Build an extension](extensions.md) · [Hooks, pages and permissions](sdk.md) · [Query provider quotas](quota.md) · [Sign and distribute extensions](publishing.md) · [Contributing to Wivre](development.md)

The console supports English, Simplified Chinese, Korean, Japanese, Spanish, Russian and French. The screenshots use sample data.

---

[Desktop and Android](install.md) →
