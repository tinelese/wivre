[Wivre guide](../index.md) · [Detailed references](../advanced.md) · [简体中文](../../zh/guides/security.md)

# Operate a private gateway

- **First start** · Run `wivre init` in a private directory. Check inherited settings, bind to loopback and create the owner before widening access. Use [SSH forwarding](../../../deploy/VPS-LOOPBACK.md) for a remote server.
- **Remote use** · Configure trusted HTTPS, your proxy and [OIDC](oidc.md) as needed. Verify the gateway identity before entering credentials. Keep the console and database off untrusted networks.
- **Assignments** · Separate projects and issue distinct keys. Grant only the necessary [roles](permissions.md) and revoke unused keys.
- **Providers** · Verify destinations before saving credentials. Review request body capture, retention and [extension permissions](../sdk.md). Treat backups as sensitive.
- **Upgrades** · Match the download to its SHA-256 entry, read the [signing notes](../install.md) and [restore a copy](../operations.md) before switching.

[Report privately](../../../.github/SECURITY.md)
