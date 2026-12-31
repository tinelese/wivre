**[Wivre](../../README.zh-TW.md)**  /  [Wivre 使用指南](index.md)  /  09

[English](../en/quota.md) · [简体中文](../zh/quota.md) · [日本語](../ja/quota.md) · [한국어](../ko/quota.md) · [Español](../es/quota.md) · **繁體中文** · [Français](../fr/quota.md) · [Русский](../ru/quota.md)

# 查詢供應商額度

供應商提供帳戶餘額查詢介面時，才適合使用這種擴充功能。Wivre 顯示供應商回報的數值，不會變更路由或設定本機預算。內建收集器依排程執行。擴充功能僅在操作人員主動要求時查詢。

## 對應回應欄位

複製[範例資訊清單](../../plugins/examples/quota-preset/manifest.json)，換成實際的服務位址、模型和欄位路徑。預設組態的 `providers[].quota` 指定讀值位置。以下是完整的欄位對應與回應範例。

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

結果為**剩餘 71.25 點積分**。零也是有效值。請為每個數字或十進位字串指定不同的點分隔路徑。省略 `remaining` 時，請同時提供 `limit` 與 `used`，以 `max(0, limit - used)` 計算。選填的 `resetAt` 接受 RFC 3339 時間、Unix 秒數或 `null`。

**`unit`**　 `USD` · `CNY` · `EUR` · `tokens` · `requests` · `credits`

## 比對帳戶

1. 打包前，請在 `manifest.json` 設定 `providers[].quota.auth`。有效金鑰可選 `bearer`（預設）或 `x-api-key`。僅在管道已有有效的 OAuth 存取權杖時選用 `oauth`。查詢不會啟動登入流程。

2. [安裝並啟用](extensions.md)擴充功能。啟用 HTTPS 基底網址相同的管道，連接埠和路徑都須一致，結尾的斜線可省略。預設通訊協定須與管道相符，為 `openai`（Chat Completions 或 Responses）或 `anthropic`。

3. 在「**设置 → 供应商配额 → 供应商扩展**」核對管道、帳號序號和目的位址。查看清單須直接登入，且具有 `read_settings`、`read_channels` 和 `read_plugins`。點選「**查询配额**」還需要 `write_channels`。變更管道或擴充功能後請重新整理。

每次點選會送出一次 `GET`。絕對路徑取代基底路徑，HTTPS 主機與連接埠維持不變。不允許查詢字串、片段或重新導向。閘道限時 8 秒，回應上限 64 KiB。憑證與原始回應均由閘道處理。查詢失敗時，餘額為未知。

---

← [掛鉤、頁面與權限](sdk.md)　 · 　[簽署與發佈擴充功能](publishing.md) →
