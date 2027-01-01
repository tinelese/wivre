[Wivre guide](../index.md) · [Detailed references](../advanced.md) · [简体中文](../../zh/faq/faq.md)

# Frequently asked questions

### How do I check for a beta?
Use **Settings → Version & updates → Include beta releases**, or run `wivre version --check --beta`. Older builds may ignore releases published in the past 30 minutes. [Download directly](https://github.com/tinelese/wivre/releases) if your client cannot see a new beta.

On Windows, install Beta 31 manually if you still use Beta 30. For later versions use **Update Wivre** locally or check from the tray. After the download is verified, back up your data and choose **Install and restart**. The executable stays in place. [Windows data and recovery](../operations.md)

### Why do two versions appear?
The workspace reports the connected gateway. The desktop panel reports the app on your computer. Remote instances can run an older release.

### Which address should I give my client?
Copy **Connect a client**. The starter CLI uses `127.0.0.1:8090` and the local desktop gateway uses `127.0.0.1:18090`. A remote client needs a reachable HTTPS service. Keep the subpath. [Client examples](../clients.md) If you chose a different port when the CLI started, use that port until the process exits.

### Which key goes where?
Provider credentials stay in a channel. Issue one project key per client. For Claude, choose an Anthropic key or the available **Claude Code OAuth** flow in the channel. Use that channel through a project key. [Channel setup](../gateway.md)

### Why do totals differ?
Requests include failures. Token and price totals rely on usage records, which may be missing or unpriced. Match project, time zone and date range. [Worked example](../gateway.md)

### Why is a balance missing?
Check whether the provider has an account endpoint, whether collection is enabled and whether the account is eligible. [Extension queries](../quota.md) contact the upstream on demand. A failed read leaves the amount unknown.

### Can I point Wivre at another gateway’s database?
Use a new Wivre database. Preserve the original installation. [Recovery](../../operations/RECOVERY.md) explains why a Wivre upgrade also requires a snapshot.

### Where do I report a problem?
Send the platform, version, local time with zone, steps and sanitized result to [Issues](https://github.com/tinelese/wivre/issues/new/choose). For security concerns, [report privately](../../../.github/SECURITY.md).
