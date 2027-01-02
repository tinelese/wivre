**[Wivre](README.md)**  /  [Wivre ガイド](index.md)  /  04

[English](../en/clients.md) · [简体中文](../zh/clients.md) · **日本語** · [한국어](../ko/clients.md) · [Español](../es/clients.md) · [繁體中文](../zh-TW/clients.md) · [Français](../fr/clients.md) · [Русский](../ru/clients.md)

# クライアントを接続する

ホームの **クライアントを接続** から接続先をコピーします。ツールごとに Wivre のプロジェクトキーを発行し、プロバイダーのキーはチャンネルに保存します。以下の例ではローカルの CLI サーバーを使い、`WIVRE_API_KEY` でプロジェクトキーを渡します。起動時に一時ポートを選んだ場合は、例の `8090` をその番号に置き換えます。

| | URL |
|---|---|
| Wivre CLI · `WIVRE_URL` | `http://127.0.0.1:8090` |
| Wivre Desktop · Android | `http://127.0.0.1:18090` |
| Codex · OpenAI SDK · Cursor | `http://127.0.0.1:8090/v1` |
| Claude Code | `http://127.0.0.1:8090` |
| Gemini | `http://127.0.0.1:8090/v1beta` |

**プロンプトを送る前に接続を確認します。** シークレット管理ツールで現在のシェルにキーを設定します。次の Bash の例では、入力内容を表示せず、値をコマンド履歴にも残さずに設定できます。結果からモデル ID を選んでください。

```bash
read -r -s -p 'WIVRE_API_KEY  ' WIVRE_API_KEY
printf '\n'
export WIVRE_API_KEY
wivre models --url http://127.0.0.1:8090
```

## Codex · Responses

`~/.codex/config.toml` をバックアップし、既存のプロバイダー設定を残して以下を追加します。`model_provider` は最初のテーブルより前のトップレベルに置きます。Responses に対応するモデルを選択してください。[Codex のプロバイダー設定](https://learn.chatgpt.com/docs/config-file/config-advanced)も参照してください。

```toml
model_provider = "wivre"

[model_providers.wivre]
name = "Wivre"
base_url = "http://127.0.0.1:8090/v1"
env_key = "WIVRE_API_KEY"
wire_api = "responses"
```

## デスクトップ版で Codex を HTTPS 接続する

デスクトップ版のローカルゲートウェイを起動します。Codex 互換設定でモデルカタログの取得先を選択し、互換機能を有効にして保存します。画面のアドレスと CA パスをコピーします。既定のマウント先を使う WSL でクライアントを実行する場合は WSL パスを選んでください。

次の設定を `~/.codex/config.toml` の最初のテーブルより前に追加または更新します。ポートやパスが異なる場合は、すべてのアドレスに画面の値を使います。以前の会話で `[model_providers.OpenAI]` を使用している場合は、その `base_url` も更新します。

```toml
model_provider = "openai"
openai_base_url = "https://127.0.0.1:18443/codex"
chatgpt_base_url = "https://127.0.0.1:18443/codex"
cli_auth_credentials_store = "file"
```

クライアント専用の Wivre プロジェクトキーを設定します。Codex または拡張機能ホストの起動環境で次の変数を設定し、対象のプロセスを再起動します。例のパスをコピーした `wivre-ca.pem` のパスに置き換えてください。秘密鍵を含む `server.pem` はゲートウェイで保管します。デスクトップ版が起動時に証明書を管理し、システムの信頼設定は維持されます。

```sh
export CODEX_AUTHAPI_BASE_URL='https://127.0.0.1:18443/codex'
export CODEX_CA_CERTIFICATE='/path/to/wivre-ca.pem'
```

## Claude Code · Messages

ゲートウェイのルート URL を使います。クライアントが `/v1/messages` を追加します。専用のシェルで環境変数を設定し、そこで起動します。ほかの認証方法も使う場合は [Claude Code のゲートウェイ設定](https://code.claude.com/docs/en/llm-gateway-connect)を確認してください。

```sh
export ANTHROPIC_BASE_URL='http://127.0.0.1:8090'
export ANTHROPIC_AUTH_TOKEN="${WIVRE_API_KEY:?Set WIVRE_API_KEY}"
```

## OpenAI SDK · Python

```python
import os
from openai import OpenAI

client = OpenAI(base_url="http://127.0.0.1:8090/v1", api_key=os.environ["WIVRE_API_KEY"])
print(client.models.list())
```

## Gemini · REST

```sh
curl -fsS http://127.0.0.1:8090/v1beta/models \
  -H "x-goog-api-key: $WIVRE_API_KEY"
```

`/studio` 配下のゲートウェイでは、この接頭辞を 1 回だけ含めます。同じ端末のデスクトップ版を使う場合は `8090` を `18090` に変更します。クラウドから送信するクライアントには到達可能な HTTPS URL が必要です。モデル一覧で確認できるのは表示権限までです。実際の送信には料金がかかる場合があります。

[チャンネル、ルーティング、使用量](gateway.md) · [API リファレンス](reference.md)

---

← [Docker と Kubernetes へのデプロイ](deploy.md)　 · 　[チャンネル、ルーティング、使用量](gateway.md) →
