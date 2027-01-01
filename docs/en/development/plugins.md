# Wivre extension API

See [Build an extension](../extensions.md) for a first package, [Provider quotas](../quota.md) for balance queries and [Publishing](../publishing.md) for distribution. This reference covers `pluginApiVersion` 1. The owner reviews each package and its requested grants before enabling it.

## What a plugin can do

- **Events.** Export `onEvent` and list any of the supported events in `events`.
- **Request hooks.** `onRequest` runs once per request, before quota enforcement, model permission checks, model mapping, and routing. `onAttempt` receives the target protocol JSON body on each matching attempt, after protocol conversion, pass-through, and body adaptation, before channel overrides. A change from `onAttempt` applies only to that attempt.
- **Server middleware.** `server.middleware` handles gateway HTTP requests after API key authentication and before thread and trace resolution.
- **Pages and actions** use `ui.pages` for sidebar entries and `ui.actions` for toolbar dialogs. The [page SDK](#page-bridge-api) supports capability checks, theme and visibility updates, translated text, local exports and dialog dismissal.
- **Plugin storage** shares installation KV between `ctx.kv` and `window.wivre.kv`. Use [managed tables](#managed-tables) for structured data.
- **Scheduled tasks** can run background checks and set badges on page and toolbar entries.
- **Host-proxied fetch.** `ctx.fetch` in `plugin.js` and `axonhub.fetch` in a page send HTTP through the host. The URL must match a granted `network` rule.

`onRequest` may change `model`. The model permission check and model mapping that follow use the new model. Both request hooks leave `stream` equal to the input. `onAttempt` also leaves `model` equal to the input for that attempt.

Supported events:

| Event | When it is published |
| --- | --- |
| `channel.auto_enabled` | A channel is enabled again automatically |
| `channel.credential_disabled` | An upstream credential is disabled |
| `channel.credential_enabled` | An upstream credential is enabled |
| `channel.oauth_refresh_rejected` | The background OAuth refresh loop stops after a permanent rejection |
| `request.attempt_failed` | One upstream attempt fails |
| `request.failover` | Routing switches away from the current channel |
| `request.failed` | The request fails after its attempts |
| `request.completed` | The request succeeds |
| `api_key.quota_exceeded` | An API key exceeds its quota |

The event object uses camelCase. Credential events carry a fingerprint and a mask, never the credential text. Events do not include the request body or the response body. Delivery is at most once. A plugin does not receive an event it caused. `onEvent`'s return value is not applied; a throw or a timeout drops that delivery and does not retry it.

These four names belong to the existing webhook notifier and are rejected in `events`: `channel.auto_disabled`, `provider.quota.warning`, `provider.quota.exhausted`, `provider.quota.recovered`.

### Event payloads

`event` in `onEvent(ctx, event)` is a plain JS object. Every event has these fields:

| Field | Type and meaning |
| --- | --- |
| `id` | string, event UUID |
| `type` | string, one of the event names above |
| `severity` | string; current events use `info`, `warning`, or `error`, as listed below |
| `occurredAt` | string, UTC RFC 3339 timestamp |
| `subject` | object containing related entities; unavailable members are omitted, not set to `null` |
| `data` | object containing event-specific data; `{}` when there is none |
| `origin` | string; `""` for ordinary business events, `"plugin:<plugin id>"` for plugin-caused events |
| `depth` | number; `0` for ordinary business events, incremented for subsequent plugin-caused events |

The shapes of `subject` members are below. Every `id` here is numeric, and `model` is a string; these IDs are not GraphQL global IDs.

| Member | Shape |
| --- | --- |
| `channel` | `{ id, name, type, baseUrl, status }`; all fields except id are strings |
| `credential` | `{ fingerprint, masked }`, both strings; an ordinary key's fingerprint is the first 12 hex characters of its SHA-256 hash; both values are `"oauth"` for OAuth |
| `model` | Model name; omitted when unavailable |
| `apiKey` | `{ id, name }`, with a string name |
| `project` | `{ id }` |
| `request` | `{ id }` |

The subject column lists members that may be provided. A member can be absent when the request has not been persisted, there is no API key (for example, Playground), or no upstream credential was obtained. Check for a member before reading its fields.

| `type` | `severity` | `subject` members | `data` fields and types |
| --- | --- | --- | --- |
| `channel.auto_enabled` | `info` | `channel` | `{}` |
| `channel.credential_disabled` | `warning` | `channel`, `credential` | `errorCode: number`, `reason: string`, `expiresAt: string or null` (UTC RFC 3339; null means no expiry) |
| `channel.credential_enabled` | `info` | `channel`, `credential` | `trigger: "manual" or "expired"` |
| `channel.oauth_refresh_rejected` | `warning` | `channel` | `oauthError: "invalid_grant" \| "invalid_client" \| "unauthorized_client"` |
| `request.attempt_failed` | `warning` | `channel`, `credential`, `model`, `apiKey`, `project`, `request` | `attempt: number`, `statusCode: number`, `errorType: string`, `errorMessage: string` |
| `request.failover` | `warning` | `channel` (being left), `model`, `apiKey`, `project`, `request` | `toChannelId: number`, `toChannelName: string`, `attempt: number` (the attempt being left) |
| `request.failed` | `error` | `channel` (last channel), `model`, `apiKey`, `project`, `request` | `statusCode: number`, `errorType: string`, `errorMessage: string`, `attempts: number` |
| `request.completed` | `info` | `channel`, `model`, `apiKey`, `project`, `request` | `latencyMs: number`, `promptTokens: number`, `completionTokens: number`, `attempts: number`, `stream: boolean` |
| `api_key.quota_exceeded` | `warning` | `apiKey`, `project`, `model`, `request` | `profile: string` (quota profile name), `window: { start: string or null, end: string or null, endInclusive: boolean }` |

Each active refresh loop emits `channel.oauth_refresh_rejected` at most once. A restarted loop can emit it again. A bare HTTP 401, a transient failure or a refresh during a client request does not trigger this event. Publishing the event leaves the channel status unchanged.

`attempt` is the attempt number; `attempts` is the attempt count. An unavailable count is `0`. `statusCode` is `0` when no HTTP status is available; `errorType` is `""` when unavailable. Request error messages are truncated to 512 UTF-8 bytes. Token counts are `0` when usage is unavailable, which does not prove that no tokens were consumed. Quota window start/end values are UTC RFC 3339 timestamps; `null` means that side is unbounded, and endInclusive indicates whether the end boundary is included.

```js
export function onEvent(ctx, event) {
  if (event.type !== "request.failover") return;
  const channel = event.subject.channel;
  if (!channel) return;
  ctx.log.info("request failover", {
    eventId: event.id,
    fromChannelId: channel.id,
    toChannelId: event.data.toChannelId,
    attempt: event.data.attempt,
  });
}
```

## Closed capabilities

These names are rejected or absent. They have no author API in this version:

- Response hooks (`onResponse`, `onStreamChunk`)
- Dashboard slots
- Custom provider transports beyond the OpenAI and Anthropic preset protocols
- Project, API-key, or model scope on request hooks
- Builtin plugins
- `ctx.models`
- Standalone package signatures. The catalog signature covers package digests.
- Browser connections to external URLs

## Package layout

A `.wivplug` package uses the Wivre v1 container. It stores or compresses each file individually and checks a SHA-256 digest of the container contents. Signed catalogs bind the complete package digest to the publisher. The same source layout works for legacy `.axplugin` ZIPs.

```text
manifest.json
plugin.js          optional; required when events, hooks, or server.middleware are declared
ui/**              html, js, css, svg, png, woff2
```

A page-only plugin omits `plugin.js`. Page scripts run in the browser. They are not backend hooks.

`plugin.js` may import a relative path that stays inside the package, for example `import { failoverKey } from "./lib/key.js"`. The packer and the installer accept `manifest.json`, files under `ui/`, and the static import closure of `plugin.js`. `node:` specifiers and bare npm module names are rejected. Bundle npm dependencies into the package yourself. `eval` and dynamic code generation are disabled. A top-level `await` fails installation. Hook exports may be async.

## Packing

See the [Wivre plugin SDK](../../../plugins/README.md) for a signed catalog walkthrough. Run these commands at the repository root. Only load trusted packages.

```bash
go run ./cmd/wivre-plugin validate plugins/wivre/deepseek
go run ./cmd/wivre-plugin pack plugins/wivre/deepseek /tmp/deepseek.wivplug
```

For older hosts, `wivre-plugin pack-legacy DIRECTORY FILE.axplugin` creates a ZIP. Check the APIs your plugin uses separately. For [private offline transfer](../extensions.md), seal the package locally with `wivre-plugin seal INPUT.wivplug OUTPUT.wivplug PASSPHRASE-FILE`. Use `unseal` with the same argument order before installation or publication. Keep the passphrase file separate. Public catalogs use ordinary packages.

## manifest.json

An optional `providers` array declares 1 to 32 HTTPS presets with `id`, `name`, `protocol`, `baseURL` and `models`. Supported protocols are `openai` and `anthropic`. Only enabled presets are available to new channels. The user supplies credentials separately.

Fields use camelCase. A field that is not open is rejected at install and is not stored. That includes `hooks.response`, `hooks.streamChunk`, `ui.panels`, the permission name `fetch`, and any unknown field.

| Field | Required | Rule |
| --- | --- | --- |
| `schemaVersion` | yes | `1` |
| `id` | yes | `^[a-z0-9]+(\.[a-z0-9-]+)+$`, at most 64 characters. Immutable after install. `axonhub.webhook` is reserved |
| `name` | yes | Non-empty string |
| `version` | yes | Semantic version |
| `description` | no | String |
| `axonhubVersion` | yes | npm-style version range. Prefer `^1.0.0`. A prerelease suffix on the running Wivre version is removed before the check, so `v1.0.0-beta9` satisfies `^1.0.0` |
| `pluginApiVersion` | yes | `1` |
| `permissions` | no | Names from the list below. Omitted means `[]` |
| `network` | no | At most 32 rules. Omitted means `[]` |
| `tasks` | No | See scheduled tasks below |
| `events` | no | Names from the table above. A non-empty list requires `export function onEvent` |
| `hooks.request` | no | Object: enabled is required; true requires non-empty requestTypes and an onRequest export; false keeps configuration without running it |
| `hooks.attempt` | no | Object: enabled is required; true requires non-empty apiFormats and an onAttempt export; false keeps configuration without running it |
| `server.middleware` | no | Array of `{ "handler": "namedExport" }` objects, in execution order. Each handler must be a distinct function exported from `plugin.js` |
| `configSchema` | no | JSON Schema object, described below |
| `ui.pages` | no | Sidebar pages, described below |
| `ui.actions` | no | Global toolbar actions that open plugin dialogs |

Plugins can request `read_channels`, `read_requests`, `read_dashboard`, `read_api_keys`, `read_projects`, `read_settings`, `write_channels`, `webhook`, `tables` and `sql`. Outbound URLs go in `network`. The user scopes `read_plugins` and `write_plugins` belong to the signed-in account. KV requires no manifest permission.

A `network` entry is either an exact `https` URL or `{ "regex": "^https://api\\.example\\.com/v1/items/[0-9]+$" }`. An exact URL includes a path and no userinfo, query, or fragment, and it matches that path only. A regex is a full match, at most 256 characters, against the URL with query and fragment removed. The request may still carry a query. Redirects are not followed: statuses 301, 302, 303, 307, and 308 reject both `ctx.fetch` and `axonhub.fetch` Promises with `INVALID_STATE`.

`configSchema.type` is `object`. Each property is `string`, `integer`, `number`, `boolean`, or `array`, and may set `enum`, `minimum`, `maximum`, `default`, `title`, `description`, and `format: "secret"`. An `array` property must set `"items": {"type": "string"}` and holds a list of strings (for example `{"type": "array", "items": {"type": "string"}, "default": ["gpt-4o"]}`); it does not accept `enum` or `format`. The settings form shows it as a list with add and remove buttons. `configSchema.required` lists property names the plugin needs. A new install starts disabled; the owner can save partial config while it is disabled, but enabling it, saving config while it is enabled, or upgrading it while it is enabled fails until every required field has a value or a default (an empty string or an empty array counts as missing). Unknown fields are rejected. `ctx.config` is the saved object, including secret text. A field the owner has not saved is absent, so apply the schema default in the script. The settings form shows those defaults. GraphQL and the page receive `******` for a stored secret; sending that mask back leaves the stored value unchanged.

`ui.pages[]` requires `key`, `entry`, and `title`. `key` matches `^[a-z0-9][a-z0-9-]{0,31}$` and is unique in the plugin. `entry` is an existing `.html` file under `ui/`. `title` is a string, or a language map that includes a non-empty `en`. The sidebar prefers the current language, then `en`, then `key`.

### Query a provider balance

A preset can specify `providers[].quota` for an account endpoint the provider offers. Start with the [runnable manifest](../../../plugins/examples/quota-preset/manifest.json). Replace its example domain, path and response mappings with the provider’s documented values. This descriptor works with the generic `openai` and `anthropic` protocols, including OpenAI Responses. Built-in collectors use their own settings.

```json
{
  "path": "/v1/account/balance",
  "auth": "bearer",
  "unit": "credits",
  "remaining": "data.remaining",
  "used": "data.used",
  "limit": "data.limit",
  "resetAt": "data.reset_at"
}
```

1. Enable the plugin and a channel with the same protocol, HTTPS base URL and a matching active credential. A trailing slash is optional. In the provider quota settings or the optional toolbar menu, check the plugin, channel, account number and destination. The list requires a signed-in operator with `read_settings`, `read_channels` and `read_plugins`. Requesting a reading also requires `write_channels`. Refresh the list after changing the channel or replacing the plugin.
2. Each click asks the gateway to make a GET request. The absolute path replaces the path on the same HTTPS host and port. Query strings, fragments and redirects are disallowed. The timeout is eight seconds and the response limit is 64 KiB. The gateway keeps the credential and raw response out of the browser and the extension. Choose `bearer` (default), `x-api-key` or `oauth`. The last option uses an existing unexpired OAuth access token on a compatible channel. It does not initiate sign-in.
3. For the example above, `{"data":{"remaining":71.25,"used":28.75,"limit":100,"reset_at":"2030-01-01T00:00:00Z"}}` reports 71.25 credits remaining. Map only fields the provider returns. Use distinct dot-separated paths to numbers or decimal strings. If `remaining` is omitted, supply both `limit` and `used`. The gateway subtracts usage from the limit with a minimum of zero. An optional `resetAt` can contain an RFC 3339 timestamp, Unix seconds or null. Supported units are `USD`, `CNY`, `EUR`, `tokens`, `requests` and `credits`.
4. Failed requests and malformed responses appear as errors. A successful zero reading displays zero. Extension readings are for display only and leave routing unchanged.

## plugin.js

The host calls named exports only. `export default` is not scanned, and there is no register function. An enabled hook must be a function export. An exported function that the manifest does not declare is not called.

All entry points put ctx first: `onEvent(ctx, event)`, `onRequest(ctx, request)`, and `onAttempt(ctx, body)`.

onRequest matches RequestType and receives the unified request's public fields as a JS object with snake_case keys. The host preserves internal bookkeeping and non-public audio/image data outside replace/patch. onAttempt matches the actual outbound APIFormat of this attempt and receives the target protocol's JSON body object, not llm.Request, a string, or bytes. Multipart, binary, and non-object JSON bodies skip attempt hooks.

```json
{
  "hooks": {
    "request": { "enabled": true, "requestTypes": ["chat"] },
    "attempt": { "enabled": true, "apiFormats": ["openai/chat_completions"] }
  }
}
```

A declared hook requires enabled. When true, its matching list must be non-empty. When false, its scope may remain configured. Omitting the hook object means it is undeclared; an empty list never means “all,” and list contents do not determine enabled. Scope values must be exact members of the lists below; unknown values, duplicates, and wildcards are rejected. The installation's enabled remains the plugin-wide switch. The hooks match independently; retries rematch attempt hooks against the actual outbound format even if onRequest did not run.

`requestTypes`: `chat`, `embedding`, `rerank`, `image`, `video`, `compact`, `completion`, `speech`, `transcription`, `translation`, `moderation`, `alpha_search`, `systemone`, `decisions`.

`apiFormats`: `openai/chat_completions`, `openai/completions`, `openai/responses`, `openai/responses-ws`, `openai/responses_compact`, `openai/image_generation`, `openai/image_edit`, `openai/image_variation`, `openai/embeddings`, `openai/video`, `openai/audio_speech`, `openai/audio_transcriptions`, `openai/audio_translations`, `openai/moderations`, `openai/alpha_search`, `gemini/contents`, `anthropic/messages`, `aisdk/text`, `aisdk/datastream`, `gemini/embeddings`, `jina/rerank`, `jina/embeddings`, `typesafe/systemone`, `openai/decisions`, `ollama/chat`, `seedance/video`, `zenmux/video`, `modelscope/image_generation`.

`onRequest` receives the public JSON. The host removes `raw_request`, `request_type`, `api_format`, `transform_options`, `transformer_metadata`, and provider extensions. Read the request type and protocol from `ctx.request`. Bytes tagged `json:"-"` are absent, including image bytes, audio bytes, and the alpha search raw body. Text usually lives here:

| Type | Public fields |
| --- | --- |
| `chat` | `messages` |
| `embedding` | `embedding.input`. Strings are present; token arrays have no text |
| `rerank` | `rerank.query`, `rerank.documents` |
| `image` | `image.prompt` |
| `video` | `text` on `video.content` items whose `type` is `text` |
| `compact` | `compact.instructions`, `compact.input` |
| `completion` | `completion.prompt`, `completion.suffix` |
| `speech` | `speech.input`, `speech.instructions` |
| `transcription` | `transcription.prompt` |
| `translation` | `translation.prompt` |
| `moderation` | `moderation_request.input`: a string, an array of strings, or `text` on multimodal parts |
| `alpha_search` | The raw body is not in the public JSON |
| `systemone` | `systemone.state` |
| `decisions` | `decisions_request.input` |

The host resolves the outbound format once: the HTTP request’s APIFormat takes precedence, followed by the candidate format and the transformer default. Hook matching and ctx.attempt.apiFormat use that same result. A skipped format match produces a Debug log with the plugin, channel, format, and reason.

| Return or call | Result |
| --- | --- |
| JSON object | replace: replaces the whole public object; omitted fields are removed, not merged |
| Array | patch: an RFC 6902 JSON Patch operation list; an empty array succeeds without edits |
| undefined or no return | Keeps the pre-call object and ignores in-place edits |
| null, scalar, invalid return, throw, or timeout | Keeps the original, drops this call's state edits, and counts one failure |
| ctx.reject(400 / 403 / 429, message) | onRequest only; stops the request with a non-empty message; a business rejection, not a failure |

Patches support add/remove/replace/move/copy/test from [RFC 6902](https://www.rfc-editor.org/rfc/rfc6902). Paths use [RFC 6901 JSON Pointer](https://www.rfc-editor.org/rfc/rfc6901), such as `/messages/0/content` or `/messages/-` to append. Apply to the pre-call object: any failed operation or non-object final result rolls back the entire patch. Both replace and patch pass type and protected-field validation before the host commits the request and state. The next plugin sees the committed result.

onRequest may change model, followed by permission checks and mapping. For speech requests, onRequest must also preserve `speech.stream_format`, including whether it is omitted, because the host selects the response writer before hooks run. Neither hook may change streaming semantics; onAttempt must also preserve the selected model, including through deletion or root replacement. The host validates protocol-specific body and endpoint/WS controls. Protected-field violations discard the rewrite and state without counting a failure. Catching ctx.reject still rejects the request.

Protection rules are specific to the outbound APIFormat. For example, omitted stream means false for ordinary chat, but true for Ollama; type/generate are frame controls only for Responses WebSocket, and stream_format is protected for speech. A rejected rewrite increments protectedDrops once per call, shown on the plugin card and detail view. The host emits a Warn with plugin, hook, request ID, format, field names, and reason, without field values. Request edits and state are discarded; the consecutive-failure count is unchanged.

```js
export function onEvent(ctx, event) {
  ctx.log.info(event.type);
}

export function onRequest(ctx, request) {
  if (request.model === "blocked-model") ctx.reject(403, "model is disabled");
  return { ...request, temperature: 0.2 }; // replace
}

export function onAttempt(ctx, body) {
  return [{ op: "add", path: "/temperature", value: 0.2 }]; // patch
}
```

Plugins run in ascending priority; new installations default to 100. Each attempt regenerates its upstream request without retaining body edits from a previous attempt. Attempt hooks never write back to llm.Request or trigger whole-request deep copies. Private upload buffers remain host-owned and are retained when onRequest commits its public fields.

Pass-through can overwrite non-model edits from onRequest, recorded in overriddenByPassThrough and a warning. onAttempt runs after pass-through, so its replace/patch takes effect. Channel overrides run next and win on matching fields. Editing a pass-through body with attempt does not require disabling pass-through.

ctx.request uses camelCase: projectId, apiKeyId, model, requestType, and apiFormat, captured at middleware entry; Playground uses a null apiKeyId. ctx.attempt exists only on onAttempt and includes channel (id, name, type), the actual model, and outbound apiFormat, with no credentials. The body need not contain model; read ctx.attempt.model instead. This interface does not expose URL, method, HTTP header, or credential edits.

## Managed tables

Declare tables in `manifest.json` and request the `tables` permission. Wivre
creates the physical tables on enable and resolves their names from the current
installation. The same manifest ID resumes its existing data automatically after
reinstall. Uninstall retains managed table data by default. Select **Also
permanently delete managed table data** to clear it.

Physical names use the `axp_` prefix, for example `axp_42_daily_usage`.
Plugin code uses the declared name `daily_usage`. On MySQL and TiDB, table
migrations and purges require at least two primary database connections.

```json
{
  "permissions": ["tables"],
  "tables": {
    "daily_usage": {
      "columns": {
        "day": { "type": "string", "maxLength": 10 },
        "requests": { "type": "integer" }
      },
      "indexes": [{ "columns": ["day"], "unique": true }]
    }
  }
}
```

```js
const usage = ctx.tables.open("daily_usage")
usage.upsert({ conflict: ["day"], row: { day: "2026-11-23", requests: 42 } })
const page = usage.list({
  where: [{ column: "day", op: "gte", value: "2026-11-01" }],
  orderBy: [{ column: "day", direction: "desc" }],
  first: 30
})
```

- Each row has a host-assigned integer `id`. Use `insert(row)`, `get(id)`,
  `update(id, patch)`, `delete(id)` or `upsert({ conflict, row })`. Upsert's
  conflict columns must match a declared unique index in order. Get and update
  return `null` for missing rows, and delete returns a boolean.
- `list({ where, orderBy, first, after })` returns `{ rows, nextCursor }`. Pass
  the cursor back with the same filters and ordering. Filters are combined with
  AND and support `eq`, `lt`, `lte`, `gt`, `gte`. Ordering uses non-nullable
  columns and adds the primary key to break ties. Pages default to 50 rows and
  allow up to 100.
- Column types are `string`, `text`, `integer`, `number` and `boolean`.
  Strings require `maxLength`. Columns are required unless declared `nullable`.
  Integers outside JavaScript's safe range use decimal strings. An upgrade can
  add tables, nullable columns and ordinary indexes. Unique indexes can be
  declared on new tables.
- Tables are accessible with `tables` alone. Raw `sql` keeps its existing
  full-database access. The managed API bounds argument size, result size, write
  rate and execution time.

Plugin pages can open the same managed table with `window.axonhub.tables.open("daily_usage")`.
Method names, arguments, and result values match `ctx.tables`, with each page operation returning a Promise.
The plugin must have the `tables` grant, and the caller must be an Owner or have `write_plugins`.
See the [to-do list example](../../../plugins/examples/table-todos/README.md) for the page flow.

## Scheduled tasks and dynamic SQL

A manifest can declare scheduled tasks and the `sql` permission. This example shows the two fields and their JavaScript entry point.

```json
{
  "permissions": ["sql"],
  "tasks": {
    "daily-count": {
      "schedule": { "cron": "0 2 * * *", "timezone": "Asia/Shanghai" }
    }
  }
}
```

```js
export function onTask(ctx, run) {
  if (run.key !== "daily-count") return;
  const end = run.scheduledAt ?? new Date().toISOString();
  const start = new Date(Date.parse(end) - 86_400_000).toISOString();
  const placeholder = ctx.sql.dialect === "postgres" ? "$1" : "?";
  const { rows } = ctx.sql.query(
    "SELECT COUNT(*) AS total FROM requests WHERE created_at >= " + placeholder,
    [start]
  );
  ctx.log.info("Request count", { total: rows[0][0] });
}
```

### Scheduled tasks

A plugin can declare up to 16 tasks, keyed by task ID. Each `schedule` requires a five-field `cron` expression and accepts an optional IANA `timezone` (UTC by default). The host calls `onTask(ctx, { key, runId, trigger, scheduledAt })`. The trigger is `scheduled` or `manual`. Manual runs receive `null` for `scheduledAt`.

The plugin details show the next trigger and the last 20 runs. Owners can pause automatic triggers, change the schedule, and run a task on demand. Instances share the database claim record. The scheduler claims a slot at most once and skips missed minutes or ticks while an earlier run is active. A task has a 30-second deadline. A running task can finish across upgrades while it remains declared and the plugin stays active. Disabling the plugin or removing the task cancels its run. Unfinished runs show an unknown outcome after the instance exits and its lease expires.

Upgrade every replica before installing a plugin that declares `tasks`.

### GraphQL and navigation badges in scheduled tasks

`ctx.graphql(query, variables?, { operationName }?)` returns the GraphQL response with `data` and `errors`. It supports queries and mutations under the installation's existing grants. A manual trigger uses the same installation identity as a scheduled trigger. Operations that require a signed-in user still require one.

For catalog comparisons, `channels` exposes `supportedModels`, and `models` exposes `catalogAliases` and `catalogPrices`. `modelCatalogOffers(providers, first, after, refresh)` reads the site's configured catalog with the `read_channels` grant. Use `refresh: true` on the first page to fetch the upstream catalog. Continue with `nextCursor` and omit `refresh` on subsequent pages. Cursors remain valid across refreshes and replicas that serve the same catalog source and content. Restart pagination when either changes. Check `source` to distinguish `upstream` from `fallback`.

`ctx.ui.setBadge(target, badge)` sets a badge on the installation's own declared page or top-bar action. A badge accepts a positive `count`, `dot: true`, and an optional `tone` of `accent`, `warning`, or `danger`. Use `null` to clear it. The badge is stored when the call succeeds, and the host refreshes badges even while the plugin page is closed.

```js
export function onTask(ctx) {
  const result = ctx.graphql("{ channels(first: 10) { totalCount } }");
  if (result.errors?.length) throw new Error(result.errors[0].message);
  const count = result.data.channels.totalCount;
  ctx.ui.setBadge({ type: "action", key: "report" }, count ? { count } : null);
}
```

Use `type: "page"` and the page key to display a badge in the sidebar. The top bar displays badges on actions and highlights the overflow menu when a badged action is inside it.

### Dynamic SQL

An Owner can grant `sql` to give `plugin.js` **all SQL privileges of the Wivre primary database account**, including reads, writes, and DDL. This includes access to credentials and metadata visible to that account. Owner access is required to configure a plugin with this grant. The host checks the current activation status and grant before each call.

`ctx.sql.query(statement, params?)` returns `{ columns, rows }`, with rows represented by arrays in column order. `ctx.sql.exec(statement, params?)` returns `{ rowsAffected }`. Both methods use the same grant and accept SQL generated at runtime. Bound values can be numbers, strings, booleans, or null. Integers beyond JavaScript’s safe range are decimal strings, and binary values are Base64 strings.

Use the database dialect and its native placeholders. Calls have a 10-second deadline, and query results are limited to 1,000 rows and 1 MiB. Each call obtains its own connection. Complete any transaction within one call.

## Server middleware

```json
{
  "server": {
    "middleware": [{ "handler": "resolveSessionTrace" }]
  }
}
```

```js
export function resolveSessionTrace(ctx, request) {
  const sessionId = request.headers["x-deepseek-harness-session-id"]?.[0]?.trim()
  if (sessionId) return { context: { axonhub: { traceId: sessionId } } }
}
```

Enabled handlers run in plugin priority order, then in manifest order within each plugin. The same gateway entry point covers OpenAI, Anthropic, Gemini, Codex, and WebSocket handshakes. Each handler receives `handler(ctx, request)`. The request snapshot contains `method`, `path`, `headers` (lowercase keys and string arrays), and `projectId` and `apiKeyId` (numbers or `null`). The path excludes the query. The host filters credential headers and leaves the body for the API handler.

Return `undefined` to continue, or an object with either of these fields:

- `headers` accepts `set` (header names to non-empty string arrays) and `remove` (an array of names). Names are case-insensitive. The host applies removals before replacements and protects credential, forwarding, and transport headers. Later handlers see the updated values.
- `context` maps namespaces to JSON objects. Write arbitrary JSON fields under your plugin ID, or supply `threadId` and `traceId` candidates under `axonhub`. IDs are trimmed, limited to 255 bytes, and cannot contain control characters. Your namespace merges by field, with later writes replacing the entire field. The host keeps the first non-empty candidate for each ID. Thread and trace resolution prefer explicit headers, and trace resolution also checks built-in client detection before the candidate. Later server handlers and LLM hooks can read the committed metadata through `ctx.requestContext` when present.

The host validates each result before applying it. Each result and the accumulated context have a 64 KiB limit. All handlers share a 25 ms budget, including VM acquisition. A throw, a rejected promise, an invalid result, or a timeout discards that handler's changes. When the budget expires, the request proceeds with the changes already applied. Call `ctx.reject(status, message)` with 400, 403, or 429 to terminate the request with a gateway JSON error. Handler-local `ctx.state` is discarded when the handler returns. Use the returned `context` to pass data to later hooks.

The running handler list is refreshed after plugin writes commit. A request that has acquired a plugin snapshot finishes this stage on that snapshot, including when the plugin is upgraded or disabled during execution.

## ctx

Use the `ctx` argument of the current call. Saving `ctx` or its methods on a module binding does not make them work on a later call.

| Member | Where it works |
| --- | --- |
| `ctx.config` | Saved config for this plugin. Read-only |
| `ctx.log.info` / `warn` / `error` | Plugin log. The second argument is a JSON object. Leave secrets and full request bodies out |
| `ctx.kv.get` / `set` / `delete` / `list` | Installation KV holds UTF-8 strings up to 256 KiB. A namespace or key matches `^[A-Za-z0-9_.:-]{1,128}$`. The namespace defaults to `default`. Missing and expired keys return `null`. Set `ttlSeconds` to 0 or omit it for no expiry. The maximum is 90 days. Upgrades keep the rows. A fresh install after deletion starts empty |
| `ctx.tables.open(name)` | Managed tables declared by this plugin, subject to the `tables` grant |
| `ctx.graphql` and `ctx.ui.setBadge` | Scheduled tasks only, using the plugin installation's permissions |
| `ctx.fetch(url, init)` | Host-proxied HTTPS. Returns a promise of `{ status, headers, body }`. Ordinary non-2xx responses resolve; the script reads `status`. Redirect statuses 301/302/303/307/308 reject with `INVALID_STATE` and are not followed. There is no global `fetch` |
| `ctx.request` | Request metadata, above |
| `ctx.requestContext` | Committed server middleware metadata, when present |
| `ctx.attempt` | `onAttempt` only |
| `ctx.state` | JSON object for this request and plugin. `onRequest` and `onAttempt` share committed state, including across VMs |
| `ctx.reject(status, message)` | `onRequest` and server middleware |

`ctx.state` starts as `{}`. The LLM request and attempt hooks commit it when the hook returns successfully, including `undefined`. A throw, a timeout, an illegal return, or `ctx.reject` drops this call's state edits. A KV write stays written.

The following APIs are exclusive to `onEvent`.

- `ctx.counter.add(key, windowSeconds)` increments by one and returns the window count. `ctx.counter.get` reads it. The same plugin, key, and window are one counter. With a memory cache the count is per instance; with Redis the instances share it.
- `ctx.webhook.send(targetName, payload)` sends to an existing webhook target name. It does not take a URL. This requires the `webhook` grant. A string `payload.message` fills the template message.
- `ctx.axonhub.channels.get(id)` returns `{ id, name, type, baseUrl, status }` or `null`. `channels.list({ limit, afterId })` returns `{ items, nextAfterId }` in ascending ID order. Omit `afterId` for the first page and stop at `nextAfterId: null`. The limit defaults to 100 and accepts 1–100. Both methods require `read_channels`.
- `ctx.axonhub.requests.get(id)` requires `read_requests` and returns `{ id, projectId, apiKeyId, channelId, model, apiFormat, status, createdAt }` or `null`. The API key and channel IDs can be null. Bodies are excluded.
- `ctx.axonhub.channels.enable(id, options?)` and `disable(id, options?)` change channel status. `enableCredential(id, fingerprint, options?)` and `disableCredential(id, fingerprint, options?)` use a unique event fingerprint. The special `oauth` fingerprint is unsupported. These four methods require `write_channels`. Use `options.reason` for an audit note without sensitive data. Credential disable also accepts a future RFC 3339 `options.expiresAt`.

Module-level variables survive VM reuse, and a VM can also be discarded after a timeout. Use them for constants and caches you can rebuild. Per-request data goes in `ctx.state`. Data that must survive a restart goes in `ctx.kv`.

```js
ctx.kv.set("cursor", "10", { ttlSeconds: 3600 });
const raw = ctx.kv.get("cursor");
```

### KV calls and pagination

These `ctx.kv` methods return synchronously and throw a `PluginHostError` with a `code` on failure:

| Call | Return value |
| --- | --- |
| `ctx.kv.get(key, { namespace }?)` | String value, or `null` when missing or expired |
| `ctx.kv.set(key, value, { namespace, ttlSeconds }?)` | `undefined`; value must be a string, so use `JSON.stringify` for JSON objects |
| `ctx.kv.delete(key, { namespace }?)` | boolean indicating whether a row was deleted |
| `ctx.kv.list({ namespace, prefix, first, after }?)` | The `KVPage` object below |

The options object and all its fields are optional. `namespace` defaults to `"default"`; `prefix` defaults to `""` and filters by key prefix; `first` is an integer from 1 through 100, defaulting to 100. `after` is the previous page's `nextCursor` string; omit it or use `""` for the first page. Do not pass the final page's `null` to `ctx.kv.list`.

```ts
type KVEntry = {
  namespace: string;
  key: string;
  value: string;
  updatedAt: string;
  expiresAt: string | null;
};
type KVPage = { entries: KVEntry[]; nextCursor: string | null };

// ctx.kv.list(options?) -> KVPage
// options: { namespace?: string; prefix?: string; first?: number; after?: string }
```

Results contain only unexpired entries, ordered by key ascending, excluding the key at the cursor. `nextCursor` identifies the next page and is `null` on the last page; an empty result has `entries: []`. `updatedAt` and non-null `expiresAt` are UTC RFC 3339 timestamps, possibly with fractional seconds. Keep namespace/prefix unchanged between pages. Each page reads current data; pagination does not provide a snapshot across pages.

```js
export function onEvent(ctx, event) {
  let after;
  do {
    const page = ctx.kv.list({ namespace: "default", prefix: "note.", first: 50, after });
    for (const entry of page.entries) {
      ctx.log.info("stored key", { key: entry.key, updatedAt: entry.updatedAt });
    }
    after = page.nextCursor;
  } while (after !== null);
}
```

Pages call `pluginKVList(namespace, prefix, first, after)` through `axonhub.graphql`. Its result also has `entries` and `nextCursor`, but fields must be explicitly selected in GraphQL. GraphQL accepts `after: null` for the first page. `pluginKV` returns a complete entry or `null`, `setPluginKV` returns an entry, and `deletePluginKV` returns a boolean; unlike `ctx.kv.get`, `pluginKV` does not return just the value string.

## Global toolbar actions

`ui.actions` registers actions in the top-right controls of the authenticated layout. The host renders buttons and only loads an iframe after a click. Desktop shows up to two buttons with the remainder in an overflow menu; mobile uses one menu.

```json
"ui": {
  "actions": [{
    "key": "notes",
    "slot": "app.header.actions",
    "title": { "en": "Quick notes", "zh-CN": "随手记" },
    "icon": "puzzle",
    "effect": { "type": "dialog", "entry": "ui/notes.html" }
  }]
}
```

The first version only accepts slot `app.header.actions` and effect type `dialog`. Keys, titles and entry paths follow page rules; action keys are unique within actions. The optional icon defaults to puzzle and accepts puzzle/search/activity/settings. Unknown fields, slots and effects are rejected. Panels and channel menu actions are not supported.

Dialogs reuse the same Bridge, resources and permission checks. Actions-only plugins can use GraphQL, KV and granted fetch rules. Initialization includes the action key, slot, `context: {}`, `page: null` and `panel: null`. Global actions always receive `projectId: null`; their requests do not inherit the selected project header. Ordinary pages retain their existing project context. Closing cancels pending requests; reopening creates an independent session. Navigation closes the dialog.

Adding an action requires upgrade preview confirmation for enabled plugins. See the packable [toolbar-notes example](../../../plugins/examples/toolbar-notes/README.md).

## Pages

Each page is an iframe in the authenticated layout. The sidebar entry is under **Plugins**. The route is `/plugins/<plugin id>/pages/<key>`. The iframe cannot read the host cookie or `localStorage`.

Write asset URLs relative to the file that contains them. A path that starts with `/` drops the plugin resource token. The host serves `bridge.js`; do not put it in the package. From `ui/notes/index.html` the script URL is `../../_axonhub/bridge.js`. From `ui/index.html` it is `../_axonhub/bridge.js`. CSS `url(...)` is relative to the CSS file. Ship built files with relative URLs (`base: './'` in Vite).

Use `window.wivre` in Wivre pages. The compatible `window.axonhub` name points to the same bridge, with one v1 session. Keep the relative `_axonhub/bridge.js` path. For editor completion, include [bridge.d.ts](../../../internal/server/plugin/uisdk/bridge.d.ts) in your TypeScript project outside the package.

The host proxies `graphql` using the intersection of the plugin grant and the signed-in user's permissions. The `fetch` method uses the granted `network` rules shared with `ctx.fetch`. Browser connections remain blocked by `connect-src 'none'`.

Page KV uses the plugin GraphQL fields `pluginKV`, `pluginKVList`, `setPluginKV`, and `deletePluginKV`. They address the same rows as `ctx.kv`. Anyone who can open the page can read. Writing requires the signed-in user to have `write_plugins`. `init.config` follows the settings form: schema defaults are filled in, and a stored secret is `******`.

### Page bridge API

Call `await sdk.ready()` once after loading `bridge.js`. The initialization snapshot contains the original theme and the negotiated APIs for this frame.

```ts
type ThemeSnapshot = {
  theme: "light" | "dark";
  colorScheme: string;
  tokens: Record<string, string>;
};
type Capabilities = {
  protocolVersion: 1;
  features: Record<string, number | undefined>;
  canWriteKV: boolean;
  limits: { fileBytes: number; kvValueBytes: number; kvTTLSeconds: number; kvPageSize: number };
};
type InitSnapshot = ThemeSnapshot & {
  pluginId: string | null;
  capabilities: Capabilities;
  locale: string;
  projectId: number | null;
  page: string | null;
  panel: null;
  action: string | null;
  slot: "app.header.actions" | null;
  context: Record<string, unknown>;
  config: Record<string, unknown>;
  canWriteKV: boolean;
};
```

`locale` is the current UI language; `projectId` is the selected project's numeric ID, or null without a valid selection; `page` is the manifest page key. `config` includes defaults and masked secrets. `canWriteKV` indicates whether the current user can write plugin KV. Snapshots are deeply frozen and cannot be modified.

| Method | Parameters and return value |
| --- | --- |
| `ready()` | `Promise<InitSnapshot>`; starts the handshake; repeated calls return the same Promise |
| `onInit(handler)` | Handler receives `InitSnapshot`; returns an unsubscribe function `() => void` |
| `onTheme(handler)` | Handler receives `ThemeSnapshot`; returns an unsubscribe function `() => void` |
| `getCapabilities()` | `Promise<Capabilities>` with the same frozen object as `init.capabilities` |
| `supports(name, minimumVersion = 1)` | Synchronous boolean, false before initialization or after disposal |
| `getContext()` | Promise of the latest frame context |
| `onContext(handler)` | Initial context plus theme or tab visibility changes. Returns an unsubscribe function |
| `onDispose(handler)` | Runs once during teardown for synchronous cleanup. Returns an unsubscribe function |
| `closeDialog()` | `Promise<void>` requesting dismissal of the current toolbar dialog |
| `kv` and `tables.open(name)` | Installation KV and [managed tables](#managed-tables), each accessed through plugin GraphQL |
| `i18n` and `files` | Local translation, formatting and user-initiated downloads |
| `graphql(query, variables?, options?)` | A `Promise` of the complete GraphQL response `{ data?, errors?, extensions? }`, not just data |
| `navigate(path)` | `Promise<void>` for a single-slash site path without `//`, backslashes or control characters |
| `toast(message, options?)` | `Promise<void>` for non-empty plain text. Set `options.kind` to `info` (default), `success`, `warning` or `error` |
| `fetch(url, init?)` | `Promise<{ status: number, headers: Record<string, string>, body: string }>`; not a browser Response object |

`onInit` runs once after a successful handshake. Subscribing after initialization delivers the initialization snapshot in the next microtask. `onTheme` delivers an initial theme and runs again on theme updates; subscribing after initialization also asynchronously delivers the current theme. Neither callback runs after it is unsubscribed. Registering a listener alone does not start the handshake; call `ready()` or another asynchronous method. Synchronous callback exceptions are reported as plugin page errors without stopping other listeners; asynchronous work started by a callback must handle its own rejections.

#### Version checks and frame lifecycle

`features` lists the highest mutually supported version of each API. All current entries use version 1. Check `graphql`, `fetch`, `navigate`, `toast`, `kv`, `tables`, `theme`, `context`, `lifecycle`, `i18n`, `files` and `closeDialog` independently. If an older v1 host omits its list, the bridge assumes the four original host methods (`graphql`, `fetch`, `navigate` and `toast`). For installations with an older bridge script, check `sdk.supports?.("kv", 1)` and retain your GraphQL fallback.

Feature versions describe API availability. The host still verifies grants for every operation. Check `canWriteKV` before enabling edits and handle denials if permissions change. Save before `closeDialog()` because teardown may cancel pending work, including the reply to dismissal. Ordinary pages cannot dismiss dialogs.

`getContext()` and `onContext` expose only `pluginId` (null on older hosts), `page`, `action`, `slot`, `projectId`, `locale`, `canWriteKV`, `visible` and the current `ThemeSnapshot` fields. Pause polling when `visible` is false. The context excludes configuration, credentials and host URLs. A language change starts a new frame. Changing projects recreates a page while global dialogs keep `projectId: null`. Use `onDispose` to stop timers or remove listeners.

#### KV, translated UI and local export

| Method | Resolved value |
| --- | --- |
| `kv.get(key, options?)` | String or `null` for a missing or expired key |
| `kv.getEntry(key, options?)` | Complete `KVEntry` including timestamps, or `null` |
| `kv.set(key, value, options?)` | Stored `KVEntry`. The value must be a UTF-8 string up to 256 KiB |
| `kv.delete(key, options?)` | Boolean indicating whether a live key was deleted |
| `kv.list(options?)` | `{ entries, nextCursor }` with a null cursor on the last page |

All KV methods return Promises. Use `options.namespace` to override `default`. Keys and namespaces match `^[A-Za-z0-9_.:-]{1,128}$`. On set, `ttlSeconds` accepts integers from 0 (no expiry) to 7,776,000 (90 days). On list, pass `prefix`, `first` (1–100, default 100) and the preceding `nextCursor` as `after`. Use a small page for large values because the GraphQL response limit is 2 MiB. KV and table helpers reject GraphQL errors, including partial responses.

After initialization, `i18n.create(messages)` returns `t(key, values?)`. Each key tries the exact locale, its base language, the matching regional bundle (`en-US`, `zh-CN`, `ko-KR`, `ja-JP`, `fr-FR`, `es-ES` or `ru-RU`), then English and finally the key. Use named placeholders like `{count}` with strings or finite numbers. Set `textContent` for plain text. `i18n.formatNumber(value, options?)` and `i18n.formatDate(value, options?)` use the UI locale and browser `Intl` options. Dates accept a `Date`, Unix milliseconds or an ISO timestamp.

Call `files.saveText("notes.txt", text)` or `files.saveJSON("notes.json", value)` directly from a user action in a visible frame. Prepare the data before the click. Use a simple filename starting with a letter or digit, at most 96 characters before the required lowercase suffix. The limit is 5 MiB of UTF-8 after serialization. The SDK creates a temporary Blob URL inside the iframe and sends no file content to the host. Resolution means the download was requested. Browser policy or the user may still cancel it.

The following `ui/index.html` edits one **shared installation note**. The export button saves only the visible text. The save button dismisses the dialog after a successful write when used as a toolbar action.

```html
<textarea id="note" aria-label="Note" disabled></textarea>
<button id="save" disabled>Save</button>
<button id="export" hidden>Export</button>
<output id="status"></output>
<script src="../_axonhub/bridge.js"></script>
<script type="module">
const sdk = window.wivre ?? window.axonhub;
const note = document.querySelector("#note");
const save = document.querySelector("#save");
const download = document.querySelector("#export");
const status = document.querySelector("#status");
const report = error => { status.textContent = error.code || "Error"; };
async function start() {
  const init = await sdk.ready();
  if (!sdk.supports?.("kv") || !sdk.supports("i18n")) {
    status.textContent = "Requires the Wivre page SDK";
    return;
  }
  const t = sdk.i18n.create({
    en: { save: "Save", export: "Export", saved: "Saved" },
    "zh-CN": { save: "保存", export: "导出", saved: "已保存" }
  });
  note.value = await sdk.kv.get("note") ?? "";
  note.disabled = false;
  note.readOnly = !init.canWriteKV;
  save.textContent = t("save");
  save.disabled = !init.canWriteKV;
  download.textContent = t("export");
  download.hidden = !sdk.supports("files");
  download.onclick = () => sdk.files.saveText("notes.txt", note.value).catch(report);
  save.onclick = async () => {
    save.disabled = true;
    try {
      await sdk.kv.set("note", note.value);
      status.textContent = t("saved");
      if (sdk.supports("closeDialog")) await sdk.closeDialog();
    } catch (error) { report(error); }
    finally { save.disabled = !init.canWriteKV; }
  };
}
start().catch(report);
</script>
```

#### GraphQL and network requests

For `graphql`, pass a non-empty query and a JSON object for variables (default `{}`). Use `{ operationName: "Name" }` to select one operation in a multi-operation document. The example below also works on older bridge scripts.

For `fetch`, init is `{ method?, headers?, body? }`: method must be uppercase `GET`, `POST`, `PUT`, `PATCH`, or `DELETE`, defaulting to GET; headers is an object of string values, and body is a string. Response header names are lowercase and body is UTF-8 text; parse JSON yourself with `JSON.parse(result.body)`. Ordinary HTTP errors such as 404 and 500 still return a result; check result.status. **301, 302, 303, 307, and 308 are exceptions: the host neither follows the redirect nor returns that response, and rejects the Promise with `INVALID_STATE`.** The same redirect rule applies to `ctx.fetch`.

#### Return values and error handling

`graphql`, `navigate`, `toast`, and `fetch` automatically wait for ready before sending a call. The handshake times out after 10 seconds; a sent bridge call times out after 15 seconds. Successful `navigate` only means the host accepted navigation, not that the destination loaded. If navigation destroys the iframe, pending calls may end with `DISPOSED`.

A bridge failure rejects the Promise with an `Error` named `AxonhubBridgeError`, carrying `code`, `message`, and optionally a numeric `status`. Status is the host endpoint's HTTP status, not the fetch target's result.status. Display the message if needed, but branch on code.

| `code` | Meaning |
| --- | --- |
| `INVALID_ARGUMENT` | Bridge argument validation failed |
| `NOT_READY` | No usable handshake session |
| `UNSUPPORTED` | The current SDK, browser or host frame does not offer this API |
| `CONFLICT` | A managed table operation conflicted with an existing row |
| `UNAUTHENTICATED` / `FORBIDDEN` / `NOT_FOUND` / `RATE_LIMITED` | Host endpoint returned 401 / 403 / 404 / 429 respectively |
| `TIMEOUT` | Handshake, call, or proxied request timed out |
| `NETWORK_ERROR` | Network or proxy transport failure |
| `INVALID_STATE` | An outbound redirect listed above, an invalid UTF-8 response, or another state error |
| `DISPOSED` | Page or bridge session was destroyed |
| `INTERNAL` | Other host errors or invalid responses |

When a GraphQL HTTP request succeeds, the Promise resolves even if its response contains `errors`. Check `result.errors`, inspect `errors[].extensions.code` as needed, and decide whether to use partial data. These are separate from bridge failures caught by `catch`.

```js
const axonhub = window.axonhub;
const stopInit = axonhub.onInit((init) => {
  document.documentElement.lang = init.locale;
});
const stopTheme = axonhub.onTheme(({ theme }) => {
  document.documentElement.dataset.theme = theme;
});
window.addEventListener("pagehide", () => {
  stopInit();
  stopTheme();
}, { once: true });

async function readFirstPage() {
  try {
    const init = await axonhub.ready();
    const result = await axonhub.graphql(`query Notes($after: String) {
      pluginKVList(prefix: "note.", first: 20, after: $after) {
        entries { namespace key value updatedAt expiresAt }
        nextCursor
      }
    }`, { after: null });
    if (result.errors?.length) {
      console.error("GraphQL errors", result.errors);
      return;
    }
    console.log(init.canWriteKV, result.data.pluginKVList);
  } catch (error) {
    console.error("Bridge call failed", error.code, error.status, error.message);
  }
}
readFirstPage();
```

### Page themes

Plugin pages run in sandboxed iframes and ship their own stylesheets. The host supplies computed theme variables only; it does not provide components or the console's CSS files.

After the handshake and whenever the user changes the light/dark mode or color palette, `bridge.js` copies computed values from the parent page's `<html>` to the plugin page's `<html>`. It also sets `color-scheme` to match the current mode. Reference the same variable names in your CSS:

```css
body {
  background: var(--background, #f4f5f7);
  color: var(--foreground, #1c1f24);
  font-family: var(--font-sans, ui-sans-serif, system-ui, sans-serif);
}

code, .mono {
  font-family: var(--font-mono, ui-monospace, monospace);
}

.card {
  background: var(--card, #ffffff);
  color: var(--card-foreground, inherit);
  border: 1px solid var(--border, #e3e6eb);
  border-radius: var(--radius, 0.75rem);
  box-shadow: var(--shadow-sm);
}

button {
  background: var(--primary, #1c1f24);
  color: var(--primary-foreground, #ffffff);
  border-radius: var(--radius, 0.75rem);
}

button.secondary {
  background: var(--secondary, transparent);
  color: var(--secondary-foreground, inherit);
}

input, textarea {
  border: 1px solid var(--input, #e3e6eb);
  border-radius: var(--radius, 0.75rem);
}

input:focus-visible {
  outline: 2px solid var(--ring, transparent);
}

.popover {
  background: var(--popover, #ffffff);
  color: var(--popover-foreground, inherit);
  box-shadow: var(--shadow-md);
}
```

The second argument to `var()` applies before the handshake completes or when the current palette does not define that variable. Once the host supplies a value, the fallback is no longer used.

`--muted` is a surface color; use `--muted-foreground` for secondary text. `--accent` is also a surface color. Use `--primary` for primary buttons.

#### Transmitted variables

| Purpose | Variables |
| --- | --- |
| Page background and text | `--background`, `--foreground` |
| Cards | `--card`, `--card-foreground` |
| Popovers | `--popover`, `--popover-foreground` |
| Primary buttons | `--primary`, `--primary-foreground` |
| Secondary buttons | `--secondary`, `--secondary-foreground` |
| Muted surfaces and secondary text | `--muted`, `--muted-foreground` |
| Highlighted surfaces | `--accent`, `--accent-foreground` |
| Destructive actions | `--destructive`, `--destructive-foreground` |
| Borders, inputs, and focus rings | `--border`, `--input`, `--ring` |
| Corner radius | `--radius` |
| Font families | `--font-sans`, `--font-mono` |
| Shadows | `--shadow-2xs`, `--shadow-xs`, `--shadow-sm`, `--shadow`, `--shadow-md`, `--shadow-lg`, `--shadow-xl`, `--shadow-2xl` |

Only font family names are transmitted; font files are not loaded into the iframe. Keep generic fallback families in `font-family` for systems without the named fonts.

Sidebar, chart, table, letter-spacing, and spacing variables are not transmitted. They belong to the console's internal layout and are outside the plugin page contract.

Empty values and values containing control characters, `;`, `{}`, `<>`, or `\` are discarded. Allowlisted variables absent from a subsequent message are removed from the plugin page so values from the previous palette do not linger.

## Grants

The owner enables a plugin with a subset of `permissions` and a subset of `network`. Host APIs and page GraphQL check that granted set. Adding a permission, network rule, event, hook, or page to an enabled plugin asks the owner to confirm before the new package replaces the old one.

`write_*` grants are highlighted because the page can run the mutations in that scope. `write_channels` lets the page run channel mutations and read credential plaintext when the signed-in user also has that permission, including changing a channel URL. The page still cannot open its own connection. It can send data only through an already granted `axonhub.fetch` rule.

## Publishing

The bundled signed catalog works offline until its stated expiry. Configure `WIVRE_PLUGIN_MARKETS` to replace it with up to 16 trusted HTTPS sources. The gateway verifies the index signature and expiration, then checks the selected package SHA-256. `wivre-plugin keygen` creates a private directory. `publish` prepares a local release without uploading it. See [publishing](../../../plugins/README.md) for the source format, permissions and rollback limits.

## Examples

| Example | What it shows |
| --- | --- |
| [Notes](../../../plugins/examples/notes/README.md) | A page, `configSchema`, plugin GraphQL, and this plugin's KV |
| [Event Log](../../../plugins/examples/event-log/README.md) | `onEvent` appending a short record to KV and listing it on a page |
| [Failover Guard](../../../plugins/examples/failover-guard/README.md) | `onEvent` with `ctx.counter`, `ctx.axonhub.channels.disable`, and `ctx.webhook.send` |
| [Star history](../../../plugins/examples/star-history/README.md) | A page calling `axonhub.fetch` against granted `network` rules |
| [Temperature Cap](../../../plugins/examples/temperature-cap/README.md) | `onRequest` returning the request with `temperature` set from config |
| [Model catalog check](../../../plugins/examples/model-catalog-check/README.md) | A scheduled task using GraphQL and a toolbar badge to surface model catalog changes |
| [DeepSeek Harness Session Trace](../../../plugins/examples/dsh-session-trace/README.md) | Server middleware supplying a trace ID from a client session header |

## Limits

Authors run into these limits first:

- Packages are limited to 5 MiB, 200 files and 20 MiB after decompression.
- `plugin.js` is at most 1 MiB.
- An `onEvent`, `onRequest`, or `onAttempt` call times out after 10 seconds, including an awaited `ctx.fetch`.
- A script error fails open. The previous request is kept and the HTTP status stays unchanged. The event delivery is dropped.
- When an LLM request or attempt hook cannot borrow a VM, the request returns 429 `plugin_overloaded` and is not sent upstream. Server middleware uses the shared stage budget described above.
