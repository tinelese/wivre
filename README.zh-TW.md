<p align="center">
  <img src="frontend/public/wivre-mark.png" width="82" alt="">
</p>

<h1 align="center">Wivre</h1>

<p align="center">自行託管 AI 閘道，串接您和團隊常用的工具。</p>

<p align="center" class="languages">
  <a href="README.md" lang="en">English</a>&nbsp;·
  <a href="README.zh-CN.md" lang="zh-CN">简体中文</a>&nbsp;·
  <a href="README.ja-JP.md" lang="ja">日本語</a>&nbsp;·
  <a href="README.ko-KR.md" lang="ko">한국어</a>&nbsp;·
  <a href="README.es-ES.md" lang="es">Español</a>&nbsp;·
  <a href="README.zh-TW.md" lang="zh-TW" aria-current="true"><strong>繁體中文</strong></a>&nbsp;·
  <a href="README.fr-FR.md" lang="fr">Français</a>&nbsp;·
  <a href="README.ru-RU.md" lang="ru">Русский</a>
</p>

<p align="center" class="actions">
  <a href="https://github.com/tinelese/wivre/releases"><strong>下載測試版</strong></a>&nbsp;·
  <a href="docs/zh-TW/index.md">閱讀指南</a>&nbsp;·
  <a href="docs/zh-TW/deploy.md">部署至伺服器</a>&nbsp;·
  <a href="docs/zh-TW/extensions.md">開發擴充功能</a>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/showcase-zh-TW-overview-dark.png">
    <img src="docs/assets/showcase-zh-TW-overview-light.png" alt="Wivre 團隊工作區列出最近的請求，標示失敗紀錄，並顯示用戶端的連線位址。" width="100%">
  </picture>
</p>

<p align="center">
  傳給模擬供應商的 3 筆請求中有 2 筆成功。在總覽點選失敗的那筆紀錄即可查看詳情。<br>
  <a href="docs/assets/showcase-zh-TW-overview-light.png">檢視淺色原圖</a> · <a href="docs/assets/showcase-zh-TW-overview-dark.png">檢視深色原圖</a>
</p>

透過同一個閘道就能存取 OpenAI、Anthropic 和 Gemini API。設定好供應商後，即可為每個工具核發獨立的專案金鑰。請求失敗時，還能查出閘道依序嘗試了哪些管道。[查看範例](docs/zh-TW/gateway.md)。

主控台提供簡體中文、英文、韓文、日文、西班牙文、俄文和法文介面。截圖使用範例資料，操作說明沿用簡體中文介面的標籤。

## 選擇執行環境

| 平台 | 入門方式 |
|---|---|
| **桌面版** | [Windows x64、macOS 通用版與 Linux x64](docs/zh-TW/install.md) · 在本機執行，或透過 HTTPS 管理遠端閘道。 |
| **Android** | 為 Android 7.0+ [選擇合適的 APK](docs/zh-TW/install.md) · 在手機上執行，或管理遠端閘道。 |
| **終端機** | [Linux、macOS 與 Windows 版 CLI](docs/zh-TW/cli.md) · 啟動服務，或從指令碼查詢閘道。 |
| **伺服器** | [Docker Compose](deploy/compose.yaml) · [PostgreSQL](docker-compose.yml) · [Kubernetes](deploy/helm/) · [systemd](deploy/VPS-LOOPBACK.md) |

**Beta 30** · [安裝套件與 SHA-256](https://github.com/tinelese/wivre/releases/tag/v1.0.0-beta30) · [版本變更](CHANGELOG.md) · [驗證範圍](WIVRE-STATUS.md)

[從 AxonHub 移轉渠道](plugins/migration/axonhub-channels/README.md) · [公開外掛與開發指南](https://github.com/tinelese/wivre-plugins/blob/main/README.zh-CN.md)

離線閱讀時，請完整解壓縮手冊 `wivre-manual-1.0.0-beta30.zip`，再開啟 `index.html`。

> **安裝前請核對版本與校驗值。** 本頁適用於 `v1.0.0-beta30`。請使用同一版本的 `SHA256SUMS` 驗證下載的檔案。桌面版與 CLI 尚無正式的發行者簽章，macOS 應用程式尚未通過 Apple 公證。Android 使用偵錯憑證，每個測試版各有獨立的資料目錄。

> **升級前請先[備份程式與資料](docs/zh-TW/operations.md)。** 開啟舊版 Wivre 資料庫時，程式可能會升級資料庫。全新安裝時，請使用空白的資料目錄。Wivre 會拒絕開啟 AxonHub 資料庫。

## 在本機啟動閘道

以下三種方式都會使用 8090 連接埠，請擇一啟動。啟動後開啟 <http://127.0.0.1:8090/>，先建立擁有者帳號，再將閘道開放給其他使用者。桌面版與 Android 預設使用各自裝置上的 `127.0.0.1:18090`。

### Docker Compose

將 [compose.yaml](deploy/compose.yaml) 存入專用目錄。安裝 Docker 與 Compose v2 後，在該目錄啟動閘道並檢查執行狀態。

```sh
docker compose up -d --wait
docker compose exec wivre wivre doctor --json
```

建立擁有者帳號前，即使閘道運作正常，`isInitialized` 也會顯示為 `false`。

SQLite 資料存放在 `wivre_data` 磁碟區。請沿用相同的 Compose 專案名稱，並確保只有一個執行個體寫入。執行 `docker compose down` 即可停止服務並保留磁碟區。

[GHCR 映像檔](https://github.com/tinelese/wivre/pkgs/container/wivre) 支援 `linux/amd64` 和 `linux/arm64`。[離線安裝](docs/zh-TW/deploy.md#離線安裝)時，請使用同一版本的容器封存檔與 Compose 檔案。

### Docker CLI

也可以直接使用 Docker，與 Compose 擇一即可。以下指令會將資料庫儲存在獨立的磁碟區 `wivre_standalone`。使用 `docker stop wivre` 停止容器，使用 `docker start wivre` 重新啟動。

```sh
docker run -d --name wivre --restart unless-stopped \
  -p 127.0.0.1:8090:8090 -v wivre_standalone:/data \
  -e WIVRE_SERVER_HOST=0.0.0.0 -e WIVRE_SERVER_PORT=8090 \
  -e WIVRE_DB_DIALECT=sqlite3 \
  -e 'WIVRE_DB_DSN=file:/data/wivre.db?cache=shared&_fk=1&_pragma=journal_mode(WAL)' \
  ghcr.io/tinelese/wivre:1.0.0-beta30
docker inspect -f '{{.State.Health.Status}}' wivre
```

如果狀態為 `starting`，請稍候再執行最後一行。看到 `healthy` 後執行 `docker exec wivre wivre doctor --json` 檢查閘道。

### 命令列

下載適用於您平台的 [CLI 壓縮檔](https://github.com/tinelese/wivre/releases) 並解壓縮。將 `wivre` 加入 `PATH`，然後在新建的私人目錄中執行下列指令。

```sh
wivre init
wivre config validate
wivre serve
```

下次啟動時，在相同目錄執行 `wivre serve` 即可。若要連接現有閘道，請略過初始化，將 `WIVRE_URL` 設為閘道的根網址，結尾省略 `/v1`。遠端連線請使用 HTTPS。

## 連接供應商並建立金鑰

開啟「上游渠道」，新增帳號並選擇供應商支援的驗證方式。選取帳號可用的模型，儲存並啟用管道。

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/showcase-zh-TW-channels-dark.png">
    <img src="docs/assets/showcase-zh-TW-channels-light.png" alt="Wivre 的供應商與管道設定，可在此連接上游帳號並選擇模型。" width="100%">
  </picture>
</p>

<p align="center">
  管道會將供應商帳號與該帳號可用的模型配對。請將供應商憑證保留在管道中。<br>
  四個綠色勾號表示模擬供應商的網路搜尋、Alpha 搜尋、圖片生成和編輯均已通過驗證。<br>
  <a href="docs/assets/showcase-zh-TW-channels-light.png">檢視淺色原圖</a> · <a href="docs/assets/showcase-zh-TW-channels-dark.png">檢視深色原圖</a>
</p>

切換至要使用的專案，在「API 密钥」中為每個用戶端建立獨立的專案金鑰。每個用戶端只需取得自己的金鑰。

## 送出第一筆請求

如果閘道在 Docker 中執行，請先在主機上安裝 CLI。另開一個終端機，[以安全的方式將環境變數 `WIVRE_API_KEY` 設為專案金鑰](docs/zh-TW/clients.md)。請逐一執行下列指令。從 `wivre models` 的結果選擇支援 Chat Completions 的模型，以完整的模型 ID 取代 `MODEL_ID`，再依提示輸入簡短的問題。

> **請先確認供應商的費率。** 測試管道與送出實際請求都可能產生費用。

```sh
wivre models
wivre ask --model MODEL_ID
wivre usage --json
```

在總覽開啟「接入客户端」即可複製設定。若閘道部署於子路徑，請保留對應的路徑前綴。[查看用戶端設定範例](docs/zh-TW/clients.md)。

| 用戶端 | 本機閘道的基底網址 |
|---|---|
| Wivre CLI · Claude Code | `http://127.0.0.1:8090` |
| Codex · OpenAI SDK · Cursor | `http://127.0.0.1:8090/v1` |
| Gemini REST | `http://127.0.0.1:8090/v1beta` |

## 追蹤請求與核對用量

在「请求」中開啟一筆紀錄，查看閘道嘗試過的管道、每次嘗試所花的時間及已儲存的回覆。在「网关用量」中選取相同的專案與時段，核對請求數與用量紀錄。

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/showcase-zh-TW-usage-dark.png">
    <img src="docs/assets/showcase-zh-TW-usage-light.png" alt="閘道收到 3 筆請求，其中 2 筆成功，2 筆用量紀錄合計 120 個 token。" width="100%">
  </picture>
</p>

<p align="center">
  只有成功的兩筆請求回報用量，每筆 60 個 token，合計 120 個 token。<br>
  <a href="docs/assets/showcase-zh-TW-usage-light.png">檢視淺色原圖</a> · <a href="docs/assets/showcase-zh-TW-usage-dark.png">檢視深色原圖</a>
</p>

`wivre usage --json` 會顯示目前金鑰的累計用量，其中 `request_count` 代表用量紀錄筆數。缺少單價時，費用未知。若只有部分紀錄有單價，畫面顯示的是這些紀錄的費用小計。[瞭解請求與費用的計算方式](docs/zh-TW/gateway.md)。

## 指南與參考資料

| 工作項目 | 參考資料 |
|---|---|
| 維運閘道 | [路由與定價](docs/zh-TW/gateway.md) · [儲存空間](STORAGE.md) · [還原](RECOVERY.md) |
| 擴充供應商功能 | [第一個擴充套件](docs/zh-TW/extensions.md) · [供應商額度](docs/zh-TW/quota.md) · [掛鉤與頁面](docs/zh-TW/sdk.md) · [簽署與發佈](docs/zh-TW/publishing.md) |
| 連接用戶端 | [API 路徑](docs/zh-TW/reference.md) · [簡體中文專題資料](docs/zh/advanced.md) |
| 參與開發 | [原始碼指南](docs/zh-TW/development.md) · [建置說明](BUILDING.md) · [Android](android/README.md) · [回報問題](https://github.com/tinelese/wivre/issues/new/choose) · [私下通報安全問題](SECURITY.md) |

## Star History

<p align="center">在 <a href="https://www.star-history.com/?repos=tinelese%2Fwivre&amp;type=date&amp;legend=top-left">Star History</a> 查看 Wivre 在 GitHub 上的星號數量變化。</p>

<!-- live-chart -->
<p align="center">
  <a href="https://www.star-history.com/?repos=tinelese%2Fwivre&amp;type=date&amp;legend=top-left">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/chart?repos=tinelese/wivre&amp;type=date&amp;theme=dark&amp;legend=top-left">
      <img src="https://api.star-history.com/chart?repos=tinelese/wivre&amp;type=date&amp;legend=top-left" alt="Wivre 在 GitHub 上獲得的星號數量隨日期的變化。" width="560">
    </picture>
  </a>
</p>
<!-- /live-chart -->

## 致謝與授權

Wivre 以一份 [AxonHub 原始碼快照](MODIFICATIONS.md) 為基礎，目前由團隊獨立維護。原作者資訊與各元件的授權說明見 [NOTICE](NOTICE)，另請參閱[主要授權條款](LICENSE)、[LLM 模組授權條款](llm/LICENSE)與[前端第三方聲明](frontend/THIRD-PARTY-NOTICES.md)。
