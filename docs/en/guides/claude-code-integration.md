[Wivre guide](../index.md) · [Detailed references](../advanced.md) · [简体中文](../../zh/guides/claude-code-integration.md)

# Claude Code with Wivre

### Client configuration

Start a dedicated shell. Set `WIVRE_API_KEY` to a Wivre project key and use a model with Messages and tool support. The client appends `/v1/messages` to the root.

```sh
export ANTHROPIC_BASE_URL='http://127.0.0.1:8090'
export ANTHROPIC_AUTH_TOKEN="${WIVRE_API_KEY:?Set WIVRE_API_KEY}"
```

For Desktop use port `18090`. For a reverse proxy, keep the full HTTPS prefix. Check for conflicting client authentication settings in the [Claude Code gateway documentation](https://code.claude.com/docs/en/llm-gateway-connect). Start a short test and verify the project and channel in **Requests**.

### Channel configuration

Choose **Providers → Claude**. Select an Anthropic API key for an API account, or **Claude Code OAuth** for a supported account sign-in. Review the destination and requested permissions. Project keys belong in clients. Keep provider credentials in the channel.

### When a call fails

Check the requested model, allowed IDs, tool definitions and the final upstream format. A successful model listing cannot establish support for every tool. For a missing balance, check the provider’s [quota availability](../quota.md). For multi-step requests, compare the [trace and thread](tracing.md).

[Messages reference](../api-reference/anthropic-api.md) · [Client compatibility](responses-performance.md) · [Project key profiles](api-key-profiles.md)
