[Wivre 使用指南](../index.md) · [专题参考](../advanced.md) · [English](../../en/guides/security.md)

# 私有网关运维

- **首次启动** · 在私有目录执行 `wivre init`。核对环境变量，绑定回环地址。在开放远程访问之前创建所有者。远程主机可先用 [SSH 隧道](../../../deploy/VPS-LOOPBACK.md)。
- **远程使用** · 按需配置可信 HTTPS、反向代理与 [OIDC](oidc.md)。填写凭据前核对网关身份。避免在不可信网络上暴露控制台和数据库。
- **授权** · 分项目签发独立密钥。只授予所需[角色](permissions.md)，及时撤销闲置密钥。
- **供应商** · 保存凭据前核对目标地址。检查请求内容记录、保留期限与[扩展权限](../sdk.md)。备份按敏感文件保管。
- **更新** · 按文件名核对 SHA-256，阅读[签名说明](../install.md)。切换前先[演练恢复](../operations.md)。

[私密报告](../../../.github/SECURITY.md)
