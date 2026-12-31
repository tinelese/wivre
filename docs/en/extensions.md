**[Wivre](../../README.md)**  /  [Wivre guide](index.md)  /  07

**English** · [简体中文](../zh/extensions.md) · [日本語](../ja/extensions.md) · [한국어](../ko/extensions.md) · [Español](../es/extensions.md) · [繁體中文](../zh-TW/extensions.md) · [Français](../fr/extensions.md) · [Русский](../ru/extensions.md)

# Build an extension

Start with a provider preset. The smallest useful extension is a `manifest.json` file. It can fill in a channel’s protocol, address and model list without running JavaScript. Use the `wivre-plugin` tool included in the [Command line](cli.md) archive.

## 1 · Create a preset

```sh
wivre-plugin init ./sample example.provider
```

Open `sample/manifest.json`. Keep `example.provider` for this exercise. Before distributing, choose your own unique lowercase dotted ID. The host checks `axonhubVersion` against its base version. That field name is part of the package format.

```json
{
  "schemaVersion": 1,
  "id": "example.provider",
  "name": "My provider",
  "version": "1.0.0",
  "axonhubVersion": "^1.0.0",
  "pluginApiVersion": 1,
  "providers": [
    {
      "id": "default",
      "protocol": "openai",
      "name": "My provider",
      "baseURL": "https://example.invalid/v1",
      "models": [
        "example-model"
      ]
    }
  ]
}
```

Replace `example.invalid` and `example-model` with values from the provider’s documentation before making a real request. A manifest accepts 1–32 presets, each with 1–128 distinct model IDs. Supported preset protocols are `openai` and `anthropic`. Use HTTPS without credentials, query parameters or fragments. Users add their own credentials in Wivre.

## 2 · Check and package

```sh
wivre-plugin validate ./sample
wivre-plugin test ./sample
wivre-plugin pack ./sample ./example.provider-1.0.0.axplugin
```

`validate` and `test` both load the package through the host parser. They check declarations, resources and exports. Exercise runtime behavior separately. `wivre-plugin dev ./sample` repeats the check every second. Only load trusted code. `pack` creates a new file and prints the ID, version and SHA-256.

For a downloaded package, replace `SHA256` below with the publisher’s trusted 64-character lowercase digest. Verification compares the archive bytes before loading the modules.

```sh
wivre-plugin verify ./example.provider-1.0.0.axplugin SHA256
```

## 3 · Confirm the result in Wivre

As the owner of a test gateway, open **Plugins → Upload package**, select the `.axplugin` and review the grants. Enable it under **Installed**. Create a new channel and, before entering credentials, select **My provider**. Verify the URL, protocol and model. Cancel before sending anything to the example address.

Disable the extension and reopen the picker. The preset should disappear. Existing channels retain the values they saved. Continue with [Query provider quotas](quota.md), [Hooks, pages and permissions](sdk.md) or [Sign and distribute extensions](publishing.md).

## Explore the examples

[Ten projects](../../plugins/examples/README.md) cover account balances, request hooks, pages, tasks and event handling. In the offline manual, extract `examples.zip` into the folder containing `index.html`. Start with `temperature-cap` on a test gateway. The `failover-guard` example can disable a channel.

---

← [Backup and recovery](operations.md)　 · 　[Hooks, pages and permissions](sdk.md) →
