**[Wivre](../../README.ja-JP.md)**  /  [Wivre ガイド](index.md)  /  08

[English](../en/sdk.md) · [简体中文](../zh/sdk.md) · **日本語** · [한국어](../ko/sdk.md) · [Español](../es/sdk.md) · [繁體中文](../zh-TW/sdk.md) · [Français](../fr/sdk.md) · [Русский](../ru/sdk.md)

# フック、ページ、権限

目的に必要な機能だけを使います。プロバイダーのプリセットや残量照会はマニフェストだけで定義できます。リクエストを処理する場合は `manifest.json` と同じ階層の `plugin.js` で関数を名前付きエクスポートします。

## チャットリクエストを書き換える

[Temperature Cap](../../plugins/examples/temperature-cap/manifest.json) は `hooks.request.enabled` を `true` にし、`requestTypes` に `chat` を指定しています。元の値が低い場合も、対象のリクエストごとに温度を**設定値に置き換えます**。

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

ソースのルートで次の例を確認します。CLI だけの場合は[マニフェスト](../../plugins/examples/temperature-cap/manifest.json)とスクリプトを同じフォルダに置き、そのパスを使います。テスト用ゲートウェイでパススルーを切り、チャネルの上書きなしで有効にします。`temperature: 0.1` を送ると模擬サーバーには `0.2` が届きます。

```sh
wivre-plugin test ./plugins/examples/temperature-cap
```

**`onRequest`** はルーティングの前に一度実行されます。オブジェクトを返すと公開フィールド全体を置き換え、配列を返すと RFC 6902 パッチを適用します。`undefined` を返すと直接の編集は破棄されます。`stream` は維持してください。明示的に拒否するには `ctx.reject` に 400、403、429 のいずれかと理由を渡します。

**`onAttempt`** は条件に合う試行ごとに、パススルー後、チャネルの上書き前の送信 JSON オブジェクトを受け取ります。`hooks.attempt.apiFormats` に対象プロトコルを指定し、`model` と `stream` は変更しないでください。再試行時は本文が再作成されます。

## データと権限

[Event Log](../../plugins/examples/event-log/) は `onEvent` で `request.completed` を受け取ります。イベントにリクエストやレスポンスの本文は含まれず、配信は最大 1 回です。リクエスト内の状態は `ctx.state`、永続データは `ctx.kv` に保存します。定期処理には[スケジュールタスク](../../plugins/examples/model-catalog-check/)を使います。

[Notes](../../plugins/examples/notes/) は `ui/notes/index.html` から `../../_wivre/bridge.js` を読み込みます。相対パスを保ち、`await window.wivre.ready()` を一度呼び出します。ページの GraphQL 操作にはユーザーと拡張機能の両方の権限が必要です。`network` は必要な HTTPS 宛先だけに限定します。管理テーブルを優先してください。`sql` はゲートウェイのデータベースアカウントが持つ全権限を与えます。

## 制限とエラー時の動作

`.wivplug` は 5 MiB、200 項目まで、展開後は計 20 MiB までです。ルートの `plugin.js` は 1 MiB まで。上記の各フックは 1 回 10 秒までで、スクリプトエラーやタイムアウト時は変更前のリクエストを維持するか、イベントを破棄します。リクエストまたは試行フックが VM を確保できないと 429 `plugin_overloaded` を返します。サーバーミドルウェアには別途、全体で 25 ミリ秒の制限があります。

[API · English](../en/development/plugins.md) · [API · 简体中文](../zh/development/plugins.md)

---

← [拡張機能を作る](extensions.md)　 · 　[プロバイダーの残量を照会する](quota.md) →
