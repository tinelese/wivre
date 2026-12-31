[Wivre guide](../index.md) · [Detailed references](../advanced.md) · [简体中文](../../zh/getting-started/quick-start.md)

# First request

1. Choose [Desktop or Android](../install.md), the [CLI](../cli.md) or a [server deployment](../deploy.md). Use a fresh data directory or [back up an existing installation](../operations.md).
2. Open the console. On a new CLI server, visit `http://127.0.0.1:8090/` and create the owner. For the desktop gateway, use the tray menu to open the local workspace.
3. Under **Providers**, add a [channel](../gateway.md), authenticate and select a supported model. Supply a provider credential only to the intended upstream.
4. Select the project and create a project key. Open **Connect a client** and copy the gateway URL. [Configure the client](../clients.md), list models, then send one short message. A real request can incur charges.
5. Check **Requests** for the selected model, channel, latency and attempts. Review **Gateway usage** for tokens, known costs and missing prices.

[Frequently asked questions](../faq/faq.md) · [Request flow](request-processing.md)
