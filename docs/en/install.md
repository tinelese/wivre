**[Wivre](../../README.md)**  /  [Wivre guide](index.md)  /  01

**English** · [简体中文](../zh/install.md) · [日本語](../ja/install.md) · [한국어](../ko/install.md) · [Español](../es/install.md) · [繁體中文](../zh-TW/install.md) · [Français](../fr/install.md) · [Русский](../ru/install.md)

# Desktop and Android

Download the file for your system from [GitHub Releases](https://github.com/tinelese/wivre/releases). For a headless machine, use the [Command line](cli.md) package. The desktop launcher and CLI each start their own gateway.

## Choose a package

**Windows x64** · Run `wivre-desktop-setup-1.0.0-beta31-amd64.exe` to install for the current user. For the portable version, extract the single `Wivre.exe` from the archive ending in `windows-amd64-portable.zip`. Icons are embedded.

**Browse** opens the Windows folder picker. Select a parent directory and Wivre adds a single `Wivre` subfolder. Selecting an existing folder of that name keeps the path. Cancel leaves the field unchanged.

Both editions use `data` beside `Wivre.exe` for the local database, logs and browser cache. Choose a private, writable folder. Exit the previous version from the tray and [back up the profile](operations.md) before upgrading. Move the whole folder if you relocate Wivre.

**macOS** · Unzip `macos-universal.zip` and move `Wivre.app` to Applications. The same package runs on Intel and Apple silicon.

**Linux x64** · Use the desktop `.deb` or `.rpm` with your package manager, or extract the `wivre-desktop` tarball. Launch from the application menu or run `wivre-desktop`.

**Android 7.0+** · Match the device ABI. Most recent phones use `arm64-v8a`. The alternatives are `armeabi-v7a`, `x86_64` and `x86`. Install the matching `release.apk`. From Beta 32 the signed package is `io.github.tinelese.wivre`. Export a backup in the old debug app, stop its gateway, then restore in Wivre. Keep the original until you verify the restore. [Android APK](https://github.com/tinelese/wivre/releases/tag/android-v1.0.0-beta32)

## Verify the download

Compare the result with the exact filename in `SHA256SUMS` from the same release. Replace `FILE` with the downloaded path. Use the command for your system.

| | SHA-256 |
|---|---|
| Windows · PowerShell | `Get-FileHash -LiteralPath 'FILE' -Algorithm SHA256` |
| macOS | `shasum -a 256 'FILE'` |
| Linux | `sha256sum 'FILE'` |

**Beta signing** · Desktop packages and CLI archives carry no production publisher signature. The macOS build has no Apple notarization. Android release APKs use a fixed signing certificate. If the checksum differs, stop.

## Local and remote gateways

**Local** · Desktop and Android default to `127.0.0.1:18090` on their respective devices. On desktop, use the tray menu to open the local console in your browser. Android runs the gateway as a foreground service with a stop action in its notification.

After you select the local gateway, the desktop and Android apps show startup status while opening the workspace. The transition follows the system’s reduced motion setting.

**Remote** · Enter the trusted HTTPS root, including the port and any prefix, such as `https://gateway.example.org/studio`. Leave off `/v1`. Check the instance identity before signing in. On a phone, `127.0.0.1` points to the phone itself.

## Share the local API

**LAN access is off at startup.** In the desktop or Android app, the owner can select **LAN access · Off** on the local workspace home page in either personal or team view. The shortcut is hidden in a browser or a remote workspace.

On desktop, Home opens a dialog over your workspace. Check the private IPv4 network, then choose **Start sharing**. Copy the address there or choose **Stop sharing**. You can still use the tray while the workspace is closed. A local HTTP gateway with authentication is required. On Android, confirm sharing and grant local network access if prompted. Tap the shortcut again to copy the address or stop sharing. The running gateway card offers the same controls.

Copy the displayed `/v1` address to a client on the same subnet and use a dedicated project key. Share only on trusted networks because HTTP sends keys and content in clear text. Administration stays on the device.

Open the displayed address or the gateway root in a browser to copy the base URL and see a model list command. Red means on, black means off. Amber shows the reason sharing failed or stopped and how to retry.

If Windows blocks access, choose **Firewall → Allow private network** to request administrator approval for this app, TCP port and local subnet. Turn off sharing to disconnect clients immediately. The firewall rule remains until you choose **Firewall → Remove rule**. Other systems may ask you to approve incoming connections. Stop sharing before changing networks. Android also stops sharing when the network changes.

## Check for updates

Use **Settings → Version & updates** for the connected gateway. Turn on **Include beta releases** for betas. With automatic checks enabled, opening the workspace checks at most once a day.

**Windows** · Install Beta 31 manually once when coming from Beta 30. For subsequent updates, choose **Update Wivre** in the local workspace or check in the tray settings. Wivre downloads and verifies the new version. Back up your data, then choose **Install and restart** to replace `Wivre.exe` in place. You can cancel before installation. Remote gateways, web browsers and other platforms still use the release page.

---

← [Wivre guide](index.md)　 · 　[Command line](cli.md) →
