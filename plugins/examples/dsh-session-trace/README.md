# DeepSeek Harness Session Trace

The plugin uses the `x-deepseek-harness-session-id` request header as a trace ID candidate. Requests in the same Wivre project with the same DSH session ID share a trace. Explicit trace headers and Wivre's built-in client detection take precedence.

Run these commands at the Wivre repository root.

```sh
wivre-plugin validate ./plugins/examples/dsh-session-trace
wivre-plugin pack ./plugins/examples/dsh-session-trace ./plugins/examples/dsh-session-trace.axplugin
```

Upload `plugins/examples/dsh-session-trace.axplugin` under **Plugins** and enable it. The plugin takes effect on new gateway requests after the plugin manager refreshes.

## 使用说明

在 Wivre 的「插件」中上传上面的包并启用。用同一项目和同一个 `x-deepseek-harness-session-id` 发送两次测试请求，检查它们是否出现在同一条追踪记录中。显式追踪头和内置客户端识别优先。
