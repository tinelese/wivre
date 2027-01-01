**[Wivre](../../README.fr-FR.md)**  /  [Guide de Wivre](index.md)  /  08

[English](../en/sdk.md) · [简体中文](../zh/sdk.md) · [日本語](../ja/sdk.md) · [한국어](../ko/sdk.md) · [Español](../es/sdk.md) · [繁體中文](../zh-TW/sdk.md) · **Français** · [Русский](../ru/sdk.md)

# Hooks, pages et autorisations

Limitez les droits au strict nécessaire. Un manifeste suffit pour préconfigurer un fournisseur ou consulter un solde. Pour traiter les requêtes, exportez les fonctions par leur nom dans `plugin.js`, à côté de `manifest.json`.

## Modifier une requête de conversation

Dans [Temperature Cap](../../plugins/examples/temperature-cap/manifest.json), `hooks.request.enabled` vaut `true` et `requestTypes` contient `chat`. Le script **fixe** la température de chaque requête correspondante à la valeur configurée, même si la valeur initiale était inférieure.

```js
export function onRequest(ctx, req) {
  const configured = ctx.config && ctx.config.maxTemperature;
  return { ...req, temperature: temperatureOf(configured) };
}

function temperatureOf(value) {
  if (typeof value !== "number" || !isFinite(value)) {
    return 0.2;
  }
  return value;
}
```

Lancez cette commande à la racine des sources. Si vous n’avez que la CLI, placez le [manifeste](../../plugins/examples/temperature-cap/manifest.json) et le script dans un même dossier et indiquez son chemin. Activez le paquet sur un canal de test sans transmission directe ni règle de remplacement. Avec `temperature: 0.1`, le fournisseur simulé doit recevoir `0.2`.

```sh
wivre-plugin test ./plugins/examples/temperature-cap
```

**`onRequest`** s’exécute une fois avant le routage. Un objet remplace tous les champs publics, un tableau applique un correctif RFC 6902. Renvoyer `undefined` annule les modifications directes. Conservez `stream`. Pour refuser une requête, passez le code 400, 403 ou 429 et un message à `ctx.reject`.

**`onAttempt`** reçoit l’objet JSON sortant à chaque tentative correspondante, après la transmission directe et avant l’application des règles du canal. Précisez le protocole dans `hooks.attempt.apiFormats`. Conservez `model` et `stream`. Chaque nouvelle tentative recrée le corps de la requête.

## Données et autorisations

[Event Log](../../plugins/examples/event-log/) écoute `request.completed` avec `onEvent`. Chaque événement est transmis au plus une fois, sans le corps de la requête ni de la réponse. Utilisez `ctx.state` pour la requête en cours, `ctx.kv` pour les données persistantes et les [tâches planifiées](../../plugins/examples/model-catalog-check/) pour les opérations périodiques.

[Notes](../../plugins/examples/notes/) charge `../../_wivre/bridge.js` depuis `ui/notes/index.html`. Gardez les chemins relatifs et appelez `await window.wivre.ready()` une fois. Les opérations GraphQL de la page exigent les droits de l’utilisateur et de l’extension. Limitez `network` aux destinations HTTPS nécessaires. Privilégiez les tables gérées. Le droit `sql` donne tous les privilèges du compte de base de données de la passerelle.

## Limites et erreurs

Le `.wivplug` est limité à 5 Mio, 200 entrées et 20 Mio après décompression. À la racine, `plugin.js` est limité à 1 Mio. Chaque hook ci-dessus dispose de 10 s. En cas d’erreur ou de dépassement, la requête précédente est conservée ou l’événement abandonné. Faute de machine virtuelle pour un hook de requête ou de tentative, la passerelle renvoie 429 `plugin_overloaded`. Les middlewares du serveur se partagent un délai distinct de 25 ms.

[API · English](../en/development/plugins.md) · [API · 简体中文](../zh/development/plugins.md)

---

← [Créer une extension](extensions.md)　 · 　[Consulter le solde du fournisseur](quota.md) →
