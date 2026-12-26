# Wivre

[中文](README.md) · [日本語](README.ja-JP.md) · [Build and test](BUILDING.md) · [Plugin API](docs/en/development/plugins.md)

Wivre is a desktop-first personal AI gateway. The local desktop window, the browser, and the Android remote client share the administration interface. **1.0.0-beta9** is a preview build. Use new data directories or verified backup copies.

[Download the beta9 preview](https://github.com/tinelese/wivre-recovery/actions/runs/52005553850/artifacts/17935685517) · [SHA-256 checksums](PREVIEW.SHA256SUMS) · [Recovery guide in Chinese](RECOVERY.md)

Sign in to GitHub to download the [build for b89579796d](https://github.com/tinelese/wivre-recovery/actions/runs/52005553850). The archive is scheduled to expire on January 25, 2027 at 20:58 UTC. Keep a copy and verify the files against the checksums. The Android debug APK is for testing. The release APK is unsigned.

## Quick start

1. Use the Windows installer or extract the portable ZIP and open `Wivre.exe`. On macOS, extract the universal `Wivre.app`. On Linux, open Wivre from the application menu or run `wivre-desktop`. Launch a local gateway on `127.0.0.1:18090` or connect to an existing HTTPS management root such as `https://gateway.example.org/team/`.
2. Alternatively, run `WIVRE_SERVER_HOST=127.0.0.1 WIVRE_SERVER_PORT=8090 /path/to/wivre` from an empty directory and open `http://127.0.0.1:8090/`. Complete owner setup before exposing a remote endpoint. Set the bind address explicitly. The standalone server otherwise defaults to all interfaces.
3. Add a provider in Channels. Check the model and routing, then generate a project key for the client. Provider credentials stay in Channels.
4. From Dashboard, open **Connect a client**. The API URL includes the deployment subpath. The Codex and Claude Code snippets refer to `WIVRE_API_KEY`. Review changes before applying them yourself. Verify the model supports the chosen protocol.
5. Send a small test in Workbench and review its attempts in Requests. Real providers may charge for tests. The Android client connects to an existing HTTPS gateway and leaves the database on the server.

See [recovery instructions](RECOVERY.md), [build instructions](BUILDING.md), [storage and backup guide](STORAGE.md), [plugin examples](plugins/README.md), and [validation notes](WIVRE-STATUS.md). The signed catalog travels with the gateway and has a stated expiry. No public release or production migration is implied.

Wivre is independently maintained from an AxonHub snapshot at `6a11623f8f9b77339b3a3f7154dc701bec9448fe`. See [NOTICE](NOTICE), [LICENSE](LICENSE), [frontend/NOTICE](frontend/NOTICE), [llm/LICENSE](llm/LICENSE), [llm/COPYING](llm/COPYING) and [llm/bedrock/NOTICE](llm/bedrock/NOTICE). Brand artwork was supplied separately.
