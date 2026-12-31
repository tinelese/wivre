**[Wivre](../../README.md)**  /  [Wivre guide](index.md)  /  05

**English** · [简体中文](../zh/gateway.md) · [日本語](../ja/gateway.md) · [한국어](../ko/gateway.md) · [Español](../es/gateway.md) · [繁體中文](../zh-TW/gateway.md) · [Français](../fr/gateway.md) · [Русский](../ru/gateway.md)

# Channels, routing and usage

A **channel** holds the provider address, credentials and available models. A **project** gives clients their own access keys. If a model works in a channel test but fails in a client, compare the project, key permissions and model ID first.

## Set up or edit a channel

1. Start in **Providers**. Pick a provider and sign in with an available method. **API Format** controls the wire protocol. Use the matching account option for OAuth. Import `auth.json` only from your own trusted Codex installation.

| | OAuth |
|---|---|
| OpenAI | Codex OAuth |
| Anthropic | Claude Code OAuth |
| Google | Gemini OAuth |
| xAI | Grok OAuth |

2. Check the base URL before fetching models. On the same service, leave the replacement field blank to retain saved keys. If the destination changes, supply credentials for the new destination. Enter multiple keys one per line.

3. Confirm the selected models. Change routing, transport or retries only if needed. Save and inspect the first request. The attempt list shows which channel and upstream model actually handled it. **Sync Now** updates the saved model list immediately, even if you later cancel the edit.

## Read the numbers

In the example, three requests ended with two successes and one failure. Only the two successful requests reported usage, 60 tokens each. That gives **3 requests, 66.7% success, 2 usage records and 120 tokens**. A request can involve several upstream attempts.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../assets/gateway-usage-dark.png">
  <img src="../assets/gateway-usage-light.png" alt="Gateway usage. Two of three requests succeeded. Two unpriced usage records total 120 tokens." width="100%">
</picture>

The screenshot uses the default range. Totals and rankings cover all time. The chart shows the last 30 days. Select a date range before comparing them.

**Gateway usage** · Compare channels, models, API keys, users, project members or performance within the same date range. Select the whole metric to change the trend. Request counts use the start time. Usage follows the recording time. Check the displayed time zone near midnight.

**Model Price** · An explicit channel rate wins, including zero. Wivre then looks in the model library and bundled estimates. When only some records have prices, the amount is a subtotal. A missing price means the cost is unknown. Compare it with the provider’s invoice.

**Provider quotas** show the upstream account’s remaining allowance when the provider supports queries. This is separate from a project key’s spending limit. To add a provider, see [Query provider quotas](quota.md).

**Navigation & workspace** · Personal and team views share data and permissions. Each keeps its own shortcuts. Use **All features** to find a destination before pinning it to the sidebar or toolbar.

---

← [Connect a client](clients.md)　 · 　[Backup and recovery](operations.md) →
