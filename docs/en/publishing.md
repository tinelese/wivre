**[Wivre](../../README.md)**  /  [Wivre guide](index.md)  /  10

**English** · [简体中文](../zh/publishing.md) · [日本語](../ja/publishing.md) · [한국어](../ko/publishing.md) · [Español](../es/publishing.md) · [繁體中文](../zh-TW/publishing.md) · [Français](../fr/publishing.md) · [Русский](../ru/publishing.md)

# Sign and distribute extensions

For a single workspace, [upload the package](extensions.md) after verifying its digest. For repeatable installs and upgrades, publish a signed catalog. Wivre verifies the Ed25519 signature of the index and the SHA-256 of the selected package. Review the code and permissions as well.

## 1 · Prepare a release locally

Use a private working directory. Generate the signing key once, outside the source tree and the web root. Keep `registry.key` accessible only to its owner. Share only `registry.pub` through an independently trusted channel.

```sh
wivre-plugin keygen ../catalog-keys
```

From the directory containing the package, substitute your HTTPS base URL. Each output directory must be new. Include every version you want to keep available. Give changed bytes a new version.

Keep the `1.0.0` archive from the previous exercise. In `sample/manifest.json`, change `version` to `1.1.0` and append `example-model-2` to `models`. Leave the first model and the extension ID unchanged.

```sh
wivre-plugin pack ./sample ./example.provider-1.1.0.wivplug
wivre-plugin publish ./release https://plugins.example.org/catalog ../catalog-keys/registry.key ./example.provider-1.0.0.wivplug ./example.provider-1.1.0.wivplug
```

`publish` writes the packages, `registry.pub`, `registry.json` and `registry.json.sig` locally. Upload the packages first, then switch the index and signature together without reformatting. Renew the index before `expires`, set three calendar months after generation.

## 2 · Configure the gateway

The gateway owner can open **Plugins → Plugin market → Manage sources** and add a trusted HTTPS index. Enter a unique lowercase ID, display name, index URL and the Ed25519 public key in unpadded Base64. Choose **Verify and save** to check the signature and expiry before saving. Changes take effect immediately. Keep the offline catalog, replace it or disable every source. Installed extensions remain available. When the server sets `WIVRE_PLUGIN_MARKETS`, its list takes precedence and this screen is read-only.

The [official Wivre extensions repository](https://github.com/tinelese/wivre-plugins) maintains a separate signed catalog at `packages/registry.json`. To add it when available, use the raw URL below and check `registry.pub` through an independent trusted channel. You can keep the bundled offline catalog. Public `.wivplug` packages require no passphrase. Refreshing the catalog leaves installed versions unchanged. The owner chooses and confirms upgrades.

```text
https://raw.githubusercontent.com/tinelese/wivre-plugins/main/packages/registry.json
```

Set `WIVRE_PLUGIN_MARKETS` in the gateway’s environment to this JSON array. Replace the URL and paste the verified public key as unpadded Base64. Restart the gateway. An explicit array replaces the bundled offline catalog, with up to 16 sources. An empty array `[]` disables the marketplace.

```json
[
  {
    "id": "example",
    "name": "Example",
    "indexURL": "https://plugins.example.org/catalog/registry.json",
    "verificationKey": "<raw-base64-ed25519-public-key>"
  }
]
```

For the Wivre Compose files, set `WIVRE_PLUGIN_MARKETS` to the single-line array in the project’s `.env` file and recreate the service.

```sh
docker compose up -d --wait wivre
```

## 3 · Rehearse an upgrade and rollback

Use a separate gateway where you have never uploaded this ID manually. As owner, install and enable `1.0.0` from the catalog. [Back up](operations.md), review changes, upgrade to `1.1.0` and then select `1.0.0` again. At each step, start a new channel and select **My provider**. You should see **1 → 2 → 1** model choices. Cancel without sending a request.

If sources conflict, keep the installation and check the catalog ID, URL, public key and original upload method. Uninstalling deletes this installation’s KV. Purging managed tables also deletes their data. A downgrade cannot undo external actions or migrations.

---

← [Query provider quotas](quota.md)　 · 　[API reference](reference.md) →
