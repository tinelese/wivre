# Wivre extensions

[Developer guide](../docs/en/extensions.md) · [Full API](../docs/en/development/plugins.md) · [简体中文](../docs/zh/extensions.md) · [More languages](../docs/index.md)

Start with a provider preset. A single `manifest.json` can define the service address, protocol, model list and an optional account balance query. Use executable code when you need a hook, a page or a scheduled task.

## Build your first package

Use `wivre-plugin` from the matching [CLI archive](https://github.com/tinelese/wivre/releases). Work in an empty directory.

```sh
wivre-plugin init ./sample example.provider
wivre-plugin validate ./sample
wivre-plugin test ./sample
wivre-plugin pack ./sample ./example.provider-1.0.0.wivplug
```

These commands check the package structure and declared exports. They can load scripts. Only use trusted inputs. Inspect the printed digest. Sign in as the test gateway’s owner, open **Plugins → Upload package**, review permissions and enable the extension. Start a new channel before entering credentials. Choose **My provider** and check the prefilled values. Cancel before sending anything to `example.invalid`.

## Choose a package format

- Use `.wivplug` for Wivre. Public marketplace packages have no passphrase. Verify a downloaded file with `wivre-plugin verify FILE SHA256` using the digest from a trusted publisher.
- For a [private offline transfer](../docs/en/extensions.md), use `wivre-plugin passgen` to create a private passphrase file, then `seal` the package. Send the passphrase separately. The recipient verifies the sealed file and runs `unseal` locally. Upload or publish only the restored package.
- Wivre can still install legacy `.axplugin` ZIP files. Use `wivre-plugin pack-legacy DIRECTORY FILE.axplugin` when an older host needs that format. Check its API support separately. The names `axonhubVersion`, `ctx.axonhub` and `window.axonhub` remain part of the API.

To migrate channels, install the [channel exporter](migration/axonhub-channels/README.md) on the source AxonHub instance. Import its `.wivchannels` file in [Wivre](../docs/en/gateway.md), check destinations and add credentials separately. Imported channels start disabled.

## Find an example

| Task | Example | Guide |
|---|---|---|
| Read a balance directly from a provider | [Quota preset](examples/quota-preset/manifest.json) | [Account matching, units and response fields](../docs/en/quota.md) |
| Change a chat parameter | [Temperature Cap](examples/temperature-cap/) | [Hooks and protected fields](../docs/en/sdk.md) |
| Store notes and display a page | [Notes](examples/notes/) | [Pages](../docs/en/development/plugins.md#pages) |
| React to events | [Event Log](examples/event-log/) | [Event payloads](../docs/en/development/plugins.md#event-payloads) |
| Run a periodic check | [Model catalog check](examples/model-catalog-check/) | [Scheduled tasks](../docs/en/development/plugins.md#scheduled-tasks) |
| Distribute and roll back a release | [Ten example projects](examples/README.md) | [Sign and publish two versions](../docs/en/publishing.md) |

## Signed catalogs

The gateway ships with a [signed offline index](../internal/server/plugin/catalog/registry.json). Check `expires` before a new installation or upgrade. The [official plugin repository](https://github.com/tinelese/wivre-plugins) maintains a separate signed index at `packages/registry.json`. When that source is accessible, verify its public key independently and follow [Publishing](../docs/en/publishing.md) to add it. Refreshing a source never upgrades installed code. The owner chooses the version and reviews grants before enabling the extension.

The bundled catalog includes these extensions.

| Extension | Behavior |
|---|---|
| [DeepSeek](wivre/deepseek/manifest.json) | Prefills channel settings. The user supplies the credential. The [previous version](wivre/deepseek-v1/manifest.json) is included for rollback. |
| [Quota overview](wivre/quota/manifest.json) | Reads existing channel reports with `read_channels`. For a new upstream query, use the quota preset above. |
| [Request diagnostics](wivre/diagnostics/) | Keeps a bounded event log in the installation’s KV. Check which fields it stores. |
| [Failover alerts](wivre/alerts/manifest.json) | Groups channel alerts and uses a configured target with the `webhook` grant. |

Files under [community](community/) are inherited examples. They do not enter the catalog automatically.

## Verify compatibility

[The integration fixture](../scripts/wivre/provider-e2e.mjs) uses a disposable HTTPS provider and signed catalog. It checks preset installation, a live streaming upgrade, metering, rollback and a subsequent request. It cannot establish that a third-party extension can reverse external actions or migrations.

[The historical comparison](../scripts/wivre/acceptance/pack-beta9.py) repacks four extensions in five original versions. It compares them with [the archived hashes](../scripts/wivre/acceptance/beta9-packages.sha256). Publish new bytes under a new version.
