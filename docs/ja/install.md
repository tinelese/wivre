**[Wivre](../../README.ja-JP.md)**  /  [Wivre ガイド](index.md)  /  01

[English](../en/install.md) · [简体中文](../zh/install.md) · **日本語** · [한국어](../ko/install.md) · [Español](../es/install.md) · [繁體中文](../zh-TW/install.md) · [Français](../fr/install.md) · [Русский](../ru/install.md)

# デスクトップ版と Android 版

[GitHub Releases](https://github.com/tinelese/wivre/releases) からお使いの環境に合うファイルを選びます。画面のないサーバーには[コマンドライン](cli.md)版が適しています。デスクトップ版と CLI はそれぞれ独立してゲートウェイを起動します。

## パッケージを選ぶ

**Windows x64** · `wivre-desktop-setup-1.0.0-beta28-amd64.exe` で現在のユーザー用にインストールします。ポータブル版は名前が `windows-amd64-portable.zip` で終わるアーカイブをすべて展開し、同じフォルダーの関連ファイルを残したまま `Wivre.exe` を起動します。

**Browse** で Windows 標準のフォルダー選択画面が開きます。親フォルダーを選ぶと末尾に `Wivre` が追加されます。同名のフォルダーを選んだ場合はそのまま使います。キャンセルすると元の入力が残ります。

**macOS** · `macos-universal.zip` で終わるファイルを展開し、`Wivre.app` を「アプリケーション」に移動します。Intel と Apple シリコンの両方に対応しています。

**Linux x64** · パッケージマネージャーでデスクトップ版の `.deb` または `.rpm` をインストールするか、`wivre-desktop` のアーカイブを展開します。アプリケーションメニューまたは `wivre-desktop` コマンドから起動します。

**Android 7.0 以降** · 端末の ABI に合った `debug.apk` を選びます。最近のスマートフォンの多くは `arm64-v8a` です。ほかに `armeabi-v7a`、`x86_64`、`x86` があります。Beta28 のパッケージ名は `io.github.tinelese.wivre.debug.beta28` で、データは旧版と別です。起動前に旧版の通知からゲートウェイを停止してください。

## ダウンロードしたファイルを確認する

`FILE` をダウンロードしたファイルのパスに置き換え、お使いの環境のコマンドを実行します。同じリリースの `SHA256SUMS` でファイル名を探し、結果が一致するか確認してください。

| | SHA-256 |
|---|---|
| Windows · PowerShell | `Get-FileHash -LiteralPath 'FILE' -Algorithm SHA256` |
| macOS | `shasum -a 256 'FILE'` |
| Linux | `sha256sum 'FILE'` |

**ベータ版の署名** · デスクトップ版と CLI には正式な配布用署名がなく、macOS 版は Apple の公証を受けていません。Android のテスト版はデバッグ証明書で署名しています。`release-unsigned.apk` のインストールには配布元の署名が必要です。ハッシュが一致しない場合は中止してください。

## ローカル接続とリモート接続

**ローカル** · デスクトップ版と Android 版はそれぞれの端末で `127.0.0.1:18090` を使用します。デスクトップ版ではトレイメニューからブラウザーで管理画面を開けます。Android ではフォアグラウンドサービスとして動作し、通知から停止できます。

**リモート** · 信頼できる HTTPS の管理用 URL を、ポートとサブパスを含めて入力します。例は `https://gateway.example.org/studio` です。末尾に `/v1` は付けません。ログイン前にインスタンスを確認してください。スマートフォンでは `127.0.0.1` はその端末自身を指します。

## 更新を確認する

**Settings → Version & updates** で接続中のゲートウェイを確認します。ベータ版も調べるには **Include beta releases** を有効にします。自動確認は Wivre を開いたときに 1 日 1 回までです。デスクトップのパネルではリモート接続中も手元のアプリを確認します。リリースノートを読み、バックアップ後に更新してください。

---

← [Wivre ガイド](index.md)　 · 　[コマンドライン](cli.md) →
