<h1 align="center"><img src="../../frontend/public/wivre-mark.png" width="48" align="center" alt=""> Wivre</h1>

<p align="center"><strong>自架 AI 閘道，連接 OpenAI、Anthropic 與 Gemini 用戶端。</strong><br>集中管理上游服務，追蹤每次請求的路由與重試，按專案核對費用。</p>

<p align="center" class="languages"><a href="../../README.md" lang="en">English</a> · <a href="../zh/README.md" lang="zh-CN">简体中文</a> · <a href="../ja/README.md" lang="ja">日本語</a> · <a href="../ko/README.md" lang="ko">한국어</a> · <a href="../es/README.md" lang="es">Español</a> · <a href="README.md" lang="zh-TW" aria-current="true"><strong>繁體中文</strong></a> · <a href="../fr/README.md" lang="fr">Français</a> · <a href="../ru/README.md" lang="ru">Русский</a></p>
<p align="center" class="actions"><a href="https://github.com/tinelese/wivre/releases/tag/v1.0.0-beta31"><strong>下載 Beta 31</strong></a> &nbsp;·&nbsp; <a href="index.md">使用指南</a> &nbsp;·&nbsp; <a href="https://github.com/tinelese/wivre-plugins/blob/main/docs/zh/README.md">外掛市集</a> &nbsp;·&nbsp; <a href="https://github.com/tinelese/wivre/issues/new?template=02-zh-CN.yml">回報問題</a></p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="../assets/showcase-zh-TW-overview-dark.png">
    <img src="../assets/showcase-zh-TW-overview-light.png" alt="Wivre 團隊工作區列出最近的請求，標示失敗紀錄，並顯示用戶端的連線位址。" width="100%">
  </picture>
</p>

## 安裝 Wivre

**[Windows x64](https://github.com/tinelese/wivre/releases/download/v1.0.0-beta31/wivre-desktop-setup-1.0.0-beta31-amd64.exe) · [macOS](https://github.com/tinelese/wivre/releases/download/v1.0.0-beta31/wivre-desktop-1.0.0-beta31-macos-universal.zip) · [Linux x64](https://github.com/tinelese/wivre/releases/download/v1.0.0-beta31/wivre-desktop-1.0.0-beta31-linux-amd64.tar.gz) · [Android 安裝檔](install.md) · [CLI](cli.md)**

[所有下載](https://github.com/tinelese/wivre/releases/tag/v1.0.0-beta31) · [安裝指南](install.md) · [離線手冊](https://github.com/tinelese/wivre/releases/download/v1.0.0-beta31/wivre-manual-1.0.0-beta31.zip)

> 請用同版本的 `SHA256SUMS` 核對下載檔案。桌面版與 CLI 尚未正式簽署，macOS 未經公證，Android 從 Beta 32 起使用正式簽章。切換前請先從舊偵錯版匯出資料。升級前請先[備份資料](operations.md)。

## 用 Docker Compose 啟動

將 [compose.yaml](https://github.com/tinelese/wivre/releases/download/v1.0.0-beta31/compose.yaml) 存入空白目錄，在該目錄執行以下指令。

```sh
docker compose up -d --wait
docker compose exec wivre wivre doctor --json
```

開啟[本機主控台](http://127.0.0.1:8090/)，先建立擁有者帳號，再開放網路存取。使用遠端伺服器時，請參考[部署指南](deploy.md)。

## 連接第一個用戶端

1. 在「上游渠道」新增通道，選取可用的模型，儲存並啟用。
2. 在「API 密钥」建立專案金鑰，到「接入客户端」複製對應位址。相容 OpenAI 的用戶端預設使用 `http://127.0.0.1:8090/v1`。
3. 傳送一則訊息，到「请求」檢視路由及重試紀錄，在「网关用量」核對費用。供應商可能會對這次請求計費。

[用戶端設定](clients.md) · [通道與路由](gateway.md) · [從原始碼建置](development.md) · [版本紀錄](../releases/CHANGELOG.md) · [安全回報](../../.github/SECURITY.md)

---

**致謝** · Wivre 以 [AxonHub](https://github.com/looplj/axonhub) 為基礎開發。[變更紀錄](../legal/MODIFICATIONS.md) · [授權與署名](../../NOTICE) · [LICENSE](../../LICENSE)
