**[Wivre](../../README.ja-JP.md)**  /  [Wivre ガイド](index.md)  /  10

[English](../en/publishing.md) · [简体中文](../zh/publishing.md) · **日本語** · [한국어](../ko/publishing.md) · [Español](../es/publishing.md) · [繁體中文](../zh-TW/publishing.md) · [Français](../fr/publishing.md) · [Русский](../ru/publishing.md)

# 拡張機能の署名と配布

ワークスペースが 1 つなら、ダイジェストを確認して[パッケージをアップロード](extensions.md)できます。繰り返しインストールや更新を行う場合は、署名付きカタログを配布します。Wivre はインデックスの Ed25519 署名と選択したパッケージの SHA-256 を検証します。コードと権限も確認してください。

## 1 · 配布ファイルを手元で準備する

非公開の作業ディレクトリを使います。ソースツリーと Web の公開領域の外で、一度だけ署名鍵を生成します。`registry.key` は所有者だけがアクセスできるようにします。別の信頼できる経路で `registry.pub` だけを共有してください。

```sh
wivre-plugin keygen ../catalog-keys
```

パッケージがあるディレクトリで、HTTPS ベース URL を自分のものに置き換えて実行します。出力先は毎回新しいディレクトリを指定します。配布を続けたい全バージョンを含めてください。内容を変更したらバージョンを上げます。

先ほど作成した `1.0.0` のパッケージは残します。`sample/manifest.json` の `version` を `1.1.0` に変更し、`models` に `example-model-2` を追加します。最初のモデルと拡張機能 ID は変更しません。

```sh
wivre-plugin pack ./sample ./example.provider-1.1.0.wivplug
wivre-plugin publish ./release https://plugins.example.org/catalog ../catalog-keys/registry.key ./example.provider-1.0.0.wivplug ./example.provider-1.1.0.wivplug
```

`publish` はパッケージ、`registry.pub`、`registry.json`、`registry.json.sig` をローカルに書き出します。先にパッケージを配置し、インデックスと署名を整形せずに同時に切り替えます。有効期限 `expires` は生成日の 3 か月後です。期限前に更新してください。

## 2 · ゲートウェイを設定する

ゲートウェイの所有者は **プラグイン → プラグインマーケット → 配信元を管理** から信頼できる HTTPS インデックスを追加できます。小文字の一意な ID、表示名、インデックス URL、パディングなしの Base64 形式の Ed25519 公開鍵を入力します。**検証して保存** で署名と有効期限を確認し、すぐに反映します。オフラインカタログとの併用、置き換え、すべての配信元の無効化が可能です。インストール済みのプラグインは残ります。サーバーで `WIVRE_PLUGIN_MARKETS` を設定している場合はそちらが優先され、画面は読み取り専用です。

[Wivre 公式プラグインリポジトリ](https://github.com/tinelese/wivre-plugins)では、署名付きカタログ `packages/registry.json` を個別に管理します。アクセスできる場合は以下のファイル URL を使い、信頼できる別の経路で `registry.pub` を照合してください。同梱のオフラインカタログも残せます。公開の `.wivplug` にパスフレーズは不要です。カタログを再読み込みしてもインストール済みのバージョンは変わりません。所有者が更新先を選んで確定します。

```text
https://raw.githubusercontent.com/tinelese/wivre-plugins/main/packages/registry.json
```

ゲートウェイの環境変数 `WIVRE_PLUGIN_MARKETS` に以下の JSON 配列を設定します。URL と検証済みの公開鍵（パディングなしの Base64）を入力し、再起動します。明示した配列は同梱のオフラインカタログを置き換えます。最大 16 件です。空配列 `[]` でマーケットを無効にします。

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

Wivre の Compose 構成を使う場合は、プロジェクトの `.env` で `WIVRE_PLUGIN_MARKETS` に配列を 1 行で設定し、サービスを再作成します。

```sh
docker compose up -d --wait wivre
```

## 3 · 更新とロールバックを試す

この ID を手動でアップロードしたことのない別のゲートウェイを用意します。所有者としてカタログから `1.0.0` をインストールして有効にします。[バックアップ](operations.md)を取り、変更点を確認し、`1.1.0` に更新後、`1.0.0` に戻します。各段階で新規チャンネルに **My provider** を選ぶと、モデルの候補数は **1 → 2 → 1** となります。送信せずにキャンセルします。

配布元が一致しない場合はインストールを残し、カタログ ID、URL、公開鍵、最初の導入方法を確認します。アンインストールするとそのインストールの KV が削除されます。管理テーブルの削除を選ぶと表のデータも失います。旧版に戻しても外部操作や移行は元に戻りません。

---

← [プロバイダーの残量を照会する](quota.md)　 · 　[API リファレンス](reference.md) →
