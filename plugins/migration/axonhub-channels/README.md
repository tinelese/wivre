# AxonHub 渠道迁移工具 1.1.0

安装位置为原 AxonHub 的插件管理。仅授予 `read_channels`。该工具没有数据库和出站网络权限，不会在后台读取凭据。凭据迁移需要支持加密导入的 Wivre，Beta 30 只接受不含凭据的版本 1 文件。

## 迁移含凭据的渠道

1. 在源实例以所有者身份打开「备份」，只勾选渠道，取消其他类别，然后下载原生 JSON 备份。原始备份包含机密配置，请不要上传到网盘或发送给他人。
2. 在 HTTPS 或本机安全环境中打开插件页，选择「打开渠道备份」。仅打开自己从可信实例生成的文件。文件在浏览器内处理，单次不超过 32 MiB。
3. 选择「已启用」「已停用」「已归档」中的任意一组，或选择全部状态一起迁移。检查名称、地址和模型后选中目标记录。每批最多 1,000 条，每个迁移文件最多 5 MiB。
4. 选择「加密选中渠道」，单独保管随机生成的迁移码。勾选保存确认后下载加密的 `.wivchannels` 文件。切换组、改动选中项或离开页面会清空当前迁移码。每次重新加密都会生成新的迁移码。
5. 在目标 Wivre 的本机或 HTTPS 管理页面以所有者身份打开「上游渠道 → 批量导入」，选择 Wivre 格式，打开文件并输入对应的迁移码。核对域名和各组数量，确认后按原状态导入。重名不会覆盖现有配置。核对后妥善清理备份和迁移码。

原生渠道备份中的认证配置整体受加密保护，包含原有渠道 API 密钥、OAuth 凭据以及提供商关联信息。不会迁移项目访问密钥、用户会话、系统配置、请求记录、代理和路由策略。供应商可以使旧凭据过期或失效。切换前请避免两端同时刷新同一 OAuth 授权，必要时重新授权。

## 仅导出配置

点「读取并预览渠道」后直接下载版本 1 文件。此方式不访问受保护凭据，适用于只需迁移名称、地址、模型、标签、排序权重与归档状态的场景。明文文件应妥善保管。没有认证信息的源启用渠道导入后暂时停用。

## Verification

The source page works with the original v1 plugin bridge. The signed-in owner supplies a channels-only backup file for encrypted transfer. Live queries request only channel metadata. Browser tests use synthetic data. The fixture generator in this source tree produces fake values for interoperability tests and is excluded from the package.
