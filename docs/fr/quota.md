**[Wivre](../../README.fr-FR.md)**  /  [Guide de Wivre](index.md)  /  09

[English](../en/quota.md) · [简体中文](../zh/quota.md) · [日本語](../ja/quota.md) · [한국어](../ko/quota.md) · [Español](../es/quota.md) · [繁體中文](../zh-TW/quota.md) · **Français** · [Русский](../ru/quota.md)

# Consulter le solde du fournisseur

Utilisez cette option si le fournisseur documente une API de consultation du solde. Wivre affiche le relevé sans modifier le routage ni fixer de budget local. Les collecteurs intégrés suivent leur propre calendrier. L’extension interroge le fournisseur uniquement à la demande de l’opérateur.

## Associer les champs de la réponse

Copiez le [manifeste d’exemple](../../plugins/examples/quota-preset/manifest.json) et adaptez l’adresse, le modèle et les chemins des champs. Dans chaque préréglage, `providers[].quota` indique où lire les valeurs. Voici la correspondance complète et un exemple de réponse.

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

Le solde est de **71,25 crédits**. Zéro est une valeur valide. Utilisez des chemins distincts, séparés par des points, vers des nombres ou des chaînes décimales. Si vous omettez `remaining`, renseignez `limit` et `used` pour calculer `max(0, limit - used)`. Le champ facultatif `resetAt` accepte une date RFC 3339, un horodatage Unix en secondes ou `null`.

**`unit`**　 `USD` · `CNY` · `EUR` · `tokens` · `requests` · `credits`

## Identifier le compte

1. Avant de créer le paquet, définissez `providers[].quota.auth` dans `manifest.json`. Pour une clé active, choisissez `bearer` (par défaut) ou `x-api-key`. Utilisez `oauth` uniquement si le canal dispose déjà d’un jeton d’accès OAuth valide. La consultation ne lance pas de connexion.

2. [Installez et activez](extensions.md) l’extension. Activez un canal avec la même URL de base HTTPS, port et chemin compris. La barre oblique finale est facultative. Le protocole doit correspondre au préréglage, `openai` (Chat Completions ou Responses) ou `anthropic`.

3. Dans **Settings → Provider quotas → Provider extensions**, vérifiez le canal, le numéro de compte et la destination. Pour afficher la liste, connectez-vous avec `read_settings`, `read_channels` et `read_plugins`. **Vérifier le solde** exige aussi `write_channels`. Actualisez la liste après toute modification du canal ou de l’extension.

Chaque clic envoie une requête `GET`. Le chemin absolu remplace le chemin de base sur le même hôte et le même port HTTPS. Les paramètres de requête, fragments et redirections sont interdits. Les limites sont de 8 s et 64 Kio. Seule la passerelle traite les identifiants et la réponse brute. En cas d’échec, le solde reste inconnu.

---

← [Hooks, pages et autorisations](sdk.md)　 · 　[Signer et distribuer des extensions](publishing.md) →
