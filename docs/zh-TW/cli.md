**[Wivre](README.md)**  /  [Wivre 使用指南](index.md)  /  02

[English](../en/cli.md) · [简体中文](../zh/cli.md) · [日本語](../ja/cli.md) · [한국어](../ko/cli.md) · [Español](../es/cli.md) · **繁體中文** · [Français](../fr/cli.md) · [Русский](../ru/cli.md)

# 命令列

同一個 `wivre` 執行檔既能啟動含網頁管理介面的閘道，也可作為用戶端。`models` 等指令只執行一次。連接現有閘道時，直接設定 `WIVRE_URL`，略過初始化。

## 在本機啟動

從[發行頁面](https://github.com/tinelese/wivre/releases)下載適合平台的 `wivre-cli` 並解壓縮。macOS 選 `darwin`，x64 選 `amd64`，Apple 晶片與 ARM64 選 `arm64`。範例假設 `wivre` 已加入 `PATH`。在解壓縮的資料夾中請使用 `./wivre` 或 `.\wivre.exe`。

```sh
wivre init
wivre config validate
wivre serve
```

請在新的私人目錄執行以上指令。`init` 只建立一次 `config.yml`。開啟 `http://127.0.0.1:8090/` 設定擁有者。按 Ctrl+C 停止。下次回到相同目錄執行 `wivre serve` 即可。即使指定 `--config FILE`，相對路徑 `wivre.db` 仍以工作目錄為準。

> 不帶參數執行 `wivre` 也會啟動服務。沒有設定檔或環境變數覆寫時，預設監聽 `0.0.0.0:8090`。初始設定檔將範圍限制在本機。請先確認環境變數再啟動。

**8090 已被占用？** 在互動終端機執行 `wivre` 或 `wivre serve`，依提示輸入 1 到 65535 的其他連接埠。若有其他執行個體可能正在使用同一資料庫，輸入 `q` 取消。選擇只在本次啟動生效。用 `--url` 或 `WIVRE_URL` 指定啟動時顯示的實際位址。明確指定 `--config`、設定 `WIVRE_SERVER_PORT`、使用 PID 檔案、JSON 模式或非互動執行時不會詢問。

## 連接現有閘道

```sh
wivre status --url http://127.0.0.1:8090
wivre doctor --url http://127.0.0.1:8090 --json
```

要連線至同一台電腦的 Wivre Desktop，請將兩個指令的連接埠都改為 `18090`。後續指令可設定 `WIVRE_URL`。

請使用不含 `/v1` 的閘道根網址。`--url` 優先於 `WIVRE_URL`。也可改用 `--config FILE` 選擇本機監聽位址，此時會忽略 `WIVRE_URL`。遠端須使用 HTTPS，僅回送位址允許 HTTP。CLI 不跟隨重新導向。只有以下三個指令會傳送專案金鑰。

另開終端機，將 **Wivre 專案金鑰**安全地設為 `WIVRE_API_KEY`，視需要設定 `WIVRE_URL`。將 `MODEL_ID` 換成 `models` 傳回的完整 ID。送出提示詞可能產生費用。

```sh
wivre models
wivre ask --model MODEL_ID
wivre usage --json
```

## 指令與指令碼

| 指令 | 用途 |
|---|---|
| `wivre status` | 健康狀態、版本與執行時間 |
| `wivre doctor` | 另查擁有者是否已設定 |
| `wivre models` | 目前金鑰可用的模型 ID，每行一個 |
| `wivre usage` | 目前金鑰的累計用量筆數、token 數與已知費用 |
| `wivre ask --model ID` | 透過 Chat Completions 送出一筆文字請求 |
| `wivre version` · `wivre build-info` | 離線查看本機版本與建置資訊 |
| `wivre version --check --beta` | 查詢含 Beta 的公開版本。只查正式版用 `--stable` |
| `wivre help COMMAND` | 查看指定指令的選項 |

`ask` 在互動終端機讀取一行，或從管線讀取最多 1 MiB 的 UTF-8 文字。用戶端只送出一筆非串流請求，閘道仍可能依路由原則向上游重試。`--timeout` 在 `ask` 預設為 `2m`，其他閘道查詢為 `5s`，上限為 `1h`。

指令碼可傳入 `--json`。成功結果寫到標準輸出，錯誤寫到標準錯誤。結束碼 `0` 代表成功、`1` 代表執行失敗、`2` 代表引數有誤。`version --check` 的 JSON 包含 `has_update`。找到新版也算檢查成功。

```sh
wivre config get server.port
wivre config preview --json
wivre config validate --config ./config.yml
wivre version --check --json
```

`config validate` 在本機檢查設定，不連線至資料庫。`preview` 會遮蔽已知憑證與連線字串，分享前仍需檢查其他私人資訊。`WIVRE_*` 的優先順序高於設定檔。在 Unix 上，`wivre reload` 需要已載入的設定檔及 `server.pid_file`，僅通知閘道重新載入 IP 存取規則。其他變更須重新啟動。

## 使用安裝指令碼

若要以指令碼管理 CLI，請在解壓縮目錄中，使用實際執行服務的帳號，指定版本並執行對應平台的指令。`WIVRE_HOME` 指定資料目錄，`WIVRE_BIN_DIR` 指定程式目錄。安裝程式驗證封存檔後，閘道仍維持停止狀態。

| Linux · macOS | Windows · PowerShell |
|---|---|
| `bash ./deploy/install.sh v1.0.0-beta32` | `.\deploy\install.ps1 v1.0.0-beta32` |

離線操作時，請將 `WIVRE_ARTIFACT_DIR` 指向存放 CLI 原始壓縮檔與同版 `SHA256SUMS` 的目錄，並指定版本。請使用同目錄下的 `start`、`stop`、`restart`。執行 `upgrade` 前先停止該執行個體並[備份](operations.md)。各步驟使用相同的目錄變數。

---

← [桌面版與 Android](install.md)　 · 　[Docker 與 Kubernetes 部署](deploy.md) →
