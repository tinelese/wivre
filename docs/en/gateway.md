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

2. Search by provider name, then check the base URL before fetching models. Existing keys stay masked and new keys are appended, one per line. You can undo a removal before saving. Replacing the entire set requires confirmation. Enter fresh credentials if the destination changes.

3. Confirm the selected models. Change routing, transport or retries only if needed. Save and inspect the first request. The attempt list shows which channel and upstream model actually handled it. **Sync Now** updates the saved model list immediately, even if you later cancel the edit.

## Reading the channel list

Use the column menu to show or reorder fields. Double-click a weight or remark to edit it, or use the pencil. If another administrator has changed the channel, reload it before saving.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="../assets/showcase-en-channels-dark.png">
    <img src="../assets/showcase-en-channels-light.png" alt="Four channels with distinct tiers, weights, protocols and tool indicators." width="100%">
  </picture>
</p>

**Endpoints** lists protocols. **Check protocols** sends real requests that may incur charges. Only successful HTTP 2xx results qualify for the draft. Review the changes before saving.

**Standalone tools** tracks search, Alpha Search, image generation and image editing separately. Wivre checks the latest matching call from the last seven days after the last channel update. It sends no test prompts. An unverified tool may still work. A failed call describes that attempt alone. Tools inside a chat do not count.

## How Wivre picks a channel

Wivre checks access, model compatibility, capabilities and quota first. Among equally available channels it tries **Preferred**, **Standard** and **Fallback**, in that order. Reuse stays in the highest available tier. Otherwise, lower association priority numbers go first. A weight cannot move a channel into a higher tier.

For channels tied on tier and priority, **Adaptive** combines performance and weight, treating 0 as the default 100. **Failover** and **Model circuit breaker** prefer higher weights, with 0 last. The latter isolates failures per channel and model. **Round robin** rotates by channel ID regardless of weight. Disable a channel to stop using it.

The API key’s explicit policy takes precedence over the mapped model’s policy, followed by the system default. Retry limits control how often Wivre can try again or switch channels.

**Quota reserve** uses consumption thresholds. With an 80% five-hour limit, Wivre pauses covered requests once reported usage reaches 80%. Codex and Claude Code OAuth accounts can also use a seven-day window. Wivre checks each configured window before dispatch. A reached threshold or an unverifiable window blocks the affected route. Allowed tools, concurrent requests and delayed usage reports can consume part of the remaining 20%.

## Read the numbers

In the example, three requests ended with two successes and one failure. Only the two successful requests reported usage, 60 tokens each. That gives **3 requests, 66.7% success, 2 usage records and 120 tokens**. A request can involve several upstream attempts.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="../assets/showcase-en-usage-dark.png">
    <img src="../assets/showcase-en-usage-light.png" alt="Two models used 60 tokens each. Only one usage record has a price." width="100%">
  </picture>
</p>

The totals, trend and rankings start with the same 30 days. Expand the request count for a status breakdown. Select usage records, tokens or known cost to change the measure in the current view. You can switch between the trend and rankings by channel, model, API key or system user without losing the filters.

**Gateway usage** counts requests by start time and usage by recording time. Check the displayed time zone near midnight. Project members open in their own panel. Performance and the separate period comparisons are labeled with their scope.

**Model Price** · An explicit channel rate wins, including zero. Wivre then looks in the model library and bundled estimates. When only some records have prices, the amount is a subtotal. A missing price means the cost is unknown. Compare it with the provider’s invoice.

**Provider quotas** show the upstream account’s remaining allowance when the provider supports queries. This is separate from a project key’s spending limit. To add a provider, see [Query provider quotas](quota.md).

**Navigation & workspace** · Personal and team views share data and permissions. Each keeps its own shortcuts. Use **All features** to find a destination before pinning it to the sidebar or toolbar.

---

← [Connect a client](clients.md)　 · 　[Backup and recovery](operations.md) →
