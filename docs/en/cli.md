**[Wivre](../../README.md)**  /  [Wivre guide](index.md)  /  02

**English** · [简体中文](../zh/cli.md) · [日本語](../ja/cli.md) · [한국어](../ko/cli.md) · [Español](../es/cli.md) · [繁體中文](../zh-TW/cli.md) · [Français](../fr/cli.md) · [Русский](../ru/cli.md)

# Command line

The `wivre` executable serves the web console and also works as a client. Commands such as `models` run once and exit. To use a running gateway, skip initialization and set `WIVRE_URL`.

## Start locally

Extract `wivre-cli` for your OS and architecture from [Releases](https://github.com/tinelese/wivre/releases). Choose `darwin` for macOS, `amd64` for x64 and `arm64` for Apple silicon or ARM64. The examples assume `wivre` is on `PATH`. In the extracted directory use `./wivre` or `.\wivre.exe` instead.

```sh
wivre init
wivre config validate
wivre serve
```

Run these commands in a new, private directory. `init` creates `config.yml` once. Open `http://127.0.0.1:8090/` to set up the owner. Stop with Ctrl+C. Next time, run only `wivre serve` from the same directory. SQLite resolves `wivre.db` relative to the working directory, even with `--config FILE`.

> With no arguments, `wivre` starts the server. Without a configuration or overrides the listener is `0.0.0.0:8090`. The starter file restricts it to loopback. Check inherited variables before the first start.

**Port 8090 in use?** In an interactive terminal, `wivre` and `wivre serve` prompt for a port from 1 to 65535. Type `q` to cancel if another instance might be using the same database. The choice lasts for this run. Use the address printed at startup with `--url` or `WIVRE_URL`. Explicit `--config`, `WIVRE_SERVER_PORT`, a PID file, JSON mode and non-interactive runs skip the prompt.

## Use an existing gateway

```sh
wivre status --url http://127.0.0.1:8090
wivre doctor --url http://127.0.0.1:8090 --json
```

For Wivre Desktop on the same machine, use `18090` in both commands. Set `WIVRE_URL` for subsequent commands.

Use a gateway root without `/v1`. An explicit `--url` wins over `WIVRE_URL`. Alternatively, `--config FILE` selects the local listener and ignores `WIVRE_URL`. Remote connections require HTTPS. HTTP is limited to loopback. The CLI rejects redirects. Only the three commands below send your project key.

In a second terminal, set `WIVRE_API_KEY` securely to a **Wivre project key** and set `WIVRE_URL` if needed. Replace `MODEL_ID` with an exact ID from `models`. Sending a prompt may incur a charge.

```sh
wivre models
wivre ask --model MODEL_ID
wivre usage --json
```

## Commands and scripts

| Command | Result |
|---|---|
| `wivre status` | Health, version and uptime |
| `wivre doctor` | Also checks whether the owner is set up |
| `wivre models` | Model IDs visible to this key, one per line |
| `wivre usage` | Cumulative records, tokens and known cost for this key |
| `wivre ask --model ID` | One text prompt over Chat Completions |
| `wivre version` · `wivre build-info` | Local version and build information, offline |
| `wivre version --check --beta` | Check public releases including betas. Use `--stable` to omit them |
| `wivre help COMMAND` | Options for a command |

`ask` reads one line interactively or up to 1 MiB of UTF-8 from a pipe. The client sends one non-streaming request. The gateway can still retry upstream attempts according to its routing policy. The default `--timeout` is `2m` for `ask` and `5s` for the other gateway queries. The maximum is `1h`.

For scripts, pass `--json`. Read successful output from stdout and errors from stderr. Exit codes are `0` for success, `1` for an operational failure and `2` for invalid arguments. `version --check` returns `has_update` in JSON. An available update is a successful check.

```sh
wivre config get server.port
wivre config preview --json
wivre config validate --config ./config.yml
wivre version --check --json
```

`config validate` checks local settings without connecting to the database. `preview` masks known credentials and connection strings. Review any remaining private data before sharing. `WIVRE_*` variables override the configuration file. On Unix, `wivre reload` requires a loaded file and `server.pid_file`. It signals a reload of IP access rules only. Restart for other changes.

## Managed install

For a managed CLI installation, use the scripts in the extracted archive with a specific release. Run the command for your platform as the intended user. `WIVRE_HOME` selects the data directory, `WIVRE_BIN_DIR` the executables. The installer verifies the archive and leaves the gateway stopped.

| Linux · macOS | Windows · PowerShell |
|---|---|
| `bash ./deploy/install.sh v1.0.0-beta31` | `.\deploy\install.ps1 v1.0.0-beta31` |

For offline use, point `WIVRE_ARTIFACT_DIR` at the folder holding the original CLI archive and its release’s `SHA256SUMS`. Keep the explicit version. Use `start`, `stop` and `restart` from the same script directory. Stop the managed instance and [back up](operations.md) before running `upgrade`. Keep the same directory variables across all steps.

---

← [Desktop and Android](install.md)　 · 　[Docker and Kubernetes](deploy.md) →
