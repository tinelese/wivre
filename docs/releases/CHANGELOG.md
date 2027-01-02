# Wivre releases

[Packages](https://github.com/tinelese/wivre/releases) · [Upgrade and rollback](../operations/RECOVERY.md) · [简体中文](../zh/index.md)

## 1.0.0-beta32

- Read requests in a responsive table, preview conversation and raw bodies, inspect failed executions and save JSON. The sidebar opens with Overview by default. Channel, model and key actions share a consistent size.
- Review resolved endpoints in one place and choose the scope before starting channel checks.
- Open the shared address on a nearby device for a connection guide. API calls require a project key. Administration stays on the host.
- The gateway filters blank relay preludes before replaying Responses tool history. Original logs stay intact.
- Signed Android APKs share the app name Wivre and a stable package identity. Export from an older debug app before switching. See the [Android guide](../../android/README.md).

## 1.0.0-beta31

- Set a draft proxy and fetch models before saving. Choose Responses transport where the channel supports it. Review session affinity, limits, model mappings, request conversion, timeouts and retries in the [channel editor](../en/gateway.md).
- Save a new channel disabled to check it first. Run one check or combine protocols and tools. Closing a panel keeps the job in the current browser tab. Video requires separate confirmation. Calls may incur charges.
- Check one key with 1–10 parallel requests. Compare measured overlap with the declared limit. Look up a specific billing group or check the charge for one short request. Ambiguous results leave prices unchanged.
- On Windows, the default workspace and WebView2 cache move to `data` beside `Wivre.exe`. Back up before the first manual upgrade. Later versions can be installed in place from the local workspace. [Windows setup](../en/install.md)
- If the default port 8090 is occupied, an interactive CLI launch can use another port for one run. Explicit configuration and unattended commands keep their non-interactive behavior.

- Import encrypted channel files as the owner. Preview enabled, disabled and archived channels together, then confirm before routing traffic. Plain channel templates preserve archives.
- Install native `.wivplug` packages. Plugin authors should use `wivreVersion`, `window.wivre`, `ctx.wivre` and `_wivre/bridge.js`. Replace incompatible packages from their original publisher.
- Use `WIVRE_*` settings and refresh client IDs after upgrading. Save a full backup first and finish active sessions before switching gateway versions. [Upgrade notes](../operations/RECOVERY.md)

## 1.0.0-beta30

- Search providers by name, alias or host. Choose a direct service, relay, subscription or custom gateway. Edit system routing in place. Verify all available standalone tools with a single action. Each provider call may be billed.
- Review model pricing from New API and Sub2API catalogs when available. Missing, ambiguous or restricted prices stay unset. Reference prices are labeled separately.
- Preview Wivre channel files or CSV and configure imported channels before enabling them. Beta 30 supports settings-only transfer files.
- Open LAN controls from the local workspace home. Sharing starts off. New view transitions respect reduced motion.
- Use [Wivre plugin packages](../en/extensions.md), opt into sealed offline transfers and build localized pages with the extended SDK. Existing ZIP plugins remain readable.

## 1.0.0-beta29

- Owners can verify and save custom signed catalogs alongside the bundled market or replace it. See [publishing](../en/publishing.md).
- Korean, Japanese, Spanish, Russian and French join English and Simplified Chinese in the console, desktop and Android apps.
- The channel editor opens an upper-left provider list in place. The model-count shortcut has been removed. Standalone tools now use [explicit provider checks](../en/gateway.md).
- Select a saved key and model to measure request overlap or read a declared concurrency limit. Fetch catalog quotes for selected models and review missing prices before saving.
- Desktop and Android can share authenticated inference on a private subnet until stopped. Sharing starts off. The Windows portable ZIP contains only the executable.
- The [Docker guide](../en/deploy.md) includes both Compose and direct container commands. The hosted deployment shortcut has been removed.

## 1.0.0-beta28

- The channel editor searches providers and shows saved keys with their values masked. New keys append by default. Replacement requires confirmation, and saved changes are checked for conflicting edits. Edit weights and remarks directly in the channel list. Drag columns or use the arrow buttons to save a preferred order.
- **Endpoints** shows protocols. Standalone search and image tools have separate states based on recent calls. Checking the history sends no extra provider requests.
- Routing now checks availability before tier and association priority. Weights apply within a group according to the selected strategy. Round robin ignores weights. [See the selection order](../en/gateway.md).
- Codex and Claude Code quota reserves verify each configured window before forwarding a covered request. A request that waited for a slot must pass the check again. Missing current usage pauses that route. In-flight calls and reporting delays can still reduce the balance.
- Gateway usage shares one date range across totals, trends and rankings. Expand request statuses and switch measures without losing the current view. Partial prices are labeled.
- The Windows installer uses the native folder picker, clips the background separately and respects system transparency, contrast and motion settings.
- [Eight complete READMEs](../index.md) include light and dark screenshots, a Docker Compose configuration and a Render deployment option. Render generates a private code for creating the first owner.

## 1.0.0-beta27

- The **Version & updates** settings, desktop panel, CLI, help and source links now use the official [Wivre repository](https://github.com/tinelese/wivre). Empty release channels and failed checks have distinct outcomes.
- One `wivre` binary starts the gateway and provides terminal commands for configuration, health, model discovery, prompts, usage and updates. The [CLI archives](../en/cli.md) include `wivre-plugin` on six native targets.
- Container deployment uses [GHCR](../en/deploy.md), persistent storage and a non-root gateway. Compose supports SQLite and PostgreSQL. Helm covers bundled or external PostgreSQL and a single SQLite writer.
- The [eight-language guide](../index.md) covers setup, clients, pricing, provider quotas, extension development, publishing and recovery.
- Android backup export uses the system picker and verifies the saved file. The browser prompts you to check the download. [Back up and rehearse](../en/operations.md) before replacing an installation.

## 1.0.0-beta26

The channel editor brings connection and model selection together. Gateway usage consolidates analytics. The Windows setup includes a folder picker and motion preferences. Storage and continuation changes are documented with [measured limits](../operations/STORAGE.md) and [test results](../beta26/verification.json).

[Earlier Wivre packages and evidence](PREVIEW.md)

<details>
<summary>Early releases and inherited project history</summary>

## Wivre 1.0.0-beta10

### Added
- Android can run a user-started, app-private local gateway. It serves the same management workspace and local channels, API keys, requests and usage data as desktop.
- Personal and Team mode choices organize the shared navigation. Android and desktop follow the device language on first setup.
- One searchable feature grid replaces duplicate sidebar overflow menus.

### Changed
- Desktop initializes a new profile before it binds the loopback listener. Existing profiles must authenticate with their original owner instead of having the password reset during launch.
- Untrusted workspace pages use embedded native windows with a measured, non-interactive drag region.

### Security and compatibility
- The 256-bit, short-lived single-use local sign-in exchange remains the device-session bootstrap. Wivre does not include native passkeys. Teams can connect to a configured OIDC provider.
- Android versionCode and macOS CFBundleVersion advance to 1010 for upgrades from the beta9 build 1009.


Internal evaluation snapshot based on upstream snapshot 6a11623f. Wivre adds shared desktop and web navigation, mobile request and channel cards, an Android HTTPS manager, three lossless storage preferences, a backup-copy tool, signed plugin catalogs and declarative channel presets. See [validation notes](WIVRE-STATUS.md).

The analytics page now reports filtered request outcomes separately from usage log entries. It identifies the timezones for selection and daily grouping, the currency and the number of priced records. Unpriced records leave gaps in cost charts. A recorded zero remains a valid price. Mobile pagination shows the visible row count or selection count.

## Inherited project history

The historical entries below describe the source project before Wivre diverged.

## [Unreleased]

### Added

- Added per-channel API key rules with status/keyword matching, configurable error thresholds, temporary auto-recovery, and permanent disable/delete actions.
- NeuralWatt channels now show the elapsed monthly energy window marker on the kWh bar and an estimated period quota, matching the other windowed providers.

### Changed

- All dialog footers now share `DialogFooter`/`AlertDialogFooter` variants instead of per-dialog flex classes: `pinned` for sticky footers, `divided` for the top border, `gap` for spacing, `layout`/`align` for row/edge placement. Footers stack full width below `sm` (primary action on top) and sit right-aligned above it; the `content` layout keeps source order for footers that lead with explanatory text. This fixes the Model Association dialog's Cancel/Save buttons rendering with no gap.
- Footer buttons now meet a 44px touch target on phones and keep their normal control height from `sm` up.
- The `/analytics` time range is now precise to the second. `AnalyticsFilter.startTime`/`endTime` take RFC3339 timestamps instead of `YYYY-MM-DD` strings, `analyticsMetadata.earliestTime` replaces `earliestDate` with the earliest usage instant, every range is filtered as an inclusive absolute instant down to the millisecond, and the page uses the shared date-and-time range picker. The trend chart still aggregates per local calendar day.

### Fixed

- Reduced repeated request-history tail data during small Responses appends, avoided request-body payload readback on writes, and reused PostgreSQL upsert-returned chunk IDs.
- Restored externally stored execution request bodies in request details when hidden storage metadata is reloaded.
- Deduplicated large database request bodies across calls and execution attempts while preserving complete JSON, request-log backups, and retention-safe cleanup. Existing rows stay readable; downgrade requires exporting request logs and restoring them into a separate database.
- Dashboard analytics no longer rescan the full usage history for every widget: request, cost, and token widgets share one grouped query, expensive 30-day aggregates are cached, SQLite uses window functions instead of correlated `MAX(id)` scans, and off-screen sections load only when they approach the viewport.
- PostgreSQL fastest-model and fastest-channel resolver rankings use `DISTINCT ON` to select each request's latest successful execution before aggregation; SQLite retains the `ROW_NUMBER` path. `modelPerformanceStats` keeps `ROW_NUMBER` because `DISTINCT ON` measured a 5% regression without the covering index (not yet approved).
- Personal API Key names can be reused by different creators in a project; creating or renaming a key rejects collisions with non-personal keys visible to its creator. Duplicate checks run after create authorization.
- Synthetic weekly credit amounts that parse to NaN or infinity are now ignored instead of leaking into the period money fields and breaking quota persistence.
- Chat Completions requests with `response_format: {"type":"json_object"}` no longer fail on Responses-based channels when only the system prompt mentions JSON. The conversion appends a short reminder to the input so the upstream keyword check passes.

### Removed

- Wafer quota monitor removed — Wafer is PAYG-only. Legacy wafer quota rows are purged at startup before schema migration when automatic migration is enabled.

v0.4.0

- Introduced thread-aware tracing with zero-SDK integration and configurable trace headers
- Added trace visualization interface for following end-to-end conversations
- Added configurable data storage policies to keep or trim trace payloads based on compliance needs

v0.3.0

- Launched project workspace management with per-project API keys and dashboards
- Improved project-scoped permissions and usage insights

v0.2.0

- Added multimodal image generation via chat completions and image_generation tools
- Documented provider support and sample usage for image workflows

v0.1.1

- Add OpenRouter outbound transformer
- Support Google Gemini OpenAI compatible API

</details>
