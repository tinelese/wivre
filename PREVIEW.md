# Wivre preview and recovery

## Beta26 candidate

[Build d4cd6620ef](https://github.com/tinelese/wivre-recovery/actions/runs/52864680220) · [Checksums](docs/beta26/SHA256SUMS) · [Evidence](docs/beta26/verification.json) · [Installation video](docs/beta26/setup-flow.mp4) · [Screenshots](WIVRE-DESIGN.md) · [Verification](WIVRE-STATUS.md)

Back up the application, credentials, configuration, external objects and complete data directory before upgrading. Test a separate copy. Wivre converts Beta23 history and updates indexes when necessary. To roll back, open a separate pre-upgrade snapshot with the old binary. Wivre rejects AxonHub databases. Switching the desktop database preserves the old database without transferring its contents.

The channel editor keeps connection and model choices together. In a native Responses WebSocket channel, enable **Reuse verified image history** only when the upstream supports `previous_response_id`. For Codex, select the WebSocket preference. The gateway can reuse an exact, verified image prefix on the same connection. Changed or ambiguous history retains the original payload.

The [matched 412-turn loopback replay](https://github.com/tinelese/wivre-recovery/actions/runs/52864748623) reduced upstream traffic from 507,923,435 to 2,030,070 bytes. Both builds received 507,325,549 client bytes per replay. Timing, token caching, storage usage and network volume are separate metrics. No live provider, production data or paid account was used.

In a [separate large-image run](https://github.com/tinelese/wivre-recovery/actions/runs/52864685903), both clients sent 6,847,115,686 JSON bytes over 412 turns. The gateway sent 6,847,797,172 and 25,353,147 TCP bytes upstream respectively. [Client-side continuation](https://github.com/tinelese/wivre-recovery/actions/runs/52864691147) requires a cooperating client. [Reconnect checks](https://github.com/tinelese/wivre-recovery/actions/runs/52862831004) confirmed that a live session can outgrow the 64 MiB recovery budget. Preserve the conversation before switching connections.

Windows Server showed background transmission. The local Windows 11 Acrylic effect still needs device verification. Android release APKs are unsigned. Upgrade checks used an ephemeral signer. Debug builds keep separate data across versions.

---

## Beta25 candidate

[Candidate cdf59306e7](https://github.com/tinelese/wivre-recovery/actions/runs/52728060357) · [Download hashes](docs/beta25/SHA256SUMS) · [Measurements](docs/beta25/verification.json) · [Installer recording](docs/beta25/setup-flow.mp4) · [Gallery](WIVRE-DESIGN.md) · [Verification by platform](WIVRE-STATUS.md)

Back up the application, data directory, settings and external objects together. Open a separate copy first. The gateway converts Wivre Beta23 history and rejects databases belonging to AxonHub. To roll back, use a separate copy of the original snapshot. Beta24 local budgets no longer affect routing. See [recovery](RECOVERY.md).

The five sections of the channel editor retain draft changes and leave existing credentials untouched when changing other fields. The gateway looks up known model prices automatically and leaves unmatched models unpriced. A [provider extension](docs/en/development/plugins.md#query-a-provider-balance) can describe a read-only balance endpoint. The tests use a loopback HTTPS provider. A narrowly matched Responses 400 error is eligible for a single replay before output if full history and the retry policy allow it. The exact upstream rejection has not been reproduced with a live account.

The [Windows test](https://github.com/tinelese/wivre-recovery/actions/runs/52731176400) covers the installed package, folder selection, desktop dragging and restoration. The [animation fixture](https://github.com/tinelese/wivre-recovery/actions/runs/52727422248) tracks light and shadow while progress is stationary. Windows Server uses the opaque fallback. Windows 11 desktop transparency still needs a physical check.

The package passed 639 web unit tests and 188 browser checks. The [large synthetic run](https://github.com/tinelese/wivre-recovery/actions/runs/52731182932) replayed 33,000 request and reply pairs after an offline copy, checked usage totals and reopened an independent pre-upgrade snapshot with Beta23. Debug APKs keep separate app data. Release upgrades used temporary test signatures on emulators. Distribution signing, physical OEM devices and real provider accounts remain unverified.

Earlier results follow.

## Beta23 candidate

[Candidate b442edccdb](https://github.com/tinelese/wivre-recovery/actions/runs/52652277371) · [SHA-256 manifest](docs/beta23/SHA256SUMS) · [Verified measurements](docs/beta23/verification.json) · [Installer and workspace gallery](WIVRE-DESIGN.md) · [Downloads and verification](WIVRE-STATUS.md)

The installer follows Windows contrast settings while retaining the folder picker, selected path and keyboard navigation. Native UI Automation checks cover four controls on the first page and nine in the picker. The [rendering fixture](https://github.com/tinelese/wivre-recovery/actions/runs/52644163177) also covers Chinese strings, enlarged text, motion preferences and installation details. The Chinese strings were exercised on an English Windows runner. The storage menu, switches and keyboard focus are also checked under Chromium forced colors. Expanded model details distinguish reasoning support, the default reasoning setting, an unreported price and a zero price.

The [sidebar test](https://github.com/tinelese/wivre-recovery/actions/runs/52659924533) ran the verified candidate with a project named Wivre Desktop. Across six changes and 186 Chromium samples the label retained its position and its opacity changed monotonically. The brand remained stable at each tested width.

The candidate passed both type checks, 635 web unit tests, 188 browser checks, 63 workspace views and 45 touch cases. The text scaling audit covered 102 views. All five desktop hosts updated Beta22 to Beta23, restarted and verified independent restoration. Tests used synthetic profiles. The [Beta22 large-database run](https://github.com/tinelese/wivre-recovery/actions/runs/52638611254) read back all 33,000 synthetic request and reply pairs. A separate Beta23 rehearsal checked pause, resume and rollback with 18 pairs. See [storage and performance](STORAGE.md) for the gateway comparison and scope.

Android debug betas use distinct package names. Keep the previous installation to keep its data. For a separate upgrade rehearsal, each hosted emulator signed both release builds with one disposable key. API 24, 35 and 37.2 exercised an in-place replacement, retained settings and gateway identity, brief background checks and manual restart. No signed release APK or signing key was uploaded. Release signing, OEM power management, interactive screen-reader use, notarization and production migration remain outside these checks.

[Windows](https://github.com/tinelese/wivre-recovery/actions/runs/52655050987) · [Ubuntu](https://github.com/tinelese/wivre-recovery/actions/runs/52655086919) · [macOS 15](https://github.com/tinelese/wivre-recovery/actions/runs/52655045213) · [macOS 26](https://github.com/tinelese/wivre-recovery/actions/runs/52655057330) · [macOS 26 Intel](https://github.com/tinelese/wivre-recovery/actions/runs/52655092653) · [API 24](https://github.com/tinelese/wivre-recovery/actions/runs/52655081113) · [API 35](https://github.com/tinelese/wivre-recovery/actions/runs/52655069156) · [API 35 tablet](https://github.com/tinelese/wivre-recovery/actions/runs/52655063243) · [API 24 release upgrade](https://github.com/tinelese/wivre-recovery/actions/runs/52655104348) · [API 35 release upgrade](https://github.com/tinelese/wivre-recovery/actions/runs/52655098208) · [API 37.2 release upgrade](https://github.com/tinelese/wivre-recovery/actions/runs/52655111706) · [Text scaling and contrast](https://github.com/tinelese/wivre-recovery/actions/runs/52655074522) · [Migration](https://github.com/tinelese/wivre-recovery/actions/runs/52655118090) · [Serial regression](https://github.com/tinelese/wivre-recovery/actions/runs/52655125801)

## Beta22 candidate

[Candidate d308fe438e](https://github.com/tinelese/wivre-recovery/actions/runs/52614594217) · [SHA-256 manifest](docs/beta22/SHA256SUMS) · [Installer and workspace gallery](WIVRE-DESIGN.md) · [Downloads and verification](WIVRE-STATUS.md)

Choose a feature in a full phone dock and tap the shortcut you want to replace. The new feature keeps the same position. Cancelling leaves all three shortcuts in place. The sidebar and desktop toolbar use the same permission-filtered catalog as All features.

The installer follows the Windows UI language and message font. Chinese language settings select Simplified Chinese and other languages use English. The English Windows host exercised the distributed installer and its directory chooser. A [separate rendering fixture](https://github.com/tinelese/wivre-recovery/actions/runs/52613986794) checked Chinese, 150% text scaling, keyboard navigation, the expandable log and both Windows animation settings.

635 web unit tests passed. Browser verification included 188 checks, 62 workspace views and 45 touch cases. The separate readability audit covered 102 views. Five desktop environments verified updating from Beta21, restarting and restoring an independent profile. The debug APK was exercised on API 24 and 35 phone emulators and an API 35 tablet emulator. The Beta22 debug package has a separate app identity. Preserve the previous installation and back up its data. Release APKs are unsigned. Physical devices, production data and distribution signing remain outside these checks.

[Windows](https://github.com/tinelese/wivre-recovery/actions/runs/52617550492) · [Ubuntu](https://github.com/tinelese/wivre-recovery/actions/runs/52617590076) · [macOS 15](https://github.com/tinelese/wivre-recovery/actions/runs/52617543909) · [macOS 26](https://github.com/tinelese/wivre-recovery/actions/runs/52617556501) · [macOS 26 Intel](https://github.com/tinelese/wivre-recovery/actions/runs/52617596484) · [Android API 24](https://github.com/tinelese/wivre-recovery/actions/runs/52617583379) · [Android API 35](https://github.com/tinelese/wivre-recovery/actions/runs/52617570453) · [API 35 tablet](https://github.com/tinelese/wivre-recovery/actions/runs/52617563608) · [Readability](https://github.com/tinelese/wivre-recovery/actions/runs/52617576996)

## Beta21 candidate

[Candidate db36daa4b7](https://github.com/tinelese/wivre-recovery/actions/runs/52599716339) · [SHA-256 manifest](docs/beta21/SHA256SUMS) · [Install screens, navigation and settings](https://github.com/tinelese/wivre-recovery/blob/dcbafc38014f64d2505af5ee1ef3d69188ac36a2/WIVRE-DESIGN.md) · [Downloads and scope](WIVRE-STATUS.md)

Windows setup and its folder picker follow the Windows UI language and message font. Chinese UI languages select Simplified Chinese. Other locales use English. The release candidate was exercised on an English Windows runner. A [separate rendering fixture](https://github.com/tinelese/wivre-recovery/actions/runs/52589763024) covered the Chinese panels and app-in-use responses.

Windows, Ubuntu, macOS 15 and both Mac architectures on macOS 26 were exercised with a Beta20 update, restart and isolated profile restore. Android tests used the candidate debug APK on API 24 and 35 phones and an API 35 tablet emulator. The tablet fallback is limited to WebView 124.0.6367.219 at a smallest width of 600 dp or more. The distributed build rejected an untrusted test certificate. A separate QA package exercised the trusted test service. Debug APKs use a separate app identity from Beta20. Preserve the previous installation and back up its data. Release APKs are unsigned. Physical devices, production data and public signing remain outside these checks.

The browser suite recorded 188 checks, 59 workspace views and 45 touch cases. A separate audit covered 102 text sizing and contrast views. The Beta21 review archive contains the gallery and build evidence. The root PREVIEW.json and PREVIEW.SHA256SUMS are historical records.

[Windows](https://github.com/tinelese/wivre-recovery/actions/runs/52602568901) · [Ubuntu](https://github.com/tinelese/wivre-recovery/actions/runs/52602615761) · [macOS 15](https://github.com/tinelese/wivre-recovery/actions/runs/52602560879) · [macOS 26](https://github.com/tinelese/wivre-recovery/actions/runs/52602575952) · [macOS 26 Intel](https://github.com/tinelese/wivre-recovery/actions/runs/52602624530) · [Android API 24](https://github.com/tinelese/wivre-recovery/actions/runs/52602607645) · [Android API 35](https://github.com/tinelese/wivre-recovery/actions/runs/52602590687) · [API 35 tablet](https://github.com/tinelese/wivre-recovery/actions/runs/52602583470) · [Readability](https://github.com/tinelese/wivre-recovery/actions/runs/52602599689)

## Beta20 candidate

[Build ae3e64acb5](https://github.com/tinelese/wivre-recovery/actions/runs/52492925056) · [Checksums](docs/beta20/SHA256SUMS) · [UI captures and workspace guide](WIVRE-DESIGN.md)

Five desktop environments rehearsed upgrade from Beta19 with a synthetic profile and restored a separate backup copy. The Windows test ran the distributed installer and checked button styling and title-bar dragging. Android API 24 and 35 tested the exact debug APKs. Beta20 Android debug installs alongside Beta19 with a separate sandbox. The release APKs remain unsigned. These runs do not establish OEM launcher behavior, battery life, Android in-place upgrade or production provider compatibility.

[Windows](https://github.com/tinelese/wivre-recovery/actions/runs/52495614539) · [Ubuntu](https://github.com/tinelese/wivre-recovery/actions/runs/52495635713) · [macOS 15](https://github.com/tinelese/wivre-recovery/actions/runs/52495643142) · [macOS 26](https://github.com/tinelese/wivre-recovery/actions/runs/52495650081) · [Intel macOS 26](https://github.com/tinelese/wivre-recovery/actions/runs/52495657070) · [Android API 24](https://github.com/tinelese/wivre-recovery/actions/runs/52495629051) · [Android API 35](https://github.com/tinelese/wivre-recovery/actions/runs/52495621559)

The Beta20 review archive includes the matching build evidence and package digests. The top-level PREVIEW.json and PREVIEW.SHA256SUMS still describe the archived Beta9 build.

## Beta19 candidate

[Build b85e313](https://github.com/tinelese/wivre-recovery/actions/runs/52481747039) · [Workspace and Android screenshots](WIVRE-DESIGN.md)

The Windows, macOS and Linux tests used the Beta18 profile rehearsal with an isolated backup. Android debug packages install separately. Release APKs are unsigned. Use each artifact’s SHA256SUMS for this candidate. PREVIEW.json and PREVIEW.SHA256SUMS describe the archived Beta9 build.

[Windows](https://github.com/tinelese/wivre-recovery/actions/runs/52484907792) · [Ubuntu](https://github.com/tinelese/wivre-recovery/actions/runs/52484913747) · [macOS 15](https://github.com/tinelese/wivre-recovery/actions/runs/52484920034) · [macOS 26](https://github.com/tinelese/wivre-recovery/actions/runs/52484925958) · [Intel macOS 26](https://github.com/tinelese/wivre-recovery/actions/runs/52484932682) · [Android API 24](https://github.com/tinelese/wivre-recovery/actions/runs/52484945479) · [Android API 35](https://github.com/tinelese/wivre-recovery/actions/runs/52484939700)

## Beta16 candidate

[Build 3361e26](https://github.com/tinelese/wivre-recovery/actions/runs/52435740009) includes channel sections, split routing previews, role filters and request inspection. Choose the debug APK for evaluation. It installs alongside Beta15 with separate data. Release APKs are unsigned.

### Platform verification runs

[Windows](https://github.com/tinelese/wivre-recovery/actions/runs/52438639206) · [Ubuntu](https://github.com/tinelese/wivre-recovery/actions/runs/52438643730) · [macOS 15](https://github.com/tinelese/wivre-recovery/actions/runs/52438648139) · [macOS 26](https://github.com/tinelese/wivre-recovery/actions/runs/52438652943) · [Intel macOS 26](https://github.com/tinelese/wivre-recovery/actions/runs/52438656969) · [Android API 24](https://github.com/tinelese/wivre-recovery/actions/runs/52438661220) · [Android API 35](https://github.com/tinelese/wivre-recovery/actions/runs/52438665390)

## Beta15 candidate

[Build 1f15cbf](https://github.com/tinelese/wivre-recovery/actions/runs/52332233612) contains four Android splits and Windows, Linux and macOS packages. Release APKs remain unsigned. Use the debug APK for evaluation.

Hosted checks of the same Beta15 candidate passed on [Windows](https://github.com/tinelese/wivre-recovery/actions/runs/52336628987), [Ubuntu](https://github.com/tinelese/wivre-recovery/actions/runs/52336636613), [macOS 15](https://github.com/tinelese/wivre-recovery/actions/runs/52336644053), [macOS 26](https://github.com/tinelese/wivre-recovery/actions/runs/52336649945), [Intel macOS 26](https://github.com/tinelese/wivre-recovery/actions/runs/52336657705), [Android API 24](https://github.com/tinelese/wivre-recovery/actions/runs/52336665142) and [Android API 35](https://github.com/tinelese/wivre-recovery/actions/runs/52336673244).

## Beta13 verification

[Candidate a3fd96a366](https://github.com/tinelese/wivre-recovery/actions/runs/52279006702) passed 188 browser checks, 45 touch checks and automated accessibility checks across 26 views. Five hosted desktop environments completed Beta12 upgrade and isolated restore rehearsals. Android API 24 and 35 used the original debug packages. API 35 needed software rendering without Vulkan for live tablet resizing. See [downloads, screenshots and limitations](WIVRE-STATUS.md). Release APKs are unsigned.

## Beta12 verification

[Beta12](https://github.com/tinelese/wivre-recovery/actions/runs/52195725911) was built from [3f14e8eb](https://github.com/tinelese/wivre-recovery/tree/3f14e8ebabbf225596f79bba48f2522aabc2561f). The packaged browser run completed 182 checks. Android [API 24](https://github.com/tinelese/wivre-recovery/actions/runs/52197731361) / [API 35](https://github.com/tinelese/wivre-recovery/actions/runs/52197735086) completed 34 debug and 10 separate HTTPS fixture checks. Debug packages use a new ID and can coexist with Beta11. Release APKs are unsigned.

The Beta11 to Beta12 profile rehearsals passed on [Windows](https://github.com/tinelese/wivre-recovery/actions/runs/52197738609), [macOS 15](https://github.com/tinelese/wivre-recovery/actions/runs/52197742351), [macOS 26](https://github.com/tinelese/wivre-recovery/actions/runs/52197745991), [Intel Mac](https://github.com/tinelese/wivre-recovery/actions/runs/52197749592) and [Ubuntu](https://github.com/tinelese/wivre-recovery/actions/runs/52197753164). The separate [Windows](https://github.com/tinelese/wivre-recovery/actions/runs/52200640485) capture test used the same candidate with a clean launcher profile. It detected both buttons and zero consecutive pure-black rows across the top of the workspace. These are hosted environments. Physical devices, production data and publisher signing remain outside this evidence.

## Previous beta11 candidate

The candidate source is [`f36afe8475`](https://github.com/tinelese/wivre-recovery/commit/f36afe8475a5e10673b6a7f024c6e6b1748dd817), built by [GitHub Actions run 52165440473](https://github.com/tinelese/wivre-recovery/actions/runs/52165440473). Sign in to the repository to download its 30-day artifacts. They include Linux, Windows, macOS universal, Android packages for four ABIs, and a review bundle. The Android release package is unsigned. Candidate package checksums are saved in the run artifacts.

The exact Beta11 packages passed `device.yml` Android API 24 run [52167782471](https://github.com/tinelese/wivre-recovery/actions/runs/52167782471) and API 35 run [52167786701](https://github.com/tinelese/wivre-recovery/actions/runs/52167786701). Native package installation and data-recovery checks passed for [Windows](https://github.com/tinelese/wivre-recovery/actions/runs/52167790929), [macOS 15](https://github.com/tinelese/wivre-recovery/actions/runs/52167795056), [macOS 26](https://github.com/tinelese/wivre-recovery/actions/runs/52167799814), [Intel macOS](https://github.com/tinelese/wivre-recovery/actions/runs/52167803644), and [Ubuntu](https://github.com/tinelese/wivre-recovery/actions/runs/52167808304). Native package evidence is separate from the hosted candidate artifact and excludes sample profile data.

## Previous complete beta10 candidate

This earlier complete candidate was source commit [5331574a02a0a05a194494be60b3431262e25278](https://github.com/tinelese/wivre-recovery/commit/5331574a02a0a05a194494be60b3431262e25278), built successfully by [GitHub Actions run 52120070464](https://github.com/tinelese/wivre-recovery/actions/runs/52120070464). Sign in to the repository to download its artifacts. Downloads are retained for 30 days. Save an offline copy if you need it longer.

The candidate includes Linux service and desktop packages, Windows installer and portable package, macOS universal package, Android debug packages for four ABIs, unsigned Android release packages, and a review bundle. The beta10 run passed the browser, TypeScript, plugin-tool, server, desktop, platform-package, Linux install, and isolated workspace checks. Android API 24 and 35 emulator verification and exact-candidate native installer/launch tests for Windows and macOS still need to be dispatched and completed. Formal Android release signing is also pending.

The same responsive management workspace is used on desktop and Android. Android launchers now use the current red Wivre dragon artwork in both legacy and adaptive resources. The desktop launcher and integrated workspace no longer show MyGo's default Wivre/Edit/Window application menu. The 1024 px desktop toolbar label has a real viewport test. See WIVRE-STATUS.md for the full status and RECOVERY.md for the new VPS state.

A separate 10 GiB synthetic SQLite continuation test is recorded in [GitHub Actions run 52118845287](https://github.com/tinelese/wivre-recovery/actions/runs/52118845287). The generated data is not production data and does not predict the space savings of a real Wivre instance.

## Beta9 historical preview and recovery

The downloadable package is [artifact 17935685517](https://github.com/tinelese/wivre-recovery/actions/runs/52005553850/artifacts/17935685517) from source commit [`b89579796d`](https://github.com/tinelese/wivre-recovery/tree/b89579796d14f20aef05293d768dcb338fe1d9be). GitHub sign-in is required. Its ZIP SHA-256 is `de11230ac755ef7979c1e95047fa0f7856b069e9360196571eb64c5ff2730958`. The artifact is scheduled to expire at **2027-01-25 20:58 UTC**. Save an offline copy if you need it past that date.

The original artifact contains eleven files. Compare its `SHA256SUMS` with [the tracked package manifest](https://github.com/tinelese/wivre-recovery/blob/main/PREVIEW.SHA256SUMS), then run `sha256sum -c SHA256SUMS` inside `1.0.0-beta9`. On macOS, use `shasum -a 256 -c SHA256SUMS`. Windows users can check each file with `Get-FileHash -Algorithm SHA256`.

## Choose a package

|Platform|File|
|---|---|
|Windows x64|`wivre-desktop-setup-1.0.0-beta9-amd64.exe` or `wivre-desktop-1.0.0-beta9-windows-amd64-portable.zip`|
|macOS|`wivre-desktop-1.0.0-beta9-macos-universal.zip` for Apple or Intel Macs|
|Linux x64 desktop|DEB, RPM, or `install.sh` beside `wivre-desktop-1.0.0-beta9-linux-amd64.tar.gz`|
|Linux x64 service|`wivre-1.0.0-beta9-linux-amd64.tar.gz`|
|Android test|`wivre-1.0.0-beta9-debug.apk`. The release APK is unsigned.|
|Offline review|`wivre-review-1.0.0-beta9.zip`, including screenshots, migration tooling, license files and the original acceptance notes|

## Verification

The exact source commit and run are listed for every record. The earlier history and storage samples are labeled separately.

|Check|Source|GitHub run|Saved record|
|---|---|---|---|
|同一批安装包与界面验收|b89579796d|[52005553850](https://github.com/tinelese/wivre-recovery/actions/runs/52005553850)|[Desktop-Evidence/browser.json](https://github.com/tinelese/wivre-recovery/blob/main/PREVIEW.json)|
|Windows 安装与便携版|b89579796d|[52007823198](https://github.com/tinelese/wivre-recovery/actions/runs/52007823198)|[Windows/native.json](https://github.com/tinelese/wivre-recovery/blob/main/PREVIEW.json)|
|Apple 芯片通用包|b89579796d|[52007823173](https://github.com/tinelese/wivre-recovery/actions/runs/52007823173)|[macOS-Apple/native.json](https://github.com/tinelese/wivre-recovery/blob/main/PREVIEW.json)|
|Intel 通用包|b89579796d|[52007823286](https://github.com/tinelese/wivre-recovery/actions/runs/52007823286)|[macOS-Intel/native.json](https://github.com/tinelese/wivre-recovery/blob/main/PREVIEW.json)|
|Windows 替换构建与换目录恢复|a006be6569|[52009925596](https://github.com/tinelese/wivre-recovery/actions/runs/52009925596)|[Restore-Windows/native.json](https://github.com/tinelese/wivre-recovery/blob/main/PREVIEW.json)|
|Linux 替换构建与换目录恢复|a006be6569|[52009937579](https://github.com/tinelese/wivre-recovery/actions/runs/52009937579)|[Restore-Linux/native.json](https://github.com/tinelese/wivre-recovery/blob/main/PREVIEW.json)|
|Apple 芯片 替换构建与换目录恢复|a006be6569|[52009933772](https://github.com/tinelese/wivre-recovery/actions/runs/52009933772)|[Restore-Apple/native.json](https://github.com/tinelese/wivre-recovery/blob/main/PREVIEW.json)|
|Intel Mac 替换构建与换目录恢复|a006be6569|[52009929528](https://github.com/tinelese/wivre-recovery/actions/runs/52009929528)|[Restore-Intel/native.json](https://github.com/tinelese/wivre-recovery/blob/main/PREVIEW.json)|
|Android API 24|b89579796d|[52007829999](https://github.com/tinelese/wivre-recovery/actions/runs/52007829999)|[Android-24/debug/android.json](https://github.com/tinelese/wivre-recovery/blob/main/PREVIEW.json)|
|Android API 30|b89579796d|[52007830003](https://github.com/tinelese/wivre-recovery/actions/runs/52007830003)|[Android-30/debug/android.json](https://github.com/tinelese/wivre-recovery/blob/main/PREVIEW.json)|
|Android API 35|b89579796d|[52007833407](https://github.com/tinelese/wivre-recovery/actions/runs/52007833407)|[Android-35/debug/android.json](https://github.com/tinelese/wivre-recovery/blob/main/PREVIEW.json)|
|Android API 36|b89579796d|[52007833434](https://github.com/tinelese/wivre-recovery/actions/runs/52007833434)|[Android-36/debug/android.json](https://github.com/tinelese/wivre-recovery/blob/main/PREVIEW.json)|
|Android API 37.0|b89579796d|[52007833410](https://github.com/tinelese/wivre-recovery/actions/runs/52007833410)|[Android-37.0/debug/android.json](https://github.com/tinelese/wivre-recovery/blob/main/PREVIEW.json)|
|Android API 37.2|b89579796d|[52007836658](https://github.com/tinelese/wivre-recovery/actions/runs/52007836658)|[Android-37.2/debug/android.json](https://github.com/tinelese/wivre-recovery/blob/main/PREVIEW.json)|
|Web 单测与类型检查|b89579796d|[52005952246](https://github.com/tinelese/wivre-recovery/actions/runs/52005952246)|[Frontend/web-unit.txt](https://github.com/tinelese/wivre-recovery/blob/main/PREVIEW.json)|
|Go 各模块及离线用例|b89579796d|[52005510307](https://github.com/tinelese/wivre-recovery/actions/runs/52005510307)|[Backend/results.tsv](https://github.com/tinelese/wivre-recovery/blob/main/PREVIEW.json)|
|串行回环性能对照|b89579796d|[52007826479](https://github.com/tinelese/wivre-recovery/actions/runs/52007826479)|[Serial/serial.json](https://github.com/tinelese/wivre-recovery/blob/main/PREVIEW.json)|
|容器保存实例资料|b89579796d|[52005952208](https://github.com/tinelese/wivre-recovery/actions/runs/52005952208)|[Container/container.json](https://github.com/tinelese/wivre-recovery/blob/main/PREVIEW.json)|
|前期完整表结构历史样本|3b774dea32|[51931154047](https://github.com/tinelese/wivre-recovery/actions/runs/51931154047)|[History/storage-scale.json](https://github.com/tinelese/wivre-recovery/blob/main/PREVIEW.json)|
|前期 10 GiB 合成表续跑|ff55b8ddcc|[51936348146](https://github.com/tinelese/wivre-recovery/actions/runs/51936348146)|[Storage-volume/storage-volume.json](https://github.com/tinelese/wivre-recovery/blob/main/PREVIEW.json)|
|小规模迁移和回退|b89579796d|[52007826416](https://github.com/tinelese/wivre-recovery/actions/runs/52007826416)|[Recovery-18/readback.json](https://github.com/tinelese/wivre-recovery/blob/main/PREVIEW.json)|
|10 GiB 完整网关迁移及回退|b89579796d|[52007826397](https://github.com/tinelese/wivre-recovery/actions/runs/52007826397)|[Full-recovery/readback.json](https://github.com/tinelese/wivre-recovery/blob/main/PREVIEW.json)|
|大字号、键盘和对比度检查|b89579796d|[52007829997](https://github.com/tinelese/wivre-recovery/actions/runs/52007829997)|[Reading/reading.json](https://github.com/tinelese/wivre-recovery/blob/main/PREVIEW.json)|

The candidate passed 182 browser checks across setup, provider channels, streaming, accounting, tracing, plugin lifecycle, mobile request flows and offline state. The web suite passed 634 tests and the backend modules reported 106 passing Go package groups. The accessibility review covered 38 Chinese and English views at normal and doubled text scale. It recorded 446 visible keyboard stops and checked 3,536 background samples. No tested view overflowed horizontally.

The Android debug APK ran on API 24, 30, 35, 36, 37.0 and 37.2 emulator images. It passed 70 checks in the original debug package and 34 checks with a separate HTTPS test variant. API 35 and 36 included Chinese text at double system size with the software keyboard open. The test variant trusts a temporary loopback certificate and is not part of the downloaded package.

Four hosted desktop checks replaced one beta9 build with a different beta9 build on Windows, Linux, Apple silicon and Intel Mac. Each checked an isolated restored profile in a different home. The original and restored profiles kept independent project changes, the same instance identity, and distinct database and log paths. The previous main database and backup hashes stayed unchanged. These checks do not cover an installer upgrade between different public version numbers.

## Synthetic migration

The full-gateway run used a fixed reference gateway and a synthetic database. It copied and optimized the database while preserving the source, paused after the first copy batch, resumed, then read every saved request and reply through the candidate management API. It opened a separate pre-migration snapshot in the reference gateway and verified an independent write.

|Measure|Result|
|---|---:|
|Requests and replies checked|33,000 each, in 1,650 pages|
|SQLite main file before|11,001,188,352 B, 10.25 GiB|
|SQLite main file after|3,975,892,992 B, 3.70 GiB|
|Main file reduction|63.9%|
|Accounting|33,000 records, 693,000 tokens, before and after|
|Independent rollback copy|33,000 original records plus a separate new request|
|Source database|SHA-256 unchanged|
|Copy, pause and resume|124 s, 707 s|
|Management API read-back|5,960 s|

This is one synthetic SQLite workload. It does not predict a production database's space reduction or migration time. External object storage, logs, credentials and later writes must be backed up and restored separately. No user production database or credentials were involved. The provider suspension policy made old VPS files inaccessible, so this deliverable does not include an old instance database or its secrets.

The release is a preview. Real provider billing, Android manufacturer behavior and battery use, accessibility with a real screen reader, interactive platform trust prompts, signing and notarization remain unverified. Do not use the synthetic result to justify replacing a live database.

## Offline bundle

The maintainer also saves an offline bundle named `Wivre-1.0.0-beta9-b89579796d-offline.zip`. Its top-level `Wivre-Delivery/SHA256SUMS` covers package files, screenshots and test evidence. The ZIP checksum is kept in a separate `.zip.sha256` file. The retained copy is on the VPS, not in this repository.
