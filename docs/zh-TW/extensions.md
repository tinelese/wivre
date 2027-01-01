**[Wivre](../../README.zh-TW.md)**  /  [Wivre 使用指南](index.md)  /  07

[English](../en/extensions.md) · [简体中文](../zh/extensions.md) · [日本語](../ja/extensions.md) · [한국어](../ko/extensions.md) · [Español](../es/extensions.md) · **繁體中文** · [Français](../fr/extensions.md) · [Русский](../ru/extensions.md)

# 開發擴充功能

先從供應商預設設定開始。只要一個 `manifest.json` 檔案，不必執行 JavaScript 就能預先填入管道的通訊協定、網址與模型清單。請使用[命令列](cli.md)套件隨附的 `wivre-plugin` 工具。

以下範例需要支援 `.wivplug` 的閘道。請先執行 `wivre-plugin --help`，確認工具支援此格式。較舊的 CLI 請搭配對應版本的手冊使用。

## 1 · 建立預設設定

```sh
wivre-plugin init ./sample example.provider
```

開啟 `sample/manifest.json`，練習時保留 `example.provider`。發佈前請選擇獨有的小寫 ID，並以句點分隔各段。主程式會依基礎版本號檢查 `axonhubVersion`。此欄位名稱是套件格式的一部分，請保留原樣。

```json
{
  "schemaVersion": 1,
  "id": "example.provider",
  "name": "My provider",
  "version": "1.0.0",
  "axonhubVersion": "^1.0.0",
  "pluginApiVersion": 1,
  "providers": [
    {
      "id": "default",
      "protocol": "openai",
      "name": "My provider",
      "baseURL": "https://example.invalid/v1",
      "models": [
        "example-model"
      ]
    }
  ]
}
```

實際呼叫前，請依供應商文件替換 `example.invalid` 與 `example-model`。每份資訊清單可有 1 至 32 組預設設定，每組支援 1 至 128 個不重複的模型 ID。通訊協定可選 `openai` 或 `anthropic`。HTTPS 網址不可包含憑證、查詢參數或片段。使用者在 Wivre 中自行輸入憑證。

## 2 · 驗證與封裝

```sh
wivre-plugin validate ./sample
wivre-plugin test ./sample
wivre-plugin pack ./sample ./example.provider-1.0.0.wivplug
```

`validate` 與 `test` 都透過主程式的剖析器載入套件，檢查宣告、資源及匯出項目。執行時的行為要另行測試。`wivre-plugin dev ./sample` 每秒重新檢查一次。僅載入可信任的程式碼。`pack` 建立新檔案，並輸出 ID、版本與 SHA-256。

驗證下載的套件時，將下方 `SHA256` 換成可信任發行者提供的 64 位小寫十六進位摘要。比對封裝檔案後才會載入模組。

```sh
wivre-plugin verify ./example.provider-1.0.0.wivplug SHA256
```

Wivre 仍可匯入舊版 `.axplugin` ZIP 套件。若要為舊版主程式打包，請執行 `wivre-plugin pack-legacy ./sample ./example.provider-1.0.0.axplugin`，並確認主程式支援所用的 API。

### 私下離線傳送套件

公開市集的套件無需通關密語。私下傳送時，請用 `passgen` 產生僅目前帳號可讀寫的隨機通關密語檔，放在原始碼和發佈目錄之外，另行傳送。自備檔案也應僅限本人存取，通關密語為一行 12 至 4096 位元組的文字，不能全是空白。

```sh
wivre-plugin passgen ../private.pass
wivre-plugin seal ./example.provider-1.0.0.wivplug ./private.wivplug ../private.pass
```

請將 `SHA256` 換成可信任來源提供的**加密檔案**雜湊值。收件人在本機執行最後兩個指令，只上傳解密後的套件。每次輸出都要使用新路徑。

```sh
wivre-plugin verify ./private.wivplug SHA256 ../private.pass
wivre-plugin unseal ./private.wivplug ./restored.wivplug ../private.pass
```

## 3 · 在 Wivre 中驗證結果

以測試閘道擁有者的身分開啟「插件 → 上传插件包」，選取 `.wivplug` 並檢查權限。在「已安装」啟用後，新增管道，在輸入憑證前選擇 **My provider**。核對網址、通訊協定與模型，確認預填結果後取消，避免向範例網址送出請求。

停用擴充功能並重新開啟選單，預設項目應消失。現有管道會保留儲存時的值。接著可參閱[查詢供應商額度](quota.md)、[掛鉤、頁面與權限](sdk.md)與[簽署與發佈擴充功能](publishing.md)。

## 試用範例

[十個範例專案](../../plugins/examples/README.md)涵蓋餘額查詢、請求掛鉤、頁面、排程工作與事件處理。離線使用時，請將 `examples.zip` 解壓縮到手冊首頁 `index.html` 所在的資料夾。建議先在測試閘道試用 `temperature-cap`。`failover-guard` 達到門檻後會停用管道。

---

← [備份與還原](operations.md)　 · 　[掛鉤、頁面與權限](sdk.md) →
