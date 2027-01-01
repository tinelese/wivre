# Wivre storage verification

[Build guide](../../docs/development/BUILDING.md) · [Recovery](../../docs/operations/RECOVERY.md) · [Measurements](../../docs/operations/STORAGE.md) · [Actions](https://github.com/tinelese/wivre/actions/workflows/hosted.yml)

These are rehearsals on disposable data. Keep production databases, backups and credentials outside the runner. Wivre rejects another gateway’s database at startup.

## Choose the evidence

| Goal | Hosted phase | Inputs and evidence |
|---|---|---|
| Read earlier Wivre data | `migration` | A frozen [Beta 23 checkout](../../scripts/wivre/acceptance/verify-reference.py) and the selected Wivre candidate. Review `readback.json` and `migration.json` |
| Check client and server databases | `storage-engines` | Temporary MySQL 8.4 and PostgreSQL 17, connection switching and project isolation on main |
| Resume a large SQLite copy | `storage-copy` | A generated 10 GiB subset, interruption, resume and source checksum on main |
| Exercise the packaged gateway | `history-10g` | Requires a successful hosted candidate. Read the synthetic history through that binary |

## Run a rehearsal

Use GitHub CLI from the repository root. Replace `RUN_ID` with the numeric ID of a successful **Hosted candidate at main** run. With `--plan`, these commands only print the intended operations.

```sh
bash scripts/migration/migration-test.sh --plan
bash scripts/migration/test-migration-all-dbs.sh --plan
bash scripts/migration/migration-test-all.sh --candidate RUN_ID --plan
```

The owner can remove `--plan` to submit the listed jobs. The first two commands accept an optional candidate and otherwise build the current revision in CI. The last command submits all four phases. Check the commit on each run and the candidate record. A successful dispatch only confirms submission.

## 简体中文

这些脚本只用 GitHub Actions 的临时数据演练。`migration` 读取 Wivre Beta 23 生成的隔离副本，`storage-engines` 检查 MySQL 和 PostgreSQL，`storage-copy` 检查 SQLite 中断续传，`history-10g` 用候选包核对大体积历史。Wivre 启动时拒绝旧 其他网关 库。

将 `RUN_ID` 换成成功的候选构建编号。保留 `--plan` 可预览命令。仓库所有者去掉该选项后才会提交任务。以每次运行的提交号、产物摘要和最终结论为准。真实数据的备份和回滚见[恢复指南](../../docs/zh/operations.md)。
