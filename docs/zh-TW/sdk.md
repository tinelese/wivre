**[Wivre](../../README.zh-TW.md)**  /  [Wivre 使用指南](index.md)  /  08

[English](../en/sdk.md) · [简体中文](../zh/sdk.md) · [日本語](../ja/sdk.md) · [한국어](../ko/sdk.md) · [Español](../es/sdk.md) · **繁體中文** · [Français](../fr/sdk.md) · [Русский](../ru/sdk.md)

# 掛鉤、頁面與權限

依工作需求選擇權限最少的擴充方式。供應商預設組態與餘額查詢只需資訊清單。要處理請求，請在與 `manifest.json` 同層的 `plugin.js` 中具名匯出函式。

## 改寫聊天請求

[Temperature Cap](../../plugins/examples/temperature-cap/manifest.json) 將 `hooks.request.enabled` 設為 `true`，並在 `requestTypes` 指定 `chat`。每筆符合條件的請求都會**套用設定的溫度**，即使原值較低也一樣。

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

從原始碼根目錄執行下方指令。若只有 CLI，請將[資訊清單](../../plugins/examples/temperature-cap/manifest.json)和指令碼放在同一目錄並改用該路徑。測試閘道關閉直通，不設定管道覆寫，啟用套件。送出 `temperature: 0.1` 的聊天請求，模擬上游應收到 `0.2`。

```sh
wivre-plugin test ./plugins/examples/temperature-cap
```

**`onRequest`** 在路由前執行一次。傳回物件會取代所有公開欄位，陣列則會套用 RFC 6902 修補。傳回 `undefined` 會捨棄直接改動的內容。請保留 `stream`。要拒絕請求，請將 400、403 或 429 及原因傳給 `ctx.reject`。

**`onAttempt`** 在每次符合條件的嘗試中接收送往上游的 JSON 物件，時機在直通之後、管道覆寫之前。請用 `hooks.attempt.apiFormats` 指定目標通訊協定。保留 `model` 與 `stream`。重試時會重新建立請求本文。

## 資料與權限

[Event Log](../../plugins/examples/event-log/) 透過 `onEvent` 接收 `request.completed`。事件不含請求及回應本文，最多傳送一次。單次請求的狀態放在 `ctx.state`，需保留的資料放在 `ctx.kv`。定期工作請用[排程任務](../../plugins/examples/model-catalog-check/)。

[Notes](../../plugins/examples/notes/) 從 `ui/notes/index.html` 載入 `../../_wivre/bridge.js`。請使用相對路徑，呼叫一次 `await window.wivre.ready()`。頁面上的 GraphQL 操作須同時取得使用者與擴充功能的授權。`network` 只允許必要的 HTTPS 位址。優先使用代管資料表，`sql` 會開放閘道資料庫帳號的所有權限。

## 限制與錯誤處理

`.wivplug` 上限為 5 MiB、200 個項目，解壓縮後共 20 MiB。根目錄的 `plugin.js` 上限為 1 MiB。上述掛鉤每次限時 10 秒。指令碼出錯或逾時會保留改寫前的請求或捨棄事件。請求或嘗試掛鉤無法取得虛擬機器時，閘道會傳回 429 `plugin_overloaded`。伺服器中介軟體另共用 25 毫秒。

[API · English](../en/development/plugins.md) · [API · 简体中文](../zh/development/plugins.md)

---

← [開發擴充功能](extensions.md)　 · 　[查詢供應商額度](quota.md) →
