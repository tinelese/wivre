**[Wivre](README.md)**  /  [Wivre 使用指南](index.md)  /  06

[English](../en/operations.md) · **简体中文** · [日本語](../ja/operations.md) · [한국어](../ko/operations.md) · [Español](../es/operations.md) · [繁體中文](../zh-TW/operations.md) · [Français](../fr/operations.md) · [Русский](../ru/operations.md)

# 备份与恢复

**升级前，把旧程序和同一时刻的一致性数据副本一起留好。** Wivre 首次打开数据库时可能升级早期 Wivre 记录。程序会拒绝其他网关的数据库。全新安装请选择空的 Wivre 数据目录。

## 要保留哪些内容

| Wivre Desktop | SQLite |
|---|---|
| Windows | `Wivre.exe` → `data` |
| macOS | `~/Library/Application Support/Wivre` |
| Linux | `~/.config/wivre-desktop` |

**桌面端**先退出托盘程序，关闭窗口还不够。复制整个资料目录，包括 `config.yml`、`owner.secret` 和实际使用的数据库。查看 DSN，确认是否使用自定义路径或独立数据库服务。像保护密码一样保护副本。换机时先在副本中调整绝对路径，再启动。

**Windows** · 默认数据目录为空时，首次启动会复制可识别的 `%APPDATA%\Wivre` 资料和默认的 `%LOCALAPPDATA%\Wivre\WebView2` 缓存，保留原件，不合并工作区。隔离恢复时，将 `WIVRE_DESKTOP_DATA_DIR` 设为本地磁盘上的私有、可写绝对路径，可跳过旧目录导入。单独检查是否设置了 `WEBVIEW2_USER_DATA_FOLDER`。

**Android** · 请保留旧应用和数据。每个 Beta 调试版使用独立资料目录。先将备份保存到应用外，验证能恢复后再考虑清除数据或卸载。若没有出现文件选择器，请保留原件，使用已验证的外部备份。远程模式请在服务器上备份。

**备份与恢复**按所选类别导出，文件可能包含凭据。导出不含扩展安装记录、KV 和实例的 JWT 密钥。请另存完整数据库、外部对象和自有签名密钥。加密备份并验证每份副本。

## 演练恢复与回退

1. 复制文件前先停止写入。运行中的 SQLite 请用[在线备份](https://sqlite.org/backup.html)。只复制 `wivre.db` 可能漏掉仍在 [WAL](https://sqlite.org/wal.html) 中的事务。PostgreSQL 和 MySQL 请按对应数据库的一致性备份流程操作。

2. 在独立目录或数据库中恢复，并使用不同端口。逐项检查冲突策略。跳过会保留现有内容，覆盖会替换它。核对登录、项目、渠道、扩展状态、累计用量和一条已存回复。

3. 回退时，停止新版并保留新版数据库以便核对。使用旧程序打开升级前快照的另一份副本。不要让旧程序直接打开已升级的库。切换后的新增数据需要单独对账。

## 存储与排障

**存储与清理** · 建议先用平衡档。采集范围、保留期限、压缩偏好分别设置，切换压缩偏好只影响新增写入。清理前先看预估范围。SQLite 的可复用页已计入主文件，清理后文件大小可能不变。

**错误 `30000`** · 根据跟踪 ID 和时间找到请求。先检查失败的尝试、API 格式、模型和字段再重试。单凭错误码无法确定原因。可在 [Issues](https://github.com/tinelese/wivre/issues/new/choose) 提交脱敏复现步骤、版本和平台。安全问题请[私下报告](../../.github/SECURITY.md)。

---

← [渠道、路由与用量](gateway.md)　 · 　[开发扩展](extensions.md) →
