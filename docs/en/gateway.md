**[Wivre](../../README.md)**  /  [Wivre guide](index.md)  /  05

**English** · [简体中文](../zh/gateway.md) · [日本語](../ja/gateway.md) · [한국어](../ko/gateway.md) · [Español](../es/gateway.md) · [繁體中文](../zh-TW/gateway.md) · [Français](../fr/gateway.md) · [Русский](../ru/gateway.md)

# Channels, routing and usage

A **channel** holds the provider address, credentials and available models. A **project** gives clients their own access keys. If a model works in a channel test but fails in a client, compare the project, key permissions and model ID first.

## Set up or edit a channel

1. In **Providers**, create a channel. Browse provider APIs, gateways, account sign-ins and available plugin presets, or search by name, alias or domain. For New API or Sub2API, choose **Custom gateway** and enter its base URL. **API Format** controls the wire protocol. Use the matching account option for OAuth. Import `auth.json` only from your own trusted Codex installation.

| | OAuth |
|---|---|
| OpenAI | Codex OAuth |
| Anthropic | Claude Code OAuth |
| Google | Gemini OAuth |
| xAI | Grok OAuth |

When editing or copying a channel, open the provider menu in the upper left to search and switch in place. Esc closes it without losing your draft. Authorized accounts keep their provider.

[First channel · desktop](../assets/channel-first-1440.png) · [Phone](../assets/channel-first-320.png)

[Provider directory · desktop](../assets/zh-editor-directory-1320.png) · [Directory · phone](../assets/zh-editor-directory-390.png) · [Custom gateway](../assets/zh-editor-gateway.png)

Provider menu · [Desktop](../assets/zh-editor-providers-1320.png) · [Phone](../assets/zh-editor-providers-390.png)

2. Check the destination before fetching models. Existing keys stay masked and new keys are appended, one per line. You can undo a removal before saving. Replacing the entire set requires confirmation. Enter fresh credentials if the destination changes. On **Connect**, choose direct, environment or custom proxy before fetching models. The preview uses the current draft. A changed proxy for a plain HTTP service requires a fresh key or HTTPS.

3. You can paste multiple model IDs separated by commas or line breaks. Confirm the selected models. Change routing, transport or retries only if needed. Save and inspect the first request. The attempt list shows which channel and upstream model actually handled it. **Sync Now** updates the saved model list immediately, even if you later cancel the edit.

4. Set tier, weight, session affinity and limits in **Routing & limits**. Use **Model rules** for aliases and conversions. Choose WebSocket for compatible Responses channels in **Connect**. Set timeouts under **Network & retries**. Under **Verify**, choose **Save and open checks** to save a new channel disabled. Select each test yourself. Enable the channel when it is ready.

[Routing and limits](../assets/editor-flow-routing.png) · [Model rules](../assets/editor-flow-models.png) · [Verify](../assets/editor-flow-checks.png)

## Import channels

Open **Channels → Bulk import**. On a phone, use the shortcut below the first-channel choices or open **More**. The plain `.wivchannels` template holds settings only. For CSV, separate model IDs with `|`. Leave the key column empty if the file will be shared.

In a browser, download the template, then choose a UTF-8 file or paste the data. In the Android app, copy the template and paste the completed text. Each import accepts up to 1,000 channels and 5 MiB.

For credentials, choose an encrypted `.wivchannels` file and enter its separate transfer code. The owner must use HTTPS or localhost. The preview groups channels by status and hides API keys and OAuth tokens. Check every destination before confirming. Only approve activation when the enabled group should receive traffic immediately.

Encrypted imports preserve enabled, disabled and archived states. A name conflict, including an archived name, stops the whole file. Plain imports preserve archives and create all other channels disabled. After an interruption, check the list before retrying. Keep the original backup private. If both gateways refresh the same OAuth session, sign in again on the target if required.

[Import preview](../assets/channel-import.png) · [Encrypted import by status](../assets/channel-transfer.png)

## Reading the channel list

Use the column menu to show or reorder fields. Double-click a weight or remark to edit it, or use the pencil. If another administrator has changed the channel, reload it before saving.

If every channel is archived, **View archived channels** opens that filter without enabling any channel.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="../assets/showcase-en-channels-dark.png">
    <img src="../assets/showcase-en-channels-light.png" alt="Four channels with distinct tiers, weights, protocols and tool indicators." width="100%">
  </picture>
</p>

**Run a check** · With permission to read and edit channels, you can check a saved channel while it is disabled or enabled. Archived channels are excluded. Only one check can run per channel at a time. Closing the panel lets it continue in the same browser tab. Reopen it for results or explicitly cancel. Keep the tab open. Requests already sent may incur charges.

**Protocols and tools** · In the channel list, editor or **Endpoints**, choose a model and scope. The default covers four common tools. Run an individual check, check the three HTTP protocols or combine tools and protocols. Details lists all configured endpoints and overrides. Viewing results or changing scope sends no probes. Check the request limit before starting. Add successful HTTP 2xx protocols and verified tools to the endpoint draft, then save. Video requires a separate confirmation. Acceptance only means the provider queued the 4-second 1280×720 job. You may be charged even if you close the panel.

**Key concurrency** · Pick a saved key and a text model. Send one batch of 1–10 short requests (default 5) with no automatic retries. Compare successes, peak requests in flight and peak requests waiting for the first byte. Queuing can hide the upstream limit. HTTP 429 alone cannot establish it. A provider declaration may fill an empty limit for one usable key. Review any suggestion before saving it for the entire channel.

**Check charge** · Keep the key idle and choose the billing source. One short model call may incur a charge. New API matches the request ID and model in the log. Sub2API estimates the difference only when one new request matches the token counts and the difference settles. Missing or ambiguous evidence leaves the charge unknown. One charge cannot establish separate input and output rates.

In the channel menu, open **Model Price → Automatic links → Get provider prices** for one model or the filtered list. Wivre checks the saved channel’s New API public prices or Sub2API model plaza on demand. If the catalog is off or omits a model, the provider’s model list may supply a quote. Only an exact ID with both USD input and output rates can fill a blank draft. Custom rates remain unchanged.

When prices differ, select the key’s billing group and get its prices again. Time-based, tiered or still conflicting offers stay blank. If there is no quote, choose a library reference or enter your verified price. Check private discounts, the exchange rate for one US dollar and the rates per million tokens before saving.

[Tool check](../assets/channel-tool-observations.png) · [Concurrency suggestion](../assets/probe-concurrency.png) · [Model prices](../assets/probe-prices.png)

[Tool checks on a phone](../assets/channel-tools-320.png) · [Model plaza unavailable](../assets/probe-plaza-disabled.png)

[Single-request charge](../assets/probe-charge.png) · [Group prices](../assets/price-groups-ambiguous.png) · [Concurrency on a phone](../assets/probe-concurrency-320.png) · [Charge on a phone](../assets/probe-charge-320.png)

## How Wivre picks a channel

On the channel list, open **Channel tools → System load balancing**. On a phone, start in **More**. The dialog shows the default strategy and whether to reuse the previous channel. If you can edit system settings, save your changes there. Cancelling leaves the settings unchanged. Your list filters and page stay in place.

[Load balancing · desktop](../assets/channel-routing-1440.png) · [Load balancing · phone](../assets/channel-routing-320.png)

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
