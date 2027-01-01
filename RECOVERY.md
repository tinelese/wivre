# Recover a Wivre gateway

[Guide in eight languages](docs/index.md) · [简体中文](docs/zh/operations.md) · [Storage measurements](STORAGE.md)

**The rollback unit is a version of Wivre, a consistent database snapshot and the corresponding files.** Keep that set untouched. Rehearse on copies.

## Before changing a running gateway

1. Identify the gateway you are backing up. A desktop bookmark or Android connection to a remote server holds no copy of the remote database.
2. Record the gateway ID, version, active configuration, storage locations and the last accepted request. Keep the previous executable or container digest.
3. Stop incoming writes. On desktop, exit the tray app. For SQLite, use a [consistent online backup](https://sqlite.org/backup.html) or a complete stopped profile. Committed writes can still be in the WAL. For PostgreSQL or MySQL use the database’s backup and restore tools.
4. Copy the configuration, secrets, certificates, external media and objects alongside the database. Restrict and encrypt the backup. Keep private keys and instance data out of Git, screenshots and support tickets.

| Runtime | Check these locations |
|---|---|
| Windows Desktop | `%APPDATA%\Wivre`, shared by setup and portable editions |
| macOS Desktop | `~/Library/Application Support/Wivre` |
| Linux Desktop | `~/.config/wivre-desktop` |
| CLI | Service working directory, `--config`, environment overrides and actual database DSN |
| Docker | Existing Compose project, `wivre_data`, optional `postgres_data`, mounted files and external storage. A direct Docker CLI installation uses `wivre_standalone` by default. |
| Android | Retain the original app profile. Export selected categories to a trusted location and test a restore before clearing data. |

The owner’s **Backup & restore** export is useful for moving selected categories. It may contain credentials. Extension installations, KV data, the JWT secret and storage bindings require a full instance backup. A successful file download alone cannot confirm that a replacement gateway works.

## Restore without writing to the original

1. Use a new OS user, directory, port or database. Keep the copy isolated from production clients, scheduled jobs and outbound integrations.
2. **Inspect `db.dsn` and `log.file.path` in the copy before startup.** Desktop configurations can contain absolute paths to the old profile. With default SQLite settings you can place a consistent `wivre.db` and matching `owner.secret` in an empty target profile and let Desktop regenerate defaults. Reapply custom settings separately. For an external database point to an isolated database copy.
3. Start the original version on the copy. Confirm identity, owner access, projects, key permissions, channels, installed extensions, usage totals and one stored response. Test a write to a disposable project and check that it appears only in the copy.
4. Test the new version on another copy. Earlier Wivre histories can be upgraded on first open. Direct opening of an AxonHub database is unsupported. If Wivre refuses the file, retain it and start with an empty Wivre profile.
5. At cutover, stop writes, take the final snapshot, repeat the checks and redirect one client first. Record the point after which the new installation accepted writes.

## Roll back

Stop the new process and preserve its data. Restore the old binary or image and a new copy of the matching **pre-upgrade** snapshot. Verify the same request and permissions before reopening traffic. Reconcile later writes separately. Never point an old executable at an upgraded database.

Local sharing starts off on a new launch. After a restore, verify the management listener on loopback before re-enabling the local API. A Windows private network rule persists until removed.

For a signed extension, preserve its catalog ID, URL, verification key and matching package bytes. Switching package versions cannot undo a database migration. [Rehearse a catalog rollback](docs/en/publishing.md) before relying on it.

### Agent message bundles

For a matching installation-encrypted message recovery bundle, validate against a stopped SQLite **copy** on its native OS first. This command only validates by default. It accepts a bundle of up to 4 MiB.

```sh
wivre agent-recovery --database ./wivre.db --file ./recovery.json
```

Review `wivre help agent-recovery` before applying any changes. This operation covers the exact recovery records in that bundle. Ordinary gateway backup JSON is a different format.

## Rebuild the application

A public [tagged source snapshot](https://github.com/tinelese/wivre/releases) includes the signed offline [catalog](internal/server/plugin/catalog/registry.json). No private repository or signing key is needed to rebuild. Follow [BUILDING.md](BUILDING.md) and [MODIFICATIONS.md](MODIFICATIONS.md). Source archives contain no instance data. The names in [PREVIEW.json](PREVIEW.json) identify historical artifacts only.
