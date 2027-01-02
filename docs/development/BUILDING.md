# Build and verification guide

[Contribute](../en/development.md) · [Release scope](../releases/WIVRE-STATUS.md) · [Recovery](../operations/RECOVERY.md) · [简体中文](../zh/development.md)

Use the [release archives](https://github.com/tinelese/wivre/releases) to run an existing version. This page explains how maintainers reproduce the gateway, CLI and desktop or Android packages from the same revision.

## Toolchain used for the evaluation build

- Debian 13 amd64 with Go 1.27.5, a C compiler, pkg-config, GTK 3 development files, WebKitGTK 4.1 development files and Ayatana AppIndicator development files.
- Node.js 26.15.1, pnpm 12.31.0, TypeScript 6.0.3 and Vite 8.4.6. The lockfile is `frontend/pnpm-lock.yaml`.
- MyGo v0.11.1 is selected by `cmd/wivre-desktop/go.mod`. Its build and packaging tools run from that module.
- Android builds used Temurin 27.0.1.1, Gradle 9.9.4, Android SDK 37, NDK r28c (28.2.13676358), Build Tools 37.0.0, and Java source/target 17. Set `JAVA_HOME` and `ANDROID_HOME` to your installations. For a clean environment, acquire dependencies before using Gradle's offline mode.
- Integration tests use a current Chromium binary, Linux Python 3 with SQLite and Pillow, the SQLite CLI, bubblewrap, libzstd, OpenSSL, zip, Xvfb, X11 utilities, libXtst and a temporary D-Bus session. Run the interactive tests as a dedicated unprivileged test user. No production key, owner account, database or external inference service is needed.

## Rebuild

Start at the source root. Dependencies are pinned in the Go modules, the pnpm lockfile and the Android build definition. Use a machine with adequate free space for compiler caches and intermediate archives.

```bash
pnpm --dir frontend install --frozen-lockfile
make build-frontend
make build-backend
go build -ldflags '-s -w' -o /tmp/wivre-plugin ./cmd/wivre-plugin
SKIP_FRONTEND_BUILD=1 make build-desktop
# Compile each native gateway before assembling its APK. The 32-bit builds need scratch space.
(
  set -e
  RUNNER_TEMP=$(mktemp -d)
  export RUNNER_TEMP
  trap 'rm -rf -- "$RUNNER_TEMP"' EXIT
  unset WIVRE_DEVICE_ABI
  bash scripts/wivre/android-gateway.sh
)
(cd android && ./gradlew --no-daemon :app:testDebugUnitTest :app:assembleDebug :app:assembleRelease)
```

The server executable is `./wivre`. The packaging target uses the `nomsgpack` build tag. The desktop executable, resources and Linux packages are under `build/linux-amd64/`. Use the desktop tarball with its resources or a matching package. APKs are under `android/app/build/outputs/apk/`. Only the debug APK has a test signature.

Generated Ent and GraphQL files are included in the source. If their inputs change, run `make generate` before testing, review the diff, and run the client and server builds again. The source snapshot supplies the embedded catalog including its original signatures. There is no need for the registry private key to rebuild.

### Plugin packages

The [extension sources](../../plugins/README.md) use the Wivre v1 container. The [tooling workflow](../../.github/workflows/tooling.yml) rebuilds five versions of four plugins. Compare their digests with the signed index in the [public catalog](https://github.com/tinelese/wivre-plugins/tree/main/packages). The embedded catalog uses the same index, signature and key.

### Windows and macOS packages

Build from the desktop module after packing the frontend. Keep the executable and matching resources together. On Debian or Ubuntu install `nsis python3-pil gcc-mingw-w64-i686-posix` and prepend the absolute path of `scripts/wivre/windows` to PATH. The Unicode NSIS process loads x86 plug-ins even for the x64 application.

The [Windows SDK job](../../.github/workflows/installer-glass.yml) builds the optional Windows Composition layer from the same revision. To reproduce it on Windows, use Visual Studio with the x86 C++ compiler and a recent Windows SDK. Run `./scripts/wivre/windows/build-glass.ps1 -Destination C:\build\glass` in PowerShell. Transfer just `WivreGlass.dll` to the packaging host and set `WIVRE_GLASS_DLL` to its absolute path. Hosted packaging requires the matching build. Cross-builds without the layer retain the rounded, translucent installer.

Use the native workflow with Windows and `setup_preview` to check the installer without installing the application. The runner verifies text scaling, keyboard navigation, UI Automation, motion preferences, high contrast, the log and the [Windows folder picker](https://learn.microsoft.com/en-us/windows/win32/shell/common-file-dialog). It selects a temporary folder containing spaces and Chinese characters, tests all three ways to cancel and checks that the installation path has one Wivre suffix. The tests restore the original appearance settings.

Download `setup-recording` for the MP4 and `setup-preview` for stills, `setup-lava.json` and `setup-material.json`. The 120-frame probe measures light above the progress track and shadow below it. The pixel checks inspect the clip at 96, 120 and 144 dpi and compare every exterior corner pixel with two known background colors. A separate stripe measurement distinguishes transparency from blur. Check the measured result and repeat on the target Windows 11 desktop with transparency enabled. A successful [host backdrop brush](https://learn.microsoft.com/en-us/uwp/api/windows.ui.composition.compositor.createhostbackdropbrush) request by itself cannot establish blur.

```bash
(export PATH="$PWD/scripts/wivre/windows:$PATH" && cd cmd/wivre-desktop && go tool mygo build -skip-build-command -platform windows/amd64)
(cd cmd/wivre-desktop && go tool mygo build -skip-build-command -platform darwin/universal)
```

The Windows directory contains the portable app and the installer when enabled. The universal app contains arm64 and x86-64 code. Set the next beta in `internal/build/VERSION`. Both `cmd/wivre-desktop/mygo.config.ts` and `android/app/build.gradle` read this file. The macOS `CFBundleVersion` and Android `versionCode` are 1000 plus the beta number. Each beta uses its own Android debug package name and data directory. Apple documents numeric [bundle build numbers](https://developer.apple.com/documentation/bundleresources/information-property-list/cfbundleversion) and a [three-part marketing version](https://developer.apple.com/documentation/bundleresources/information-property-list/cfbundleshortversionstring). `WivreReleaseVersion` retains the full prerelease label. A Linux build supplies no trusted Windows or Apple distribution signature, macOS notarization or native installation test. Check the host operating system, WebView runtime, updater settings and installer behavior before distributing a release.

### Replacing the LLM module

The server's `go.mod` resolves `github.com/tinelese/wivre/llm` to `./llm`. The desktop module's replacements refer to the same directory. Keep its module name, public interfaces, license and notices in place. Edit or substitute a compatible copy there, run `go -C llm test ./...`, and repeat both Go build commands after building the web client. This produces newly linked executables with the replacement implementation. The source tree includes the application, private application modules, build recipes, resource inputs and dependency manifests needed for that process. Network access or a populated package cache is needed for third-party dependencies.

## Test the snapshot

```bash
go test -p 1 ./...
go -C llm test -p 1 ./...
go -C cmd/pack-plugin test -p 1 ./...
go -C cmd/wivre-desktop test -p 1 ./...
pnpm --dir frontend exec tsc -b --pretty false
TZ=America/New_York pnpm --dir frontend test:unit
python3 -B -m unittest discover -s scripts/wivre -p 'test_*.py' -v
node --test scripts/pack-frontend.test.mjs
node scripts/wivre/catalog-smoke.mjs /tmp/wivre-plugin
node scripts/wivre/compare-gateway.mjs ./wivre
node scripts/wivre/provider-e2e.mjs ./wivre --minimal-fields
node scripts/wivre/browser-smoke.mjs ./wivre /tmp/wivre-ui --extended
WIVRE_TEST_DISPLAY=isolated dbus-run-session -- xvfb-run -a -s '-screen 0 1500x1000x24' \
  python3 scripts/wivre/desktop-smoke.py build/linux-amd64/wivre-desktop /tmp/wivre-native
WIVRE_TEST_DISPLAY=isolated dbus-run-session -- xvfb-run -a -s '-screen 0 1500x1000x24' \
  python3 scripts/wivre/desktop-smoke.py build/linux-amd64/wivre-desktop /tmp/wivre-tls --remote ./wivre
bash scripts/wivre/check-linux-package.sh build/linux-amd64
```

The provider test creates an ephemeral local TLS mock, its own signed registry and scoped SQLite gateway. It validates the stream, plugin lifecycle, copy and restart. The browser test launches its own loopback gateway and a mock provider. Default mode checks English screens at four widths. `--quick --features` exercises interactive controls. `--extended` includes the full English matrix and additional Chinese views. `--local-dist` is for iteration on freshly built Vite files only. Never use this override to validate an embedded distribution.

The desktop test reserves an isolated X display and a temporary home directory. Port 18090 must be free. It validates the product metadata and the test process's listener address, then captures a native window. Inspect that screenshot for the actual management content. A window handle alone does not establish WebKit rendered the dashboard.

The remote desktop check uses bubblewrap to expose a short-lived test certificate only in a separate mount namespace. It starts an actual Wivre server under a nested base path, cancels and then accepts a change in gateway identity and checks the saved entry. The user installer test creates a fresh home, installs twice and uninstalls. A fixture in the test profile must survive all three operations.

To run an optional accessibility check, set `WIVRE_AXE_SOURCE` to a local `axe.min.js` from axe-core and pass `--audit` to the browser script. This checks the sign-in page and nine core routes in both desktop dark and mobile light layouts. Review the machine-readable `accessibility.json` and any incomplete checks with a person using the application.

To compare with Wivre Beta23, provide its trusted executable as the second argument to `compare-gateway.mjs`, after the Wivre binary. Use `--output=/path/to/new-report.json` to retain results. Both services bind only to loopback. Their inputs, SQLite databases, channel keys, temporary certificates and project keys are generated for the test. The comparison exercises four API formats, a long prompt, text and tool-call streams, then measures a single client against the same mock. It reopens an isolated copy of the Beta23 database under the candidate and checks historical bodies and usage totals. `--quick` is a functional rehearsal only. For a timing comparison, use matching build tags and run without competing builds.

The configuration schema is generated by `go -C cmd/schema run .`. The OpenAPI example and the three provider SDK integration modules can be compile-checked with `go -C MODULE test -c -o /dev/null ./...` on Linux. Avoid running their provider tests without an approved endpoint and account.

## Inventory and distribution

Run `gradle :app:dependencies --configuration releaseRuntimeClasspath` in the Android directory and save its log. The source inventory tool reads the Go module and Gradle caches, never downloads missing notices, and writes a new output directory. Example from the repository root after building all three binaries.

```bash
python3 scripts/wivre/inventory.py --output inventory \
  --android /path/to/android-dependencies.log --web frontend/dist/assets/wivre-notices.json \
  ./wivre build/linux-amd64/wivre-desktop /tmp/wivre-plugin
```

Review the [supplemental frontend notices](https://github.com/tinelese/wivre/blob/main/frontend/THIRD-PARTY-NOTICES.md), the module-level texts and the remaining review items before redistribution. A mechanical inventory cannot resolve every notice requirement or establish rights in the supplied artwork.

Validate files from the artifact directory with `sha256sum -c SHA256SUMS`. Protect the provenance of the digest list separately. Its hashes identify the copies in this delivery. A public release, registry upload, official signing and machine-specific installation are separate actions. For scope, licenses and known limitations see [WIVRE-STATUS.md](https://github.com/tinelese/wivre/blob/main/docs/releases/WIVRE-STATUS.md), [NOTICE](https://github.com/tinelese/wivre/blob/main/NOTICE) and [README](https://github.com/tinelese/wivre/blob/main/README.md).

## GitHub Actions

The owner starts checks manually on [main](https://github.com/tinelese/wivre/actions). Keep tests and release builds in GitHub Actions. Compare each run’s commit, conclusion, job results and artifact checksums. The official package names come from these workflows. The optional GoReleaser configuration is for development snapshots.

1. [Check the guides](../../.github/workflows/manual.yml), [regenerate schemas](../../.github/workflows/tooling.yml) and run the [hosted checks](../../.github/workflows/hosted.yml) for the affected areas.
2. [Build the native CLI packages](../../.github/workflows/cli.yml) and dispatch the hosted `candidate` phase. Use the resulting run ID in the native and Android checks below.
3. The [container workflow](../../.github/workflows/ghcr.yml) verifies Compose and Helm without uploading when `candidate_run` is empty. Publishing requires a successful candidate on the same commit. Only the publishing jobs have package write access. Two native builders push temporary references. Fresh runners pull the candidate by digest before the job assigns the version tag. No beta updates `latest`. The visibility input checks the existing package and defaults to `public` for `ghcr.io/tinelese/wivre`. The job stops if GitHub reports a different owner, repository, package type, name or visibility. It never changes that setting.
4. In [Beta delivery](../../.github/workflows/delivery.yml), select `assemble` and enter the four successful run IDs for the candidate, CLI, guide and GHCR publication. This read-only job checks the source commit, GitHub artifact digests, package manifests and Android build records. It exports one directory with files, notices, Compose, native Docker archives, `provenance.json` and `SHA256SUMS`. The `android` mode takes just the candidate run and assembles four signed APKs with their manifest and build record. Both modes sign the verified release variants with the protected `android-release` environment on main. The signing step requires `WIVRE_ANDROID_RELEASE_PK8` and checks the result against the [public certificate](../../scripts/wivre/acceptance/wivre-release-cert.crt). Never distribute the debug or unsigned candidate APKs.
5. Upload those files to a draft prerelease targeting the exact commit. Preview notes with `python3 scripts/release-download-notes.py --tag v1.0.0-beta30 --digest IMAGE_DIGEST` using the full `index` value in `provenance.json`. Add `--apply` to update the download section. Check every uploaded digest, the version tag, signing status and distribution approval before publishing.
6. Run `downloads` after publication. Check [package visibility](https://docs.github.com/en/packages/learn-github-packages/configuring-a-packages-access-control-and-visibility) before announcing a public image. Run `registry` to verify anonymous pulls by tag and digest on both architectures. After success, rerun the notes command with `--public-image --apply`. The delivery workflow cannot publish or change visibility.

- [Hosted verification](https://github.com/tinelese/wivre/blob/main/.github/workflows/hosted.yml) runs on Ubuntu with pinned dependencies. The migration jobs verify a frozen Wivre Beta 23 checkout before building the comparison gateway. Registry checks validate the embedded signature, five original archive hashes and the eight digests recorded from the independent catalog. Select the workspace phase to check settings, keyboard navigation, forced colors, shortcut assignments and touch layouts before packaging. With a successful candidate_run the workspace phase exercises the archived gateway itself and records the project label and header during sidebar changes. The candidate phase builds the frontend once, transfers checksum-verified outputs into Linux, Android and Windows/macOS package lanes, and runs the workspace/browser checks against the resulting binaries. Only one manual candidate run creates the matching package inventory and review bundle. It uploads the verified binaries, matching evidence, component inventory and SHA-256 list as a 30-day Actions artifact. The container phase builds a local Docker image, validates the Compose configuration and recreates the service with the same SQLite volume. It does not publish the image. The separate storage-copy phase tests a synthetic 10 GiB subset of the SQLite tables, pausing in the chunk and response stages before reconciliation. It requires at least 34 GiB free and uploads only summaries.
- [Generated code](https://github.com/tinelese/wivre/blob/main/.github/workflows/tooling.yml) regenerates Ent, GraphQL and the desktop language catalog. Review the bindings patch or the generated desktop-catalog artifact when a difference is reported. Commit the matching generated files before starting a candidate build.
- [Native desktop tests](https://github.com/tinelese/wivre/blob/main/.github/workflows/native.yml) use Windows, macOS and Linux. Set `candidate_run` to a successful hosted candidate. Set `previous_run` to a different earlier candidate for the update and recovery exercise. Each job verifies package checksums and the native install, then opens a pre-update database and owner-secret copy in a second temporary user home. It checks the regenerated database and log paths, writes independently to both synthetic projects, restarts the restored instance and confirms the saved database copies remain unchanged. No profile or secret is uploaded. The latest update checks cover distinct beta version numbers. Signing and platform trust prompts still require separate verification. See [PREVIEW.md](https://github.com/tinelese/wivre/blob/main/docs/releases/PREVIEW.md) for this run and its reports.
- [Android emulator](https://github.com/tinelese/wivre/blob/main/.github/workflows/device.yml) builds both APKs, uses a clean virtual profile and exercises the unchanged debug client. An optional `candidate_run` selects the original debug APK and Linux server from one verified archive. The new WebView path loads that server. The Android 7 and 11 tests check the external-browser fallback with the existing workspace kept intact. A second test variant trusts a temporary certificate for loopback only. The workflow deletes that test fixture and retains only synthetic device evidence.
- For an Android release upgrade rehearsal select a phone, set both `previous_run` and `candidate_run` to successful candidate IDs in order and enable `release_update`. A fresh emulator job checks the release manifest, ABI, version, unsigned status and SHA-256 of both original APKs. It uses [apksigner](https://developer.android.com/tools/apksigner) to sign two temporary copies with the same disposable identity, then checks the certificates against the generated public certificate. It observes the installed app through its UI and local metadata before and after an in-place replacement. Only synthetic evidence is retained. The release packages in the original candidate archives stay unsigned. No distribution credential is an input to this job.
- [Dedicated checks](https://github.com/tinelese/wivre/blob/main/.github/workflows/bounded.yml) use an unprivileged single-job Linux runner with the local SDKs and an independently exported plugin catalog. Register it only for an approved, queued run of the reviewed main revision. Keep deploy keys, signing keys and persistent server data inaccessible to this account. Parallelism follows the tools and available host resources.

The evaluation runner uses `/usr/local/share/wivre-ci` for `go`, `node`, `java27`, `android-sdk` and externally installed JS tools in `js/node_modules`. Install pnpm, TypeScript 7 and axe-core in that tools directory. Keep the project TypeScript 6 package for the 6.x compiler API used by test fixtures. Install 7-Zip and bsdtar for installer inspection. The runner needs a writable home, a working directory and an output directory at `$HOME/output/$GITHUB_RUN_ID`. Review results.tsv before using an artifact. A build created from a working tree with a pending generated patch must be repeated after the patch has been reviewed and committed.

|Phase|Scope|
|---|---|
|prepare|Generate Ent and GraphQL, record the patch, test the plugin tools, build the CLI|
|tools|Verify five archived plugin hashes and produce an unsigned catalog payload with a disposable test publisher|
|clients|Verify a source archive, run web and storage tests, build the web assets and both Android variants|
|backend|Root module, LLM, packaging and desktop tests, storage measurements and offline client checks|
|integration|Embedded UI, signed catalog, local mock provider, browser interactions, route coverage and accessibility|
|review|Run the integration suite plus the native Linux app and package approved screenshots in an offline gallery|
|migration|Compare Wivre Beta23 and the candidate, then read an isolated Beta23 database copy with a synthetic project key|
|replay|Run identical Responses and storage fixtures against verified Beta25 and the checked-out revision. Compare both orders on the same runner with the same Go limits. Includes 412-turn WebSocket sessions, payload digests, SQL pages, media edits and routing continuity.|
|replay-volume|Run the 412-turn comparison with 1,424-pixel screenshots and about 6.85 GB of repeated input JSON. Collect socket bytes, CPU time, high-water RSS, SQLite growth and readback in a separate process.|
|replay-client|Use one gateway build. Match full-history and explicit continuation clients by comparing upstream frames, returned outputs and the contents of both restored views.|
|replay-archive|Compare Wivre `16acfb3e8a` and the current code on the identical incremental client. Verify all raw frame digests and independently reopen both stored views for all 412 turns.|
|replay-boundary|Compare five in-memory JSON payloads. Check the 64 MiB decoded-body limit separately from the 128 MiB WebSocket frame budget. Verify explicit continuations and reconnects on both sides of the archive limit.|
|storage-engines|Start disposable MySQL 8.4 and PostgreSQL 17 services. Check ownership, exact request and event readback, project isolation, and desktop connection changes including SQLite.|
|storage-lab|Compile the same replay fixture with Wivre Beta23 and the current revision. Compare the two in ABBA order on the same machine. Each mode includes mixed prompts, responses, dialogue history and stored event streams|
|storage-copy|Pause and resume compression of a generated 10 GiB SQLite subset. Check the source digest and reconstructed content|
|serial|Run five unpaced serial comparisons with 6,000 measured calls per server and verify their order and accounting|
|history|Resume a paced 3,400-row synthetic copy and read every request and response through the management API|
|linux and portable|Desktop builds, package contents and available Linux window tests|
|showcase|Capture 48 light and dark browser screenshots using localized sample names, a temporary gateway and a loopback provider|
|candidate|Assemble Linux, Windows, macOS and Android packages, an offline component inventory and SHA-256 list from the same checkout|
|readability|Check keyboard stops, text contrast samples and layout with the root font doubled on small and large screens|
|history-10g|Migrate a full synthetic gateway database with 33,000 requests, verify the copy and reopen a separate rollback snapshot|
|snapshot|Match archive contents, modes and revision to a clean checkout. Hosted runs also reproduce the [change register](https://github.com/tinelese/wivre/blob/main/docs/legal/MODIFICATIONS.md#regenerating-the-register) from the pinned reference tree.|

### Inspect a matched replay

1. In the hosted workflow on GitHub Actions, choose the `replay` phase. Its fixed reference is Wivre Beta25 at `cdf59306e7d6fa20ce241109f45147ce1fa21b39`. The run uses loopback services and generated images. No provider credentials or production data are required.
2. Compare both runs of each version. Check input sizes, hashes and event sequences before reading the timings. Use `loop.json` and `loop-db.json` for the full 412 turns. The first upload, subsequent changes and the final event all count. Only the gateway-to-upstream leg is eligible for reduced traffic.
3. Check `cold.json` for ordered replay in a fresh process, including the Beta25 copy read by the candidate. `history-pages.json` compares seven page widths on the original indexes. Read `media.json` for control cases, `owners.json` for request and execution storage, and `block-sweep.json` for chunk-size tradeoffs. Compare medians and P95 values. Affinity measurements show routing continuity. Verify cached tokens directly with the provider when running a live workload.
4. Run `storage-lab` to compare write modes and review owner-specific query plans. `history-10g` reads the archived gateway from a successful candidate. Its offline copy starts with uncompressed synthetic history. See the [measurement notes](../operations/STORAGE.md) for a breakdown.

### Reference revisions

The hosted migration jobs check out Wivre Beta23 at `b442edccdbf44ec32d3638875872ca6e2af83c4b`. They verify the source revision and clean tree before building. A dedicated runner needs the same clean checkout at `$RUNNER_TEMP/source-baseline`. The storage replay adds one shared test file only after verification. The upstream source tree is used only for the change register. Use an empty profile or a separate Wivre backup.

For the independent registry comparison, export just the three registry files and five release packages from the plugin commit named in `scripts/wivre/acceptance/catalog-revision.txt` to `/usr/local/share/wivre-ci/registry-<commit>`. The runner needs read-only access. The `tools` phase never signs a trusted release. Its preview key is removed in the same step. Independently check package hashes, descriptions, timestamps and URLs before signing the index on the trusted publisher's machine.

Client and candidate jobs always rebuild the web assets. Other roles may reuse a checksum-verified bundle keyed by the frontend tree, packing scripts, build definition, tool versions and Vite environment. The candidate phase rejects a changed checkout, missing platform checks, absent Android test results or a mismatch against the recorded catalog digests. It writes a review kit under the job output directory. Uploaded artifacts from public workflows must be suitable for public access. It does not publish a release, contact real providers or sign a distribution APK.

The history phase also runs five paired observations. Each alternates which process goes first, with five rounds of 120 serial requests per binary. Samples wait 500 ms before each call, and use only a loopback fixture. The throughput field includes all pacing time. The activeRate field is 1,000 divided by the mean service time in milliseconds. Neither is an estimate of production throughput. The simulated environment checks compatibility, timings and data retention. Repeat performance measurements on a representative machine before making deployment decisions.

Use the standard SDK package names `platforms;android-37.0` and `build-tools;37.0.0`. The platform archive uses a fractional API level in its package path. A read-only SDK needs the official package metadata as well as the platform libraries. Check that Gradle can discover the installation before relying on an offline build. Allow space for JVM service threads when sizing the build machine. The Android check verifies the debug signature, release alignment, both application identifiers and the JUnit suites for gateway URLs, window materials and backup streams.


### SQL storage checks

Dispatch the existing hosted workflow with `phase=storage-engines` in the Wivre repository. The job uses PostgreSQL 17 and MySQL 8.4 containers bound to ephemeral loopback ports on a GitHub-hosted Ubuntu runner. No application connection string is accepted. Each container holds a disposable database in temporary storage. The test checks the ownership guard, creates the Wivre schema, stores repeated request histories and large response frames, closes the database, reopens it and compares each payload byte for byte. It checks project boundaries and short event escapes too. The uploaded records contain engine versions, counts, sizes and the results of the checks.

## Rechecking an existing installation kit

Select a successful manual `candidate` run from this repository's main branch. Save the numeric run ID, source revision and archive SHA-256. Set `candidate_run` in the follow-up workflow to that ID. Its runner verifies the original owner, branch, workflow, archive and selected file checksums. In the downloaded evidence, `head` or `revision.txt` identifies the test checkout. The `source` field of `candidate.json` identifies the software under test. A change to a test alone can make these different.

|Manual check|Evidence and scope|
|---|---|
|Native desktop|Windows verifies the per-user installer and portable resources. Run both the Intel and Apple silicon macOS jobs against the same universal archive. Verify the architecture and identity checks in `native.json`.|
|Device|Select 24, 30, 35, 36, 37.0 or 37.2. Check `debug-sha256.txt`, the image revision, both scenario lists and `display.json`. Each required screenshot must decode, contain varying pixels outside the system bars and differ from the other scenes.|
|Readability|Use `readability` to check the packaged server, or omit the candidate ID for a new build. Inspect `reading.json` alongside the standard browser and axe reports. The tests sample visible text against backgrounds rendered without glyphs. They do not certify every contrast condition or assistive technology.|
|Migration|An optional candidate ID pins the gateway and matches the copy utility byte for byte against the review archive. The small test verifies protocol equivalence and an 18-record migration, then reopens the old version on a separate backup and makes a new local call.|
|Serial performance|Set an optional candidate ID to measure the exact gateway. Compare the candidate hash in `serial.json` against `gatewaySHA256` in `candidate.json`. Report variation across the five trials. This single-client loopback exercise cannot establish production capacity.|
|Large recovery|The `history-10g` check requires a candidate ID and at least 40 GiB free. It populates the reference gateway through the API without an artificial pause between calls. It checks the 10 GiB minimum, interrupts and resumes the copy, reads every request and response through the candidate's management API and verifies the independent rollback. Only summary files are uploaded.|

The optional `previous_run` input for the native workflow pairs two successful owner-built desktop kits from distinct commits. Choose Windows, macOS or Ubuntu and provide both run IDs. The newer build replaces the executable at the same location. The test checks a disposable project and instance ID, then opens a pre-update backup in another home and verifies that the two copies keep their own changes. Generated SQLite and log paths must point to the new location. Both package records are uploaded alongside the test report. Gateway profiles stay on the temporary runner. Two builds with the same product version only test build replacement, without covering versioned updater behavior or distribution signatures.

The migration, serial and readability checks verify the Linux binary against the component inventory when given a candidate ID. A matching archive also protects the program and plugin tool together. Retain the verification records separately from disposable runner workspaces.

The restoration exercise uses a disposable gateway and a local provider. The old and new instances do not write to one another's database. Real cutovers require a plan to reconcile any subsequent writes as well as separate configuration, secrets, external objects and backups.


### Preview builds and Docker pins

Keep the default image in both Compose files, the Helm chart and all Docker examples on an available image during preview work. Before publishing, advance them to the version in `internal/build/VERSION` and update the release notices in all eight guides. The publish job checks that the image and app versions agree. Verification without a candidate run builds and exercises the source without publishing a tag.
