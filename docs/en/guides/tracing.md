[Wivre guide](../index.md) · [Detailed references](../advanced.md) · [简体中文](../../zh/guides/tracing.md)

# Trace one request

A thread groups a conversation. A trace groups related calls within it. Each call can produce several upstream attempts, for example when the first channel times out.

| Header | Use |
|---|---|
| `X-Wivre-Thread-Id` | Reuse one opaque ID for a session. |
| `X-Wivre-Trace-Id` | Reuse one ID for the calls belonging to the same task. Start a new ID for another task. |
| `X-Wivre-Request-Id` | Identify an individual request in correlated logs. |

### Example

Provide a Wivre project key and replace `MODEL_ID` with a model available to that key. Sending a real prompt can incur charges.

```sh
curl -fsS http://127.0.0.1:8090/v1/chat/completions \
  -H "Authorization: Bearer $WIVRE_API_KEY" \
  -H 'Content-Type: application/json' \
  -H 'X-Wivre-Thread-Id: demo-session-01' \
  -H 'X-Wivre-Trace-Id: demo-turn-01' \
  --data '{"model":"MODEL_ID","messages":[{"role":"user","content":"Hello"}]}'
```

Find the request in **Requests**. Compare attempts, routing, first output and total time. Reusing a trace can help keep related requests on one destination. Upstream cache reuse also depends on the provider, account and prompt prefix. [Read the measurements](../../operations/STORAGE.md).

### Custom headers

The following optional fragment accepts an extra inbound trace header and sends the resolved ID on responses. To read it from a cross-origin browser request, also configure `server.cors.exposed_headers` for your frontend.

```yaml
server:
  trace:
    thread_header: X-Wivre-Thread-Id
    trace_header: X-Wivre-Trace-Id
    extra_trace_headers:
      - Sentry-Trace
    response_trace_headers:
      - X-Wivre-Trace-Id
```

Use IDs without user names or secrets. If IDs differ, check your reverse proxy for renamed or dropped headers. Recording request and response bodies is a separate [storage choice](../operations.md). Use the minimum necessary capture and retention period.
