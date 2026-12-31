**[Wivre](../../README.md)**  /  [Wivre guide](index.md)  /  09

**English** · [简体中文](../zh/quota.md) · [日本語](../ja/quota.md) · [한국어](../ko/quota.md) · [Español](../es/quota.md) · [繁體中文](../zh-TW/quota.md) · [Français](../fr/quota.md) · [Русский](../ru/quota.md)

# Query provider quotas

Use this when the provider documents an account endpoint that returns a balance. Wivre can display that reading without changing routing or setting a local budget. Built-in collectors run on their own schedule. Extension queries run only when an operator requests one.

## Map the response

Copy the [example manifest](../../plugins/examples/quota-preset/manifest.json). Replace the example service, model and field paths. Inside a preset, `providers[].quota` describes where to read values. Here is the complete mapping for a sample response.

```json
{
  "path": "/v1/account/balance",
  "auth": "bearer",
  "unit": "credits",
  "remaining": "data.remaining",
  "limit": "data.limit",
  "used": "data.used",
  "resetAt": "data.reset_at"
}
```

```json
{
  "data": {
    "remaining": 71.25,
    "limit": 100,
    "used": 28.75,
    "reset_at": "2030-01-01T00:00:00Z"
  }
}
```

The result is **71.25 credits**. Zero is a valid reading. Use distinct, dot-separated paths to numbers or decimal strings. If you omit `remaining`, supply both `limit` and `used` for `max(0, limit - used)`. The optional `resetAt` accepts RFC 3339, Unix seconds or `null`.

**`unit`**　 `USD` · `CNY` · `EUR` · `tokens` · `requests` · `credits`

## Match the account

1. Before packaging, set `providers[].quota.auth` in `manifest.json`. Choose `bearer` (default) or `x-api-key` for an active key. Use `oauth` only if that channel already has a valid OAuth access token. The query cannot start a sign-in.

2. [Install and enable](extensions.md) the extension. Enable a channel with the same HTTPS base URL, including port and path. A final slash is optional. The preset protocol must match `openai` (Chat Completions or Responses) or `anthropic`.

3. Open **Settings → Provider quotas → Provider extensions**. Check the channel, account number and destination. Listing requires a signed-in user with `read_settings`, `read_channels` and `read_plugins`. **Check balance** also requires `write_channels`. Refresh after changing a channel or extension.

Each click sends one `GET`. The absolute path replaces the base path on the same HTTPS host and port. No query string, fragment or redirect is allowed. The gateway enforces 8 s and 64 KiB limits. Credentials and the raw reply stay with the gateway. A failed query leaves the balance unknown.

---

← [Hooks, pages and permissions](sdk.md)　 · 　[Sign and distribute extensions](publishing.md) →
