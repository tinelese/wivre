# Wivre for Android

[Downloads](https://github.com/tinelese/wivre/releases) · [Installation](../docs/en/install.md) · [简体中文](../docs/zh/install.md) · [All languages](../docs/index.md)

Run a private gateway on your Android device or connect to a trusted HTTPS server. Local mode works without a desktop app. Remote mode keeps the gateway database on the server.

## Install the beta

Android 7.0 or later is required. Choose a **debug APK** that matches the device’s supported ABI. Most current phones use `arm64-v8a`. The other builds target `armeabi-v7a`, `x86_64` and `x86`. With Android platform tools, `adb shell getprop ro.product.cpu.abilist` prints the supported list. Match the SHA-256 in the same release.

The Beta 29 trial uses `io.github.tinelese.wivre.debug.beta29` and a test certificate. Other betas can coexist with separate data. An unsigned release APK requires a distributor signature before installation. No production Android signing key is part of CI.

## Start and stop

1. In an older installation, stop the local gateway from its notification. Only one local gateway can use the default port.
2. In Wivre, start the local gateway. The foreground service binds to `127.0.0.1:18090`. Allow notifications to keep the stop action visible.
3. Choose a workspace and use the device identity. Add a [provider and project key](../docs/en/gateway.md). Apps on this device can use the address copied from **Connect a client**.
4. To stop, use the notification or return to the instance list and choose **Stop gateway**. Android may stop the process under pressure. Wivre does not restart it at boot.

## Share with a nearby client

LAN access starts off. Start the local gateway and use **Enable LAN access** on its card. Grant the local network permission if Android asks. On a trusted Wi-Fi or Ethernet network, use the displayed URL and a separate project key on a client in the same IPv4 subnet. HTTP transmits content and keys without encryption. The management interface stays local. **Stop LAN access**, stopping the gateway or a network change ends sharing.

The app includes English, Simplified Chinese, Japanese, Korean, Spanish, Russian and French. Android 13 and later can set a separate language for Wivre in system settings.

## Connect to an existing gateway

Enter the HTTPS root with any deployment prefix, without `/v1`. Check the identity before signing in. A change of identity needs confirmation. Update Android System WebView if the installed version lacks profile isolation. If a second profile cannot be isolated, use a separate browser.

## Back up before switching versions

As owner, open **Settings → Backup & restore** and choose what to export. Use a private destination outside the app. Supported WebViews open the Android [document picker](https://developer.android.com/training/data-storage/shared/documents-files) and confirm a successful save only after reading the file back. A cancelled, incomplete or unverified file cannot replace the original. Test restoration in isolation before uninstalling or clearing data. An export can contain credentials and omits some instance state. See [Recovery](../docs/operations/RECOVERY.md).

The WebView disables general file and content access. On supported versions, the active gateway’s backup page uses [origin-scoped messages](https://developer.android.com/develop/ui/views/layout/webapps/native-api-access-jsbridge) for export. The system picker chooses the destination. The page receives progress acknowledgements and the result. The restore picker grants access only to the chosen document.

[Build and emulator checks](../docs/development/BUILDING.md) · [Historical screenshots](../docs/design/WIVRE-DESIGN.md) · [Verification boundaries](../docs/releases/WIVRE-STATUS.md)
