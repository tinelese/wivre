**[Wivre](../../README.fr-FR.md)**  /  [Guide de Wivre](index.md)  /  10

[English](../en/publishing.md) · [简体中文](../zh/publishing.md) · [日本語](../ja/publishing.md) · [한국어](../ko/publishing.md) · [Español](../es/publishing.md) · [繁體中文](../zh-TW/publishing.md) · **Français** · [Русский](../ru/publishing.md)

# Signer et distribuer des extensions

Pour un seul espace de travail, vérifiez l’empreinte et [importez le paquet](extensions.md). Pour des installations et des mises à jour reproductibles, publiez un catalogue signé. Wivre vérifie la signature Ed25519 de l’index et le SHA-256 du paquet choisi. Examinez aussi le code et les autorisations.

## 1 · Préparer une version en local

Travaillez dans un dossier privé. Générez la clé de signature une seule fois, hors des sources et de la racine web. Réservez l’accès à `registry.key` à son propriétaire. Transmettez uniquement `registry.pub` par un canal de confiance indépendant.

```sh
wivre-plugin keygen ../catalog-keys
```

Depuis le dossier du paquet, remplacez l’URL de base HTTPS par la vôtre. Choisissez un nouveau dossier de sortie à chaque publication. Incluez toutes les versions à conserver. Toute modification du paquet exige un nouveau numéro de version.

Conservez le paquet `1.0.0` de l’exercice précédent. Dans `sample/manifest.json`, passez `version` à `1.1.0` et ajoutez `example-model-2` à `models`. Gardez le premier modèle et l’ID de l’extension.

```sh
wivre-plugin pack ./sample ./example.provider-1.1.0.wivplug
wivre-plugin publish ./release https://plugins.example.org/catalog ../catalog-keys/registry.key ./example.provider-1.0.0.wivplug ./example.provider-1.1.0.wivplug
```

`publish` écrit en local les paquets, `registry.pub`, `registry.json` et `registry.json.sig`. Déposez d’abord les paquets, puis remplacez ensemble l’index et sa signature, sans les reformater. Renouvelez l’index avant `expires`, trois mois calendaires après sa génération.

## 2 · Configurer la passerelle

Le propriétaire peut ajouter un index HTTPS de confiance dans **Extensions → Catalogue d’extensions → Gérer les sources**. Saisissez un ID unique en minuscules, un nom, l’URL de l’index et la clé publique Ed25519 en Base64 sans remplissage. **Vérifier et enregistrer** contrôle la signature et la date d’expiration, puis applique les modifications immédiatement. Vous pouvez conserver ou remplacer le catalogue hors ligne, ou désactiver toutes les sources. Les extensions installées restent disponibles. Si le serveur définit `WIVRE_PLUGIN_MARKETS`, cette liste prévaut et l’écran est en lecture seule.

Le [dépôt officiel des extensions Wivre](https://github.com/tinelese/wivre-plugins) gère un catalogue signé distinct dans `packages/registry.json`. Lorsqu’il est accessible, utilisez l’URL du fichier brut ci-dessous et vérifiez `registry.pub` par un autre canal de confiance. Vous pouvez conserver le catalogue hors ligne fourni. Les paquets publics `.wivplug` ne nécessitent aucune phrase secrète. L’actualisation du catalogue laisse les versions installées intactes. Le propriétaire choisit et confirme chaque mise à jour.

```text
https://raw.githubusercontent.com/tinelese/wivre-plugins/main/packages/registry.json
```

Définissez la variable d’environnement `WIVRE_PLUGIN_MARKETS` de la passerelle avec ce tableau JSON. Adaptez l’URL, collez la clé publique vérifiée en Base64 sans remplissage et redémarrez la passerelle. Ce tableau remplace le catalogue hors ligne fourni et accepte jusqu’à 16 sources. Un tableau vide `[]` désactive la place de marché.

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

Avec les fichiers Compose de Wivre, affectez le tableau sur une seule ligne à `WIVRE_PLUGIN_MARKETS` dans le fichier `.env` du projet, puis recréez le service.

```sh
docker compose up -d --wait wivre
```

## 3 · Tester la mise à jour et le retour en arrière

Utilisez une autre passerelle sur laquelle vous n’avez jamais importé cet ID manuellement. En tant que propriétaire, installez et activez `1.0.0` depuis le catalogue. Faites une [sauvegarde](operations.md), vérifiez les changements, passez à `1.1.0` et revenez à `1.0.0`. À chaque étape, créez un canal et choisissez **My provider**. Le nombre de modèles proposés doit suivre **1 → 2 → 1**. Annulez sans envoyer de requête.

En cas de conflit, conservez l’installation et vérifiez l’ID, l’URL du catalogue, la clé publique et la méthode d’installation initiale. La désinstallation efface le KV de cette installation. La purge des tables gérées supprime aussi leurs données. Un retour en arrière n’annule ni les actions externes ni les migrations.

---

← [Consulter le solde du fournisseur](quota.md)　 · 　[Référence de l’API](reference.md) →
