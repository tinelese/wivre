# Wivre maintenance tools

[Build and release](../docs/development/BUILDING.md) · [Storage verification](migration/MIGRATION_TEST.md) · [Extension development](../docs/en/extensions.md) · [Manual](../docs/index.md)

Use [GitHub Actions](https://github.com/tinelese/wivre/actions) for tests and release builds. For operating a gateway, start with the [CLI](../docs/en/cli.md) or [Docker](../docs/en/deploy.md). Use synthetic accounts and isolated data for verification.

## Follow a build

| Task | Entry point | Evidence |
|---|---|---|
| Test gateway, client, storage or desktop | [Hosted phases](../.github/workflows/hosted.yml) · [Runner](wivre/ci.sh) | Per-phase results, build revision and fixture reports |
| Verify an Android package | [Emulator](../.github/workflows/device.yml) | APK identity, UI checks and temporary signing rehearsals |
| Verify the desktop | [Native packages](../.github/workflows/native.yml) | Installation, data preservation and platform screenshots |
| Check six CLI targets | [Packaging](wivre/cli-package.py) | Tool versions, hashes and install, restart and upgrade checks |
| Verify guides | [Source checks](wivre/acceptance/manual.py) · [Offline reader](wivre/manual/) | Links, preserved identifiers, runnable examples and UI captures |
| Check and publish a container | [GHCR](../.github/workflows/ghcr.yml) | Per-platform digests and a verified multi-platform index |
| Assemble a beta | [Delivery](../.github/workflows/delivery.yml) | Files, checksums, build records and anonymous installation checks |
| Preview release links | [Release notes](release-download-notes.py) | Uses the actual filenames. A live edit requires `--apply` |

## Work with data

- [Version and engine checks](migration/MIGRATION_TEST.md) run in hosted jobs. Their baseline is a frozen Wivre revision.
- [SQLite copy](wivre/storage-copy.py) works from a stopped, consistent source into a separate destination. Read [the recovery procedure](../docs/operations/RECOVERY.md) before choosing any tool. The older [pruning script](cleanup-sqlite.sh) deletes history and rejects chunked storage.
- [Log filtering](utils/filter-load-balance-logs.sh) is for existing load-balancing logs. Inspect the output for private data before sharing.
- [Browser fixtures](e2e/) manage test-only files and services. Keep them separate from a live profile.
- [Catalog maintenance](sync/) can call external services and update tracked data. Review the source and generated diff independently from a release.

## 简体中文

测试与发行构建使用 [GitHub Actions](https://github.com/tinelese/wivre/actions)。日常管理见[命令行](../docs/zh/cli.md)和[容器部署](../docs/zh/deploy.md)。需要核对历史数据时，先读[备份与恢复](../docs/zh/operations.md)与[存储演练](migration/MIGRATION_TEST.md)。只使用隔离副本，不要将真实网关的数据、服务或凭据用于测试。
