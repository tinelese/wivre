**[Wivre](../../README.zh-TW.md)**  /  [Wivre 使用指南](index.md)  /  10

[English](../en/publishing.md) · [简体中文](../zh/publishing.md) · [日本語](../ja/publishing.md) · [한국어](../ko/publishing.md) · [Español](../es/publishing.md) · **繁體中文** · [Français](../fr/publishing.md) · [Русский](../ru/publishing.md)

# 簽署與發佈擴充功能

單一工作區可先核對雜湊值，再[上傳套件](extensions.md)。若要反覆安裝或更新，請發佈已簽署的目錄。Wivre 會驗證索引的 Ed25519 簽章與所選套件的 SHA-256。也請審查程式碼和權限。

## 1 · 在本機準備發佈檔案

請使用私有工作目錄。在原始碼目錄與網站根目錄之外產生一次簽署金鑰。`registry.key` 只允許擁有者存取。請透過另一個可信管道，僅分享公開金鑰 `registry.pub`。

```sh
wivre-plugin keygen ../catalog-keys
```

請在套件所在目錄執行，並換成自己的 HTTPS 基底網址。每次指定新的輸出目錄，納入所有仍要提供的版本。套件內容變動時，請使用新的版本號碼。

保留上次練習建立的 `1.0.0` 套件。在 `sample/manifest.json` 中將 `version` 改為 `1.1.0`，並在 `models` 末尾加上 `example-model-2`，保留第一個模型與擴充功能 ID。

```sh
wivre-plugin pack ./sample ./example.provider-1.1.0.wivplug
wivre-plugin publish ./release https://plugins.example.org/catalog ../catalog-keys/registry.key ./example.provider-1.0.0.wivplug ./example.provider-1.1.0.wivplug
```

`publish` 只會在本機寫出套件、`registry.pub`、`registry.json` 與 `registry.json.sig`。先上傳套件，再同時切換索引與簽章，保留原始格式。`expires` 為產生索引後三個月，請在到期前重新簽署。

## 2 · 設定閘道

閘道擁有者可在「插件 → 插件市场 → 管理来源」新增可信任的 HTTPS 目錄。請輸入唯一的小寫 ID、顯示名稱、索引網址，以及採用無填補 Base64 格式的 Ed25519 公開金鑰。點選「验证并保存」檢查簽章和有效期限，通過後立即生效。可以保留或取代離線目錄，也可以停用所有來源。已安裝的外掛會保留。伺服器若設定了 `WIVRE_PLUGIN_MARKETS`，則以該清單為準，此頁僅供檢視。

[Wivre 官方外掛儲存庫](https://github.com/tinelese/wivre-plugins)另行維護簽署過的目錄 `packages/registry.json`。目錄可供存取時，請使用下方原始檔案網址，並透過獨立可信的管道核對 `registry.pub`。可保留內建離線目錄。公開的 `.wivplug` 套件無需通關密語。重新整理目錄不會自動更新已安裝的外掛，升級時由擁有者選取版本並確認。

```text
https://raw.githubusercontent.com/tinelese/wivre-plugins/main/packages/registry.json
```

將以下 JSON 陣列設為閘道環境變數 `WIVRE_PLUGIN_MARKETS`。替換網址，填入已核對、無填補字元的 Base64 公開金鑰，再重新啟動閘道。指定陣列會取代內建的離線目錄，最多可設 16 個來源。空陣列 `[]` 會關閉市集。

```json
[
  {
    "id": "example",
    "name": "Example",
    "indexURL": "https://plugins.example.org/catalog/registry.json",
    "verificationKey": "<raw-base64-ed25519-public-key>"
  }
]
```

使用 Wivre 的 Compose 檔案時，請將陣列寫成一行，填入專案 `.env` 的 `WIVRE_PLUGIN_MARKETS`，然後重建服務。

```sh
docker compose up -d --wait wivre
```

## 3 · 演練升級與回復舊版

使用從未手動上傳過這個 ID 的獨立閘道。以擁有者身分從目錄安裝並啟用 `1.0.0`。[備份](operations.md)並確認變更後升級到 `1.1.0`，再選回 `1.0.0`。每一步都新增管道並選擇 **My provider**，候選模型數應為 **1 → 2 → 1**。確認後取消，不必送出請求。

來源衝突時，請保留目前的安裝，核對目錄 ID、網址、公開金鑰與最初安裝方式。解除安裝會刪除該次安裝的 KV。若勾選清除代管資料表，也會刪除表內資料。降級無法復原外部操作或資料移轉。

---

← [查詢供應商額度](quota.md)　 · 　[API 速查](reference.md) →
