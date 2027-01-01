**[Wivre](../../README.md)**  /  [Wivre guide](index.md)  /  01

**English** · [简体中文](../zh/install.md) · [日本語](../ja/install.md) · [한국어](../ko/install.md) · [Español](../es/install.md) · [繁體中文](../zh-TW/install.md) · [Français](../fr/install.md) · [Русский](../ru/install.md)

# Desktop and Android

Beta 29 is a preview build. The public downloads, Docker examples and server install commands use Beta 28 until the next release. The new controls below require Beta 29.

Download the file for your system from [GitHub Releases](https://github.com/tinelese/wivre/releases). For a headless machine, use the [Command line](cli.md) package. The desktop launcher and CLI each start their own gateway.

## Choose a package

**Windows x64** · Run `wivre-desktop-setup-1.0.0-beta29-amd64.exe` to install for the current user. For the portable version, extract the single `Wivre.exe` from the archive ending in `windows-amd64-portable.zip`. Icons are embedded.

**Browse** opens the Windows folder picker. Select a parent directory and Wivre adds a single `Wivre` subfolder. Selecting an existing folder of that name keeps the path. Cancel leaves the field unchanged.

**macOS** · Unzip `macos-universal.zip` and move `Wivre.app` to Applications. The same package runs on Intel and Apple silicon.

**Linux x64** · Use the desktop `.deb` or `.rpm` with your package manager, or extract the `wivre-desktop` tarball. Launch from the application menu or run `wivre-desktop`.

**Android 7.0+** · Match the device ABI. Most recent phones use `arm64-v8a`. The alternatives are `armeabi-v7a`, `x86_64` and `x86`. Install the matching `debug.apk`. Beta29 uses `io.github.tinelese.wivre.debug.beta29` with its own data. Stop the previous gateway from its notification before starting the new one.

## Verify the download

Compare the result with the exact filename in `SHA256SUMS` from the same release. Replace `FILE` with the downloaded path. Use the command for your system.

| | SHA-256 |
|---|---|
| Windows · PowerShell | `Get-FileHash -LiteralPath 'FILE' -Algorithm SHA256` |
| macOS | `shasum -a 256 'FILE'` |
| Linux | `sha256sum 'FILE'` |

**Beta signing** · Desktop packages and CLI archives carry no production publisher signature. The macOS build has no Apple notarization. Android test APKs use a debug certificate. A `release-unsigned.apk` requires the distributor’s signing key before installation. If the checksum differs, stop.

## Local and remote gateways

**Local** · Desktop and Android default to `127.0.0.1:18090` on their respective devices. On desktop, use the tray menu to open the local console in your browser. Android runs the gateway as a foreground service with a stop action in its notification.

**Remote** · Enter the trusted HTTPS root, including the port and any prefix, such as `https://gateway.example.org/studio`. Leave off `/v1`. Check the instance identity before signing in. On a phone, `127.0.0.1` points to the phone itself.

**LAN access is off at startup.** Start the local gateway. On desktop, open the tray panel, choose Settings and enable LAN access on the intended private IPv4 network. On Android, use the LAN button on the running gateway card and grant local network access if prompted. Copy the displayed address to a client on the same subnet. Use a dedicated project key. Only share on trusted networks because HTTP sends keys and content in clear text. Administration stays on the device.

If Windows blocks access, the private network button requests administrator approval for this app, TCP port and local subnet. Turn off sharing to disconnect clients immediately. The firewall rule remains until you remove it with the separate button. Other systems may ask you to approve incoming connections. Stop sharing before changing networks. Android also stops sharing when the network changes.

## Check for updates

Open **Settings → Version & updates** to check the connected gateway. Enable **Include beta releases** for previews. An optional check runs on opening Wivre at most once a day. The desktop panel checks the local app even while you manage a remote gateway. Open the release notes and install the matching package after a backup.

---

← [Wivre guide](index.md)　 · 　[Command line](cli.md) →
