**[Wivre](README.md)**  /  [Guide de Wivre](index.md)  /  04

[English](../en/clients.md) · [简体中文](../zh/clients.md) · [日本語](../ja/clients.md) · [한국어](../ko/clients.md) · [Español](../es/clients.md) · [繁體中文](../zh-TW/clients.md) · **Français** · [Русский](../ru/clients.md)

# Connecter un client

Sur la page d’accueil, ouvrez **Connecter un client** et copiez l’adresse de la passerelle. Créez une clé de projet Wivre par outil. La clé du fournisseur reste dans le canal. Les exemples utilisent le serveur local de la CLI et une clé de projet fournie par `WIVRE_API_KEY`. Si vous avez choisi un port temporaire au démarrage, remplacez `8090` par ce port dans les exemples.

| | URL |
|---|---|
| Wivre CLI · `WIVRE_URL` | `http://127.0.0.1:8090` |
| Wivre Desktop · Android | `http://127.0.0.1:18090` |
| Codex · OpenAI SDK · Cursor | `http://127.0.0.1:8090/v1` |
| Claude Code | `http://127.0.0.1:8090` |
| Gemini | `http://127.0.0.1:8090/v1beta` |

**Vérifiez l’accès avant d’envoyer un message.** Définissez la clé dans le terminal actif avec votre gestionnaire de secrets. L’exemple Bash permet aussi de la saisir sans l’afficher ni l’enregistrer dans l’historique des commandes. Choisissez un identifiant de modèle dans la réponse.

```bash
read -r -s -p 'WIVRE_API_KEY  ' WIVRE_API_KEY
printf '\n'
export WIVRE_API_KEY
wivre models --url http://127.0.0.1:8090
```

## Codex · Responses

Sauvegardez `~/.codex/config.toml` et intégrez ces lignes en conservant les autres fournisseurs. Placez `model_provider` à la racine, avant la première table. Choisissez un modèle compatible avec Responses. Consultez la [configuration des fournisseurs dans Codex](https://learn.chatgpt.com/docs/config-file/config-advanced).

```toml
model_provider = "wivre"

[model_providers.wivre]
name = "Wivre"
base_url = "http://127.0.0.1:8090/v1"
env_key = "WIVRE_API_KEY"
wire_api = "responses"
```

## Claude Code · Messages

Utilisez l’adresse racine de la passerelle. Le client ajoute `/v1/messages`. Définissez ces variables dans un terminal dédié, puis lancez le client depuis ce terminal. Avant de combiner plusieurs modes d’authentification, consultez le [guide de Claude Code](https://code.claude.com/docs/en/llm-gateway-connect).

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

Si la passerelle est montée sous `/studio`, conservez ce préfixe une seule fois. Pour tester l’application de bureau sur le même appareil, remplacez `8090` par `18090`. Un client qui émet ses requêtes depuis le cloud doit disposer d’une adresse HTTPS accessible. La liste confirme seulement la visibilité des modèles. Une requête réelle peut être facturée.

[Canaux, routage et consommation](gateway.md) · [Référence de l’API](reference.md)

---

← [Déploiement avec Docker et Kubernetes](deploy.md)　 · 　[Canaux, routage et consommation](gateway.md) →
