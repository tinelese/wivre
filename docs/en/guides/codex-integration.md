[Wivre guide](../index.md) · [Detailed references](../advanced.md) · [简体中文](../../zh/guides/codex-integration.md)

# Codex with Wivre

### Connect the client

Use a Wivre project key and a model that accepts Responses. Merge the following fields into `~/.codex/config.toml`. Keep the top-level setting above any tables. Back up the file first. Retain the example’s `/v1` suffix and any gateway prefix.

```toml
model_provider = "wivre"

[model_providers.wivre]
name = "Wivre"
base_url = "http://127.0.0.1:8090/v1"
env_key = "WIVRE_API_KEY"
wire_api = "responses"
```

Set `WIVRE_API_KEY` in the environment that launches Codex. Replace the port with `18090` for the local desktop gateway. Check visibility with `wivre models` using the same gateway root. Choose a returned model ID and start with one short message in a test project.

### Configure the upstream

In **Providers → OpenAI**, choose **Codex OAuth** for the supported account flow. If you use an API key for a separate Responses service, select its actual API format and address. The client’s project key and the provider’s sign-in serve different roles.

### Check a request

- No models available · Compare the selected project, allowed models, saved channel and client provider ID.
- HTTP 404 · Check for a missing proxy prefix, a duplicated `/v1` or a client that expects a different endpoint.
- Long conversation · Check the selected channel, previous response and tool-call sequence before retrying. Preserve the latest checkpoint and the items that follow it. [Continuation](unified-conversation-history.md) and [performance notes](responses-performance.md) describe the gateway behavior.
- Missing balance · Review [provider quotas](../quota.md). A successful completion alone provides no account balance.

[Codex provider documentation](https://learn.chatgpt.com/docs/config-file/config-advanced) · [API routes](../reference.md) · [Tracing](tracing.md)
