**[Wivre](../../README.ja-JP.md)**  /  [Wivre ガイド](index.md)  /  12

[English](../en/development.md) · [简体中文](../zh/development.md) · **日本語** · [한국어](../ko/development.md) · [Español](../es/development.md) · [繁體中文](../zh-TW/development.md) · [Français](../fr/development.md) · [Русский](../ru/development.md)

# Wivre の開発に参加する

まず再現できる小さな例を用意します。プロバイダーのプリセットやリクエストフックには[拡張機能ガイド](extensions.md)を利用してください。ゲートウェイを変更するときはクライアントの形式、架空のデータを使った最小リクエスト、期待する結果を添えます。セキュリティの問題は[非公開で報告](../../SECURITY.md)してください。

## ソースからビルドする

ネイティブ依存関係は[ビルドガイド](../../BUILDING.md)を参照してください。ゲートウェイの GitHub Actions では Go 1.27.5、Node.js 26.15.1、pnpm 12.31.0 を使います。Git、Make、C コンパイラのある Linux 環境で新しい作業ツリーを用意します。

```sh
git clone https://github.com/tinelese/wivre.git
cd wivre
pnpm --dir frontend install --frozen-lockfile
make build
./wivre version
```

`make build` はコンソールをサーバーに組み込みます。[コマンドライン](cli.md)の手順で新しいデータベースを使って起動します。リリース時の検証は [CI ワークフロー](../../.github/workflows/)を参照してください。公開はプロジェクトのメンテナーが行います。

## 変更箇所

| Wivre | Git |
|---|---|
| CLI | [cmd/wivre](../../cmd/wivre/) · [cmd/wivre-plugin](../../cmd/wivre-plugin/) |
| HTTP · GraphQL | [internal/server](../../internal/server/) · [internal/ent/schema](../../internal/ent/schema/) |
| LLM | [llm/pipeline](../../llm/pipeline/) · [llm/transformer](../../llm/transformer/) |
| Web · Desktop · Android | [frontend/src](../../frontend/src/) · [cmd/wivre-desktop](../../cmd/wivre-desktop/) · [android](../../android/) |
| CI | [scripts/wivre](../../scripts/wivre/) · [.github/workflows](../../.github/workflows/) |

ルート、`llm/`、`cmd/wivre-desktop/` は別々の Go モジュールです。Go コマンドは対象のモジュールで実行します。Ent スキーマや GraphQL の定義を変更したらルートで `make generate` を実行し、差分を確認します。回帰テストを添えて、遅延、メモリ、保存データへの影響を示してください。

## 読み手に合わせて翻訳する

8 言語のガイドで手順、例、リンクを揃え、文章は各言語で自然に書きます。製品名、パス、フラグ、モデル ID、API フィールド、画面上のラベルは原文のままにします。例えば `axonhubVersion` と `window.axonhub` は拡張機能 API の一部です。UI の英語と簡体字中国語は同時に更新します。

[Issues](https://github.com/tinelese/wivre/issues/new/choose) · [Pull requests](https://github.com/tinelese/wivre/pulls) · [LICENSE](../../LICENSE) · [NOTICE](../../NOTICE) · [MODIFICATIONS](../../MODIFICATIONS.md)

---

← [API リファレンス](reference.md)　 · 　[Wivre ガイド](index.md) →
