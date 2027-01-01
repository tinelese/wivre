**[Wivre](README.md)**  /  [Wivre 使用指南](index.md)  /  06

[English](../en/operations.md) · [简体中文](../zh/operations.md) · [日本語](../ja/operations.md) · [한국어](../ko/operations.md) · [Español](../es/operations.md) · **繁體中文** · [Français](../fr/operations.md) · [Русский](../ru/operations.md)

# 備份與還原

**升級前，請將舊程式與同一時間點的一致性資料副本一起保留。** Wivre 首次開啟資料庫時可能轉換早期 Wivre 記錄。程式會拒絕開啟其他閘道的資料庫。全新安裝請選擇空白的 Wivre 資料目錄。

## 應保留的資料

| Wivre Desktop | SQLite |
|---|---|
| Windows | `Wivre.exe` → `data` |
| macOS | `~/Library/Application Support/Wivre` |
| Linux | `~/.config/wivre-desktop` |

**桌面版**除了關閉視窗，還要從系統匣結束程式。請複製完整的個人資料目錄，包含 `config.yml`、`owner.secret` 和實際使用的資料庫。檢查 DSN 是否指向自訂路徑或外部伺服器。請比照密碼保護副本。換機時先調整副本中的絕對路徑再啟動。

**Windows** · 預設資料夾為空時，首次啟動會複製可辨識的 `%APPDATA%\Wivre` 資料和預設的 `%LOCALAPPDATA%\Wivre\WebView2` 快取，保留原件，不合併工作區。若要隔離還原，將 `WIVRE_DESKTOP_DATA_DIR` 設為本機磁碟上的私人可寫入絕對路徑，即可略過舊資料匯入。另請檢查 `WEBVIEW2_USER_DATA_FOLDER` 設定。

**Android** · 請保留舊版應用程式與資料。各 Beta 偵錯版使用獨立的設定檔。先將備份儲存到應用程式以外的位置，確認能還原後再考慮清除資料或解除安裝。若檔案選擇器未開啟，請保留原始資料並使用已驗證的外部備份。遠端模式請在伺服器上備份。

「备份与恢复」僅匯出選取的類別，檔案可能含有憑證。不含擴充功能安裝記錄、KV 與執行個體的 JWT 密鑰。請另存完整資料庫、外部物件及自有簽署金鑰。加密備份並驗證每份副本。

## 演練還原與回復舊版

1. 複製檔案前先停止寫入。執行中的 SQLite 請用[線上備份](https://sqlite.org/backup.html)。只複製 `wivre.db` 可能遺漏仍在 [WAL](https://sqlite.org/wal.html) 中的交易。PostgreSQL 與 MySQL 請依各自的一致性備份程序操作。

2. 還原至獨立目錄或資料庫並使用不同連接埠。逐項確認衝突處理方式。略過會保留現有項目，覆寫則會取代它。核對登入、專案、管道、擴充功能狀態、累計用量與一筆已儲存的回覆。

3. 回復舊版時，先停止新版並保留新版資料庫以供核對。另複製一份升級前快照，再以舊程式開啟。請勿使用舊版直接開啟已升級的資料庫。切換後新增的資料需另行核對。

## 儲存空間與疑難排解

「**存储与清理**」 · 建議先選平衡模式。記錄範圍、保留期限與壓縮偏好分開設定。變更壓縮只影響新寫入的資料。清理前請先看預估範圍。SQLite 可重複使用的頁面已計入主檔，清理後檔案大小可能不變。

**錯誤 `30000`** · 依追蹤 ID 與時間找到請求。檢查失敗的嘗試、API 格式、模型與欄位後再重試。單憑錯誤碼無法判斷原因。請在 [Issues](https://github.com/tinelese/wivre/issues/new/choose) 提交已去除敏感資訊的重現步驟、版本及平台。安全問題請[私下回報](../../.github/SECURITY.md)。

---

← [管道、路由與用量](gateway.md)　 · 　[開發擴充功能](extensions.md) →
