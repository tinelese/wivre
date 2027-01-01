**[Wivre](../../README.ja-JP.md)**  /  [Wivre ガイド](index.md)  /  07

[English](../en/extensions.md) · [简体中文](../zh/extensions.md) · **日本語** · [한국어](../ko/extensions.md) · [Español](../es/extensions.md) · [繁體中文](../zh-TW/extensions.md) · [Français](../fr/extensions.md) · [Русский](../ru/extensions.md)

# 拡張機能を作る

まずはプロバイダーのプリセットを作ります。`manifest.json` が 1 つあれば、JavaScript を実行せずにチャンネルのプロトコル、URL、モデル一覧を入力できます。[コマンドライン](cli.md)版に付属する `wivre-plugin` を使います。

以下の手順には `.wivplug` に対応したゲートウェイが必要です。`wivre-plugin --help` でツールの対応も確認してください。旧版の CLI を使う場合は、そのリリースのマニュアルを参照してください。

## 1 · プリセットを作成する

```sh
wivre-plugin init ./sample example.provider
```

`sample/manifest.json` を開きます。練習では `example.provider` のままにします。配布前に小文字とドットを使った固有の ID を決めます。ホストはベースバージョンと `axonhubVersion` を照合します。このフィールド名はパッケージ仕様の一部です。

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

実際に送信する前に、プロバイダーの仕様に従って `example.invalid` と `example-model` を置き換えます。プリセットは 1～32 件、各プリセットのモデル ID は重複なしで 1～128 件です。プロトコルは `openai` または `anthropic` です。HTTPS URL に認証情報、クエリ、フラグメントを含めないでください。認証情報は利用者が Wivre で入力します。

## 2 · 検証してパッケージ化する

```sh
wivre-plugin validate ./sample
wivre-plugin test ./sample
wivre-plugin pack ./sample ./example.provider-1.0.0.wivplug
```

`validate` と `test` はいずれもホストのパーサーでパッケージを読み込み、宣言、リソース、エクスポートを検証します。実行時の動作は別途確認します。`wivre-plugin dev ./sample` は毎秒検証します。信頼できるコードだけを読み込んでください。`pack` は新しいファイルを作成し、ID、バージョン、SHA-256 を表示します。

入手したパッケージを検証する際は、`SHA256` を信頼できる配布元の 64 桁の小文字のハッシュ値に置き換えます。アーカイブの照合後にモジュールが読み込まれます。

```sh
wivre-plugin verify ./example.provider-1.0.0.wivplug SHA256
```

既存の `.axplugin` 形式の ZIP も読み込めます。旧ホスト向けには `wivre-plugin pack-legacy ./sample ./example.provider-1.0.0.axplugin` を使い、利用する API にホストが対応しているか確認してください。

### 非公開パッケージをオフラインで渡す

公開マーケットのパッケージにはパスフレーズは不要です。非公開で渡す場合は `passgen` で自分だけが読み書きできるランダムなパスフレーズのファイルを生成します。ソースや配布用のディレクトリの外に保管し、別の経路で共有してください。自分で用意する場合もアクセスを自分に限定し、空白だけではない 12～4096 バイトのパスフレーズを 1 行で書きます。

```sh
wivre-plugin passgen ../private.pass
wivre-plugin seal ./example.provider-1.0.0.wivplug ./private.wivplug ../private.pass
```

`SHA256` を信頼できる配布元から入手した**暗号化済みファイル**のハッシュ値に置き換えます。受信者は手元で最後の 2 コマンドを実行し、復号したパッケージだけをアップロードします。出力先は毎回新しいパスを指定してください。

```sh
wivre-plugin verify ./private.wivplug SHA256 ../private.pass
wivre-plugin unseal ./private.wivplug ./restored.wivplug ../private.pass
```

## 3 · Wivre で結果を確認する

テスト用ゲートウェイの所有者として **プラグイン → パッケージをアップロード** で `.wivplug` を選び、権限を確認します。**インストール済み** で有効にし、新規チャンネルの認証情報を入力する前に **My provider** を選びます。URL、プロトコル、モデルを確認したら、例の URL に送信せずキャンセルしてください。

拡張機能を無効にして選択画面を開き直すと、プリセットは消えます。既存のチャンネルには保存した値が残ります。次は[プロバイダーの残量を照会する](quota.md)、[フック、ページ、権限](sdk.md)、[拡張機能の署名と配布](publishing.md)を参照してください。

## サンプルを試す

[10 個のサンプル](../../plugins/examples/README.md)で残高照会、リクエストフック、ページ、タスク、イベント処理を試せます。オフライン版では、表紙の `index.html` と同じフォルダーに `examples.zip` を展開します。テスト用ゲートウェイで `temperature-cap` から始めましょう。`failover-guard` は条件を満たすとチャンネルを無効にします。

---

← [バックアップと復元](operations.md)　 · 　[フック、ページ、権限](sdk.md) →
