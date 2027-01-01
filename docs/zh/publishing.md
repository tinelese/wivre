**[Wivre](../../README.zh-CN.md)**  /  [Wivre 使用指南](index.md)  /  10

[English](../en/publishing.md) · **简体中文** · [日本語](../ja/publishing.md) · [한국어](../ko/publishing.md) · [Español](../es/publishing.md) · [繁體中文](../zh-TW/publishing.md) · [Français](../fr/publishing.md) · [Русский](../ru/publishing.md)

# 扩展签名与分发

单个工作区可以先核对摘要，再[上传插件包](extensions.md)。要让多次安装与更新可复核，请发布签名目录。Wivre 校验目录的 Ed25519 签名及所选包的 SHA-256。代码和权限也需要审核。

## 1 · 在本地准备发布目录

在私有工作目录操作。在源码树和网站根目录之外生成一次签名密钥。`registry.key` 仅限所有者访问。只通过独立可信的渠道分发公钥 `registry.pub`。

```sh
wivre-plugin keygen ../catalog-keys
```

在插件包所在目录执行下列命令，替换为自己的 HTTPS 基址。每次输出到新目录，传入所有需要保留的版本。包内容只要改变就要升版本号。

保留上次练习生成的 `1.0.0` 包。在 `sample/manifest.json` 中将 `version` 改为 `1.1.0`，在 `models` 末尾添加 `example-model-2`，保留第一个模型和扩展 ID。

```sh
wivre-plugin pack ./sample ./example.provider-1.1.0.wivplug
wivre-plugin publish ./release https://plugins.example.org/catalog ../catalog-keys/registry.key ./example.provider-1.0.0.wivplug ./example.provider-1.1.0.wivplug
```

`publish` 只在本地写出插件包、`registry.pub`、`registry.json` 和 `registry.json.sig`。先上传包，再一起切换索引与签名，保持文件原样。索引有效期为生成日起三个自然月，请在 `expires` 之前续签。

## 2 · 配置网关

网关所有者打开「插件 → 插件市场 → 管理来源」，即可添加可信的 HTTPS 目录。填写唯一的小写 ID、显示名称、索引地址和不带填充的 Base64 格式 Ed25519 公钥。点击「验证并保存」，签名和有效期通过检查后立即生效。可以同时使用离线目录，也可以替换或关闭所有来源。已安装插件会保留。服务器设置了 `WIVRE_PLUGIN_MARKETS` 时，以环境变量为准，界面只读。

[Wivre 官方插件仓库](https://github.com/tinelese/wivre-plugins)单独维护签名目录 `packages/registry.json`。如需接入，请在目录可访问后使用下方原始文件地址，并通过独立可信的渠道核对 `registry.pub`。可以保留内置离线目录。公开的 `.wivplug` 包无需口令。刷新目录不会自动更新已安装的插件，升级时由所有者选择版本并确认。

```text
https://raw.githubusercontent.com/tinelese/wivre-plugins/main/packages/registry.json
```

将下面的 JSON 数组作为网关环境变量 `WIVRE_PLUGIN_MARKETS` 的值。替换地址，填入核实过的无填充 Base64 公钥，再重启网关。显式数组会替换内置离线目录，最多 16 个来源。空数组 `[]` 关闭市场。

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

使用 Wivre 的 Compose 文件时，将数组压成一行，写入项目 `.env` 的 `WIVRE_PLUGIN_MARKETS`，然后重建服务。

```sh
docker compose up -d --wait wivre
```

## 3 · 演练升级与回退

用一个从未手动上传过该 ID 的独立网关。以所有者身份从目录安装并启用 `1.0.0`。[备份](operations.md)并检查变更后升级到 `1.1.0`，再选回 `1.0.0`。每一步都新建渠道并选择 **My provider**，模型候选数应为 **1 → 2 → 1**。确认后取消，不发请求。

来源冲突时保留现有安装，核对目录 ID、地址、公钥和最初的安装方式。卸载会删除该安装实例的 KV。勾选清除托管表还会删除表数据。降级无法撤销外部操作或数据迁移。

---

← [查询供应商配额](quota.md)　 · 　[API 速查](reference.md) →
