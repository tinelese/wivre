**[Wivre](../../README.md)**  /  [Wivre guide](index.md)  /  08

**English** · [简体中文](../zh/sdk.md) · [日本語](../ja/sdk.md) · [한국어](../ko/sdk.md) · [Español](../es/sdk.md) · [繁體中文](../zh-TW/sdk.md) · [Français](../fr/sdk.md) · [Русский](../ru/sdk.md)

# Hooks, pages and permissions

Choose the narrowest extension point that does the job. For a provider preset or a balance query, a manifest alone is enough. For request logic, put named exports in `plugin.js` beside `manifest.json`.

## Rewrite a chat request

In [Temperature Cap](../../plugins/examples/temperature-cap/manifest.json), `hooks.request.enabled` is `true` and `requestTypes` contains `chat`. The script **sets** the temperature to the configured value on every matching request, even when the original value was lower.

```js
export function onRequest(ctx, req) {
  const configured = ctx.config && ctx.config.maxTemperature;
  return { ...req, temperature: temperatureOf(configured) };
}

function temperatureOf(value) {
  if (typeof value !== "number" || !isFinite(value)) {
    return 0.2;
  }
  return value;
}
```

From the source root, check the sample below. With just the CLI archive, put the [manifest](../../plugins/examples/temperature-cap/manifest.json) and script in one folder and use that path instead. Enable the package on a test gateway with pass-through off and no channel overrides. A chat request with `temperature: 0.1` should reach a mock provider as `0.2`.

```sh
wivre-plugin test ./plugins/examples/temperature-cap
```

**`onRequest`** runs once before routing. A returned object replaces the public request. An array applies an RFC 6902 patch. Returning `undefined` discards in-place edits. Preserve `stream`. Use `ctx.reject` with 400, 403 or 429 and a message to stop a request deliberately.

**`onAttempt`** receives the outbound JSON object on each matching attempt, after pass-through and before channel overrides. Match `hooks.attempt.apiFormats` to the target protocol. Preserve `model` and `stream`. A retry starts with a fresh body.

## Data and permissions

[Event Log](../../plugins/examples/event-log/) listens for `request.completed` via `onEvent`. Events omit request and response bodies and arrive at most once. Keep request-local data in `ctx.state` and persistent values in `ctx.kv`. Use [scheduled tasks](../../plugins/examples/model-catalog-check/) for periodic work.

[Notes](../../plugins/examples/notes/) loads `../../_wivre/bridge.js` from `ui/notes/index.html`. Keep paths relative. Call `await window.wivre.ready()` once. Page GraphQL requires both the user’s and the extension’s grants. Only allow the exact HTTPS targets needed for `network`. Prefer managed tables. The `sql` grant exposes every privilege of the gateway’s database account.

## Limits and failures

`.wivplug` ≤ 5 MiB, 200 entries, 20 MiB unpacked. Root `plugin.js` ≤ 1 MiB. Each hook above has 10 s. A script error or timeout retains the previous request or drops the event. If no VM is available for a request or attempt hook, the gateway returns 429 `plugin_overloaded`. Server middleware shares a separate 25 ms budget.

[API · English](../en/development/plugins.md) · [API · 简体中文](../zh/development/plugins.md)

---

← [Build an extension](extensions.md)　 · 　[Query provider quotas](quota.md) →
