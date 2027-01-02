<h1 align="center"><img src="../../frontend/public/wivre-mark.png" width="48" align="center" alt=""> Wivre</h1>

<p align="center"><strong>OpenAI、Anthropic、Gemini のクライアントをつなぐセルフホスト型 AI ゲートウェイ。</strong><br>複数の接続先を切り替え、リクエストの経路や再試行を追跡し、プロジェクトごとに費用を確認できます。</p>

<p align="center" class="languages"><a href="../../README.md" lang="en">English</a> · <a href="../zh/README.md" lang="zh-CN">简体中文</a> · <a href="README.md" lang="ja" aria-current="true"><strong>日本語</strong></a> · <a href="../ko/README.md" lang="ko">한국어</a> · <a href="../es/README.md" lang="es">Español</a> · <a href="../zh-TW/README.md" lang="zh-TW">繁體中文</a> · <a href="../fr/README.md" lang="fr">Français</a> · <a href="../ru/README.md" lang="ru">Русский</a></p>
<p align="center" class="actions"><a href="https://github.com/tinelese/wivre/releases/tag/v1.0.0-beta32"><strong>Beta 32 をダウンロード</strong></a> &nbsp;·&nbsp; <a href="index.md">ガイド</a> &nbsp;·&nbsp; <a href="https://github.com/tinelese/wivre-plugins/blob/main/docs/ja/README.md">プラグイン</a> &nbsp;·&nbsp; <a href="https://github.com/tinelese/wivre/issues/new?template=03-ja-JP.yml">問題を報告</a></p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="../assets/showcase-ja-overview-dark.png">
    <img src="../assets/showcase-ja-overview-light.png" alt="Wivre のチームワークスペース。最近のリクエストと失敗したリクエスト、クライアントの接続先が表示されている。" width="100%">
  </picture>
</p>

## Wivre をインストール

**[Windows x64](https://github.com/tinelese/wivre/releases/download/v1.0.0-beta32/wivre-desktop-setup-1.0.0-beta32-amd64.exe) · [macOS](https://github.com/tinelese/wivre/releases/download/v1.0.0-beta32/wivre-desktop-1.0.0-beta32-macos-universal.zip) · [Linux x64](https://github.com/tinelese/wivre/releases/download/v1.0.0-beta32/wivre-desktop-1.0.0-beta32-linux-amd64.tar.gz) · [Android 版](install.md) · [CLI](cli.md)**

[すべての配布物](https://github.com/tinelese/wivre/releases/tag/v1.0.0-beta32) · [インストール手順](install.md) · [オフラインガイド](https://github.com/tinelese/wivre/releases/download/v1.0.0-beta32/wivre-manual-1.0.0-beta32.zip)

> 同じリリースの `SHA256SUMS` で照合してください。デスクトップ版と CLI は未署名、macOS 版は未公証です。Beta 32 から Android 版はリリース署名を使用します。旧デバッグ版のデータを先に書き出してください。更新前に[バックアップ](operations.md)を作成してください。

## Docker Compose で起動

空のディレクトリに [compose.yaml](https://github.com/tinelese/wivre/releases/download/v1.0.0-beta32/compose.yaml) を保存し、その中で次のコマンドを実行します。

```sh
docker compose up -d --wait
docker compose exec wivre wivre doctor --json
```

[ローカル画面](http://127.0.0.1:8090/)で所有者アカウントを作成してから、ネットワークアクセスを許可します。リモート環境では[デプロイ手順](deploy.md)を参照してください。

## クライアントを接続

1. **プロバイダー** でチャネルを追加し、利用できるモデルを選んで保存し、有効にします。
2. **API キー** でプロジェクトキーを作り、**クライアントを接続** から接続先をコピーします。OpenAI 互換クライアントの既定値は `http://127.0.0.1:8090/v1` です。
3. メッセージを送信し、**リクエスト** で経路を、**ゲートウェイの使用量** で費用を確認します。プロバイダーの料金が発生する場合があります。

[クライアント設定](clients.md) · [チャネルとルーティング](gateway.md) · [ビルド手順](development.md) · [変更履歴](../releases/CHANGELOG.md) · [セキュリティ](../../.github/SECURITY.md)

---

**謝辞** · Wivre は [AxonHub](https://github.com/looplj/axonhub) を基に開発されています。[変更点](../legal/MODIFICATIONS.md) · [ライセンスとクレジット](../../NOTICE) · [LICENSE](../../LICENSE)
