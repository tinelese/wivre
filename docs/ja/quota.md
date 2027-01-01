**[Wivre](../../README.ja-JP.md)**  /  [Wivre ガイド](index.md)  /  09

[English](../en/quota.md) · [简体中文](../zh/quota.md) · **日本語** · [한국어](../ko/quota.md) · [Español](../es/quota.md) · [繁體中文](../zh-TW/quota.md) · [Français](../fr/quota.md) · [Русский](../ru/quota.md)

# プロバイダーの残量を照会する

プロバイダーがアカウントの残量を返す API を公開している場合に使います。Wivre はその値を表示し、ルーティングやローカル予算は変更しません。組み込みの収集機能は設定した間隔で動作します。拡張機能からの照会は担当者が実行したときだけ行われます。

## レスポンスの項目を対応付ける

[マニフェスト例](../../plugins/examples/quota-preset/manifest.json)をコピーし、サービスのアドレス、モデル、項目のパスを実際の値に置き換えます。プリセットの `providers[].quota` で読み取り先を指定します。以下は対応付けの全体とレスポンス例です。

```json
{
  "path": "/v1/account/balance",
  "auth": "bearer",
  "unit": "credits",
  "remaining": "data.remaining",
  "limit": "data.limit",
  "used": "data.used",
  "resetAt": "data.reset_at"
}
```

```json
{
  "data": {
    "remaining": 71.25,
    "limit": 100,
    "used": 28.75,
    "reset_at": "2030-01-01T00:00:00Z"
  }
}
```

結果は **71.25 クレジット**です。ゼロも有効です。数値または十進数の文字列に、それぞれ異なるドット区切りのパスを指定します。`remaining` を省く場合は `limit` と `used` の両方を指定し、`max(0, limit - used)` で算出します。任意の `resetAt` には RFC 3339、Unix 秒、`null` を使えます。

**`unit`**　 `USD` · `CNY` · `EUR` · `tokens` · `requests` · `credits`

## アカウントを照合する

1. パッケージ化する前に `manifest.json` の `providers[].quota.auth` を設定します。有効なキーには `bearer`（既定）か `x-api-key` を選びます。`oauth` はチャンネルに有効な OAuth アクセストークンがあるときだけ使えます。照会によるログインはできません。

2. 拡張機能を[インストールして有効化](extensions.md)します。ポートとパスまで同じ HTTPS ベース URL のチャンネルを有効にします。末尾のスラッシュは省略できます。プリセットとチャンネルで `openai`（Chat Completions または Responses）か `anthropic` のプロトコルを一致させます。

3. **Settings → Provider quotas → Provider extensions** でチャンネル、アカウント番号、送信先を確認します。一覧の表示にはログインと `read_settings`、`read_channels`、`read_plugins` が必要です。**チェックバランス** にはさらに `write_channels` が必要です。チャンネルや拡張機能を変更したら再読み込みします。

クリックごとに `GET` を 1 回送信します。同じ HTTPS ホストとポートのまま、ベースパスを絶対パスで置き換えます。クエリ文字列、フラグメント、リダイレクトは使用できません。上限は 8 秒、64 KiB です。認証情報と応答の原文はゲートウェイ内で処理されます。照会失敗時の残量は不明です。

---

← [フック、ページ、権限](sdk.md)　 · 　[拡張機能の署名と配布](publishing.md) →
