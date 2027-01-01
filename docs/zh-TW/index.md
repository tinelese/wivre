**[Wivre](../../README.zh-TW.md)**  /  [v1.0.0-beta29](https://github.com/tinelese/wivre/actions/workflows/hosted.yml)

[English](../en/index.md) · [简体中文](../zh/index.md) · [日本語](../ja/index.md) · [한국어](../ko/index.md) · [Español](../es/index.md) · **繁體中文** · [Français](../fr/index.md) · [Русский](../ru/index.md)

# Wivre 使用指南

Beta 29 目前為候選版。公開下載、Docker 範例及伺服器安裝指令仍使用已發布的 Beta 28。以下新增的操作需要 Beta 29。

Wivre 讓你把常用的 AI 工具連到選定的供應商。設定好上游服務後，即可為每個用戶端核發獨立金鑰，查看每次請求走過哪些管道、花了多少時間，以及系統記錄的費用。

## 選擇閘道執行位置

| 使用情境 | 建議閱讀 |
|---|---|
| 在裝置上執行，或管理現有的 HTTPS 閘道 | [桌面版與 Android](install.md) |
| 啟動服務，從指令碼呼叫閘道 | [命令列](cli.md) |
| 在伺服器上持續運作 | [Docker 與 Kubernetes 部署](deploy.md) |

**準備升級現有環境？** 請先建立一致性備份，並在新版開啟資料庫前閱讀[備份與還原](operations.md)。

## 送出第一筆請求

1. 在「上游渠道」新增供應商，依帳號支援的方式登入或填入憑證。選擇可用的模型，儲存並啟用管道。測試也可能產生費用。

2. 切換到目標專案，在「API 密钥」建立專案金鑰。供應商憑證只留在管道中。在概覽開啟「接入客户端」，複製目前閘道的位址。

3. 從用戶端送出簡短提示詞。在「请求」核對實際使用的管道、回覆與耗時，再到「网关用量」查看 token 數和費用。

## 依工作查閱

[連接用戶端](clients.md) · [管道、路由與用量](gateway.md) · [備份與還原](operations.md) · [API 速查](reference.md)

## 擴充功能開發

[開發擴充功能](extensions.md) · [掛鉤、頁面與權限](sdk.md) · [查詢供應商額度](quota.md) · [簽署與發佈擴充功能](publishing.md) · [參與開發](development.md)

主控台提供簡體中文、英文、韓文、日文、西班牙文、俄文和法文介面。截圖使用範例資料，操作說明沿用簡體中文介面的標籤。

---

[桌面版與 Android](install.md) →
