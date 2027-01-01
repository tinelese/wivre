**[Wivre](../../README.md)**  /  [Wivre guide](index.md)  /  06

**English** · [简体中文](../zh/operations.md) · [日本語](../ja/operations.md) · [한국어](../ko/operations.md) · [Español](../es/operations.md) · [繁體中文](../zh-TW/operations.md) · [Français](../fr/operations.md) · [Русский](../ru/operations.md)

# Backup and recovery

**Before an upgrade, keep the old program and a consistent copy of its data together.** Wivre can upgrade earlier Wivre records when it first opens a database. It refuses third-party gateway databases. Use an empty Wivre profile for a fresh start.

## What to keep

| Wivre Desktop | SQLite |
|---|---|
| Windows | `Wivre.exe` → `data` |
| macOS | `~/Library/Application Support/Wivre` |
| Linux | `~/.config/wivre-desktop` |

For **Desktop**, exit the tray app as well as the window. Copy the entire profile, including `config.yml`, `owner.secret` and the actual database. Check the DSN for a custom path or a separate server. Protect this copy like a password. On another machine, adjust absolute paths in the copy before starting.

**Windows** · At first launch with an empty default folder, Wivre copies a recognized `%APPDATA%\Wivre` profile and the default `%LOCALAPPDATA%\Wivre\WebView2` cache. It leaves the originals intact and never merges profiles. For an isolated restore, set `WIVRE_DESKTOP_DATA_DIR` to a private, writable absolute path on a local disk. This skips the import. Check any `WEBVIEW2_USER_DATA_FOLDER` override separately.

**Android** · Keep the old app and its data. Each beta debug build has a separate profile. Save the export outside the app and rehearse a restore before clearing data or uninstalling. If no picker opens, keep the originals and use a verified external backup. In remote mode, back up the server.

**Backup & restore** exports selected categories and can include credentials. It omits extension installations, KV and the instance’s JWT secret. Back up the whole database, external objects and your signing keys separately. Encrypt and test each copy.

## Rehearse a restore

1. Stop writes before copying files. For live SQLite, use an [online backup](https://sqlite.org/backup.html). Copying just `wivre.db` can lose transactions still in the [WAL](https://sqlite.org/wal.html). For PostgreSQL and MySQL, use the engine’s own consistent backup procedure.

2. Restore to an isolated directory or database on a different port. Review conflict handling per category. Skipping preserves existing items. Overwriting replaces them. Compare sign-in, projects, channels, plugin state, usage totals and a stored response.

3. To roll back, stop the new version and retain its database for comparison. Open a fresh copy of the pre-upgrade snapshot with the old executable. Keep the upgraded database away from older binaries. Reconcile new writes separately.

## Storage and troubleshooting

**Storage & cleanup** · Start with Balanced. Capture, retention and compression are independent. Changing compression affects new writes. Review the cleanup estimate first. Reusable SQLite pages already count toward the database file and may stay allocated after cleanup.

**Error `30000`** · Find the request by trace ID and time. Inspect the failed attempt, API format, model and fields before retrying. The code alone cannot identify the cause. Share a redacted reproduction with the version and platform in [Issues](https://github.com/tinelese/wivre/issues/new/choose). Report security concerns [privately](../../.github/SECURITY.md).

---

← [Channels, routing and usage](gateway.md)　 · 　[Build an extension](extensions.md) →
