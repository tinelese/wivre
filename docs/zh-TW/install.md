**[Wivre](README.md)**  /  [Wivre 使用指南](index.md)  /  01

[English](../en/install.md) · [简体中文](../zh/install.md) · [日本語](../ja/install.md) · [한국어](../ko/install.md) · [Español](../es/install.md) · **繁體中文** · [Français](../fr/install.md) · [Русский](../ru/install.md)

# 桌面版與 Android

請從 [GitHub Releases](https://github.com/tinelese/wivre/releases) 下載符合系統的檔案。沒有圖形介面的伺服器請選用[命令列](cli.md)套件。桌面版與 CLI 各自啟動獨立的閘道。

## 選擇安裝檔

**Windows x64** · 執行 `wivre-desktop-setup-1.0.0-beta31-amd64.exe` 為目前的使用者安裝。可攜版只需解壓縮檔名以 `windows-amd64-portable.zip` 結尾的壓縮檔，執行唯一的 `Wivre.exe`。圖示已內嵌。

按一下「**浏览**」即可開啟 Windows 內建的資料夾選擇視窗。選取上層資料夾後，安裝程式會加上 `Wivre` 子資料夾。若選取的資料夾已是同名，便直接沿用。取消選取會保留原本的路徑。

安裝版和可攜版都將本機資料庫、記錄和瀏覽器快取放在 `Wivre.exe` 旁的 `data` 資料夾。請選擇只有自己能存取且可寫入的位置。升級前從系統匣結束舊版並[備份資料](operations.md)。搬移程式時請一併移動資料夾。

**macOS** · 解壓縮檔名以 `macos-universal.zip` 結尾的檔案，將 `Wivre.app` 移到「應用程式」。Intel 與 Apple 晶片機型共用同一個套件。

**Linux x64** · 透過系統套件管理工具安裝桌面版 `.deb` 或 `.rpm`，或解壓縮 `wivre-desktop` 套件。從應用程式選單或以 `wivre-desktop` 指令啟動。

**Android 7.0 以上** · 請安裝符合裝置 ABI 的 `release.apk`。多數新手機使用 `arm64-v8a`，另有 `armeabi-v7a`、`x86_64` 與 `x86`。 從 Beta 32 起，正式套件名稱固定為 `io.github.tinelese.wivre`。先在舊偵錯版匯出備份並停止閘道，再於 Wivre 還原。確認後再移除舊版。 [Android APK](https://github.com/tinelese/wivre/releases/tag/android-v1.0.0-beta32)

## 驗證下載檔案

將 `FILE` 換成下載檔案的路徑，執行符合系統的指令。請在同版本的 `SHA256SUMS` 找出完整檔名，逐一核對雜湊值。

| | SHA-256 |
|---|---|
| Windows · PowerShell | `Get-FileHash -LiteralPath 'FILE' -Algorithm SHA256` |
| macOS | `shasum -a 256 'FILE'` |
| Linux | `sha256sum 'FILE'` |

**Beta 版簽章** · 桌面套件與 CLI 壓縮檔尚無正式發行簽章，macOS 版尚未通過 Apple 公證。 Android 發行套件使用固定的簽章憑證。雜湊值不符時請停止安裝。

## 本機與遠端閘道

**本機** · 桌面版與 Android 預設各自使用裝置上的 `127.0.0.1:18090`。桌面版可從系統匣選單開啟瀏覽器，登入本機管理介面。Android 透過前景服務執行閘道，可從通知停止。

選擇本機閘道後，桌面版與 Android 會先顯示啟動狀態，再進入工作區。啟動時的轉場會依照系統的減少動態效果設定調整。

**遠端** · 輸入可信任的 HTTPS 管理根網址，保留連接埠與子路徑，例如 `https://gateway.example.org/studio`。末尾不要加上 `/v1`。登入前請確認執行個體的身分。手機上的 `127.0.0.1` 只會指向手機本身。

## 在區域網路分享本機 API

**區域網路存取預設關閉。** 在桌面版或 Android 應用程式內，擁有者可從本機工作區首頁點選「局域网访问 · 已关闭」。個人與團隊檢視都有這個入口。一般瀏覽器和遠端工作區不會顯示。

桌面版點選首頁入口後，會在工作區直接開啟對話方塊。確認私人 IPv4 網路後點選「開啟分享」即可複製網址，也能在同一視窗停止分享。主視窗收起時可從系統匣操作。此功能需要啟用身分驗證的本機 HTTP 閘道。Android 請確認共用，並依提示授予本機網路權限。再次點選首頁入口可複製網址或停止共用，也可從執行中的本機閘道卡片操作。

將顯示的 `/v1` 網址複製給同一子網路的用戶端，並使用專用的專案金鑰。HTTP 會以明文傳送金鑰及內容，請只在信任的網路使用。管理畫面仍僅限本機。

在瀏覽器開啟顯示的網址或閘道根網址即可複製位址並查看模型清單指令。紅色表示已開啟，黑色表示已關閉，琥珀色提示錯誤原因及重試方式。

若 Windows 封鎖連線，請從「防火牆」選單允許私人網路，確認系統管理員提示。規則僅適用於本程式、TCP 連接埠及本機子網路。關閉共享會立即中斷連線，防火牆規則須從同一選單移除。其他系統可能要求允許傳入連線。切換網路前請關閉共享，Android 也會在網路變更時自動關閉。

## 檢查更新

在「设置 → 版本与更新」檢查已連線的閘道。開啟「包含 Beta 预发行版」即可接收測試版。啟用自動檢查後，開啟工作區時每天最多檢查一次。

**Windows** · 從 Beta 30 升級時，請先手動安裝一次 Beta 31。往後在本機工作區點選「更新 Wivre」，或從系統匣設定檢查更新。程式會下載並驗證新版本。備份後點選「安装并重启」，在原路徑取代 `Wivre.exe`。安裝前可以取消。遠端閘道、瀏覽器和其他平台仍使用發行頁面。

---

← [Wivre 使用指南](index.md)　 · 　[命令列](cli.md) →
