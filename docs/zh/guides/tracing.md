[Wivre 使用指南](../index.md) · [专题参考](../advanced.md) · [English](../../en/guides/tracing.md)

# 追踪一次请求

会话串起同一段对话。追踪把其中相互关联的调用归为一组。一次调用还可能有多次上游尝试，例如第一个渠道超时后转到下一个渠道。

| 请求头 | 用途 |
|---|---|
| `X-Wivre-Thread-Id` | 同一会话沿用一个不含业务信息的 ID。 |
| `X-Wivre-Trace-Id` | 同一个任务的多次调用使用同一 ID。新任务换新 ID。 |
| `X-Wivre-Request-Id` | 在日志中关联单次请求。 |

### 示例

提供 Wivre 项目密钥，把 `MODEL_ID` 换成该密钥可访问的模型。真实请求可能计费。

```sh
curl -fsS http://127.0.0.1:8090/v1/chat/completions \
  -H "Authorization: Bearer $WIVRE_API_KEY" \
  -H 'Content-Type: application/json' \
  -H 'X-Wivre-Thread-Id: demo-session-01' \
  -H 'X-Wivre-Trace-Id: demo-turn-01' \
  --data '{"model":"MODEL_ID","messages":[{"role":"user","content":"Hello"}]}'
```

在**请求**中定位该记录。对比各次尝试、路由、首字与总耗时。使用同一追踪 ID 有助于让相关请求保持在相同的目标上。上游缓存命中还取决于供应商、账号和提示词前缀。详见[实测记录](../../operations/STORAGE.md)。

### 自定义请求头

下面的可选配置允许从额外请求头读取追踪 ID，并将解析出的 ID 随响应返回。如果浏览器需要跨域读取，还要为对应前端配置 `server.cors.exposed_headers`。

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

ID 中不要包含用户姓名或密钥。ID 异常时，检查反向代理是否改名或移除了请求头。请求和响应正文是否保存由[存储设置](../operations.md)独立控制。按需要选择记录范围和保留时间。
