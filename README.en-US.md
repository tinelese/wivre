# Wivre

[中文](https://github.com/tinelese/wivre-recovery/blob/main/README.md) · [日本語](https://github.com/tinelese/wivre-recovery/blob/main/README.ja-JP.md) · [Build and test](https://github.com/tinelese/wivre-recovery/blob/main/BUILDING.md) · [Plugin API](https://github.com/tinelese/wivre-recovery/blob/main/docs/en/development/plugins.md)

Wivre is an AI gateway for desktop and Android. Desktop, mobile, and browser share the full management workspace. Android can run a local device gateway on demand or securely connect to a remote gateway over HTTPS. **1.0.0-beta10** is a preview candidate with Android and macOS build numbers incremented to 1010. A distribution-signed Android release package has not been produced. The complete beta10 candidate is still under GitHub Actions verification. The beta9 archive is retained as a historical record.

[Download the historical beta9 preview](https://github.com/tinelese/wivre-recovery/actions/runs/52005553850/artifacts/17935685517) · [SHA-256 checksums](https://github.com/tinelese/wivre-recovery/blob/main/PREVIEW.SHA256SUMS) · [Verification records in Chinese](https://github.com/tinelese/wivre-recovery/blob/main/PREVIEW.md) · [Recovery guide in Chinese](https://github.com/tinelese/wivre-recovery/blob/main/RECOVERY.md)

Sign in to GitHub to download the [build for b89579796d](https://github.com/tinelese/wivre-recovery/actions/runs/52005553850). The archive is scheduled to expire on January 25, 2027 at 20:58 UTC. Keep a copy and verify the files against the checksums. The Android debug APK is for testing. The release APK is unsigned.

## Quick start

1. Use the Windows installer or extract the portable ZIP and open `Wivre.exe`. On macOS, extract the universal `Wivre.app`. On Linux, open Wivre from the application menu or run `wivre-desktop`. Launch a local gateway on `127.0.0.1:18090` or connect to an existing HTTPS management root such as `https://gateway.example.org/team/`.
2. Alternatively, run `WIVRE_SERVER_HOST=127.0.0.1 WIVRE_SERVER_PORT=8090 /path/to/wivre` from an empty directory and open `http://127.0.0.1:8090/`. Complete owner setup before exposing a remote endpoint. Set the bind address explicitly. The standalone server otherwise defaults to all interfaces.
3. Add a provider in Channels. Check the model and routing, then generate a project key for the client. Provider credentials stay in Channels.
4. From Dashboard, open **Connect a client**. The API URL includes the deployment subpath. The Codex and Claude Code snippets refer to `WIVRE_API_KEY`. Review changes before applying them yourself. Verify the model supports the chosen protocol.
5. Send a small test in Workbench and review its attempts in Requests. Real providers may charge for tests. Android shares the full management workspace with desktop. It can start a foreground gateway on the device or connect to a remote gateway over HTTPS. Local data stays in the app-private directory and remote data stays on the server.

See [recovery instructions](https://github.com/tinelese/wivre-recovery/blob/main/RECOVERY.md), [build instructions](https://github.com/tinelese/wivre-recovery/blob/main/BUILDING.md), [storage and backup guide](https://github.com/tinelese/wivre-recovery/blob/main/STORAGE.md), [plugin examples](https://github.com/tinelese/wivre-recovery/blob/main/plugins/README.md), and [validation notes](https://github.com/tinelese/wivre-recovery/blob/main/WIVRE-STATUS.md). The signed catalog travels with the gateway and has a stated expiry. No public release or production migration is implied.

Wivre is independently maintained from an AxonHub snapshot at `6a11623f8f9b77339b3a3f7154dc701bec9448fe`. See [NOTICE](https://github.com/tinelese/wivre-recovery/blob/main/NOTICE), [LICENSE](https://github.com/tinelese/wivre-recovery/blob/main/LICENSE), [frontend/NOTICE](https://github.com/tinelese/wivre-recovery/blob/main/frontend/NOTICE), [llm/LICENSE](https://github.com/tinelese/wivre-recovery/blob/main/llm/LICENSE), [llm/COPYING](https://github.com/tinelese/wivre-recovery/blob/main/llm/COPYING) and [llm/bedrock/NOTICE](https://github.com/tinelese/wivre-recovery/blob/main/llm/bedrock/NOTICE). Brand artwork was supplied separately.
