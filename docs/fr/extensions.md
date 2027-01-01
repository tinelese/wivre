**[Wivre](../../README.fr-FR.md)**  /  [Guide de Wivre](index.md)  /  07

[English](../en/extensions.md) · [简体中文](../zh/extensions.md) · [日本語](../ja/extensions.md) · [한국어](../ko/extensions.md) · [Español](../es/extensions.md) · [繁體中文](../zh-TW/extensions.md) · **Français** · [Русский](../ru/extensions.md)

# Créer une extension

Commencez par un préréglage de fournisseur. Un seul fichier `manifest.json` suffit à préremplir le protocole, l’adresse et la liste des modèles d’un canal sans exécuter de JavaScript. Utilisez `wivre-plugin`, fourni avec la [Ligne de commande](cli.md).

Cet exemple nécessite une passerelle compatible avec `.wivplug`. Vérifiez que ce format figure dans `wivre-plugin --help`. Pour une ancienne version de la CLI, consultez le manuel correspondant.

## 1 · Créer le préréglage

```sh
wivre-plugin init ./sample example.provider
```

Ouvrez `sample/manifest.json`. Pour cet exercice, gardez `example.provider`. Avant diffusion, choisissez un identifiant unique en minuscules, composé de segments séparés par des points. L’hôte compare `axonhubVersion` à sa version de base. Le nom de ce champ fait partie du format du paquet.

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

Avant une requête réelle, remplacez `example.invalid` et `example-model` d’après la documentation du fournisseur. Un manifeste peut contenir 1 à 32 préréglages, chacun avec 1 à 128 identifiants de modèles distincts. Utilisez `openai` ou `anthropic` et une URL HTTPS sans identifiants, paramètres de requête ni fragment. Les utilisateurs renseignent leurs identifiants dans Wivre.

## 2 · Valider et empaqueter

```sh
wivre-plugin validate ./sample
wivre-plugin test ./sample
wivre-plugin pack ./sample ./example.provider-1.0.0.wivplug
```

`validate` et `test` chargent le paquet avec l’analyseur de l’hôte pour vérifier les déclarations, les ressources et les exports. Testez séparément le comportement à l’exécution. `wivre-plugin dev ./sample` répète le contrôle chaque seconde. Ne chargez que du code de confiance. `pack` crée un nouveau fichier et affiche l’identifiant, la version et le SHA-256.

Pour vérifier un paquet téléchargé, remplacez `SHA256` par l’empreinte de 64 caractères hexadécimaux minuscules fournie par un éditeur de confiance. L’archive est contrôlée avant le chargement des modules.

```sh
wivre-plugin verify ./example.provider-1.0.0.wivplug SHA256
```

Wivre importe aussi les anciennes archives ZIP `.axplugin`. Pour un ancien hôte, exécutez `wivre-plugin pack-legacy ./sample ./example.provider-1.0.0.axplugin` et vérifiez que l’hôte prend en charge les API utilisées.

### Transfert privé hors ligne

Les paquets du catalogue public ne nécessitent aucune phrase secrète. Pour un transfert privé, `passgen` génère une phrase aléatoire dans un fichier réservé à votre compte. Conservez-le hors des dossiers source et de publication et transmettez-le séparément. Si vous fournissez votre propre fichier, réservez-en l’accès à votre compte et utilisez une ligne de 12 à 4 096 octets qui ne contient pas uniquement des espaces.

```sh
wivre-plugin passgen ../private.pass
wivre-plugin seal ./example.provider-1.0.0.wivplug ./private.wivplug ../private.pass
```

Remplacez `SHA256` par l’empreinte du **fichier chiffré** obtenue auprès d’une source de confiance. Le destinataire exécute les deux dernières commandes en local et importe uniquement le paquet déchiffré. Utilisez de nouveaux chemins de sortie à chaque fois.

```sh
wivre-plugin verify ./private.wivplug SHA256 ../private.pass
wivre-plugin unseal ./private.wivplug ./restored.wivplug ../private.pass
```

## 3 · Vérifier le résultat dans Wivre

En tant que propriétaire d’une passerelle de test, ouvrez **Extensions → Importer un paquet**, sélectionnez le fichier `.wivplug` et examinez les droits. Activez-le dans **Installées**. Commencez à créer un canal et, avant de saisir les identifiants, choisissez **My provider**. Vérifiez l’URL, le protocole et le modèle. Annulez avant tout envoi à l’adresse d’exemple.

Désactivez l’extension et rouvrez la liste. Le préréglage doit avoir disparu. Les canaux existants conservent les valeurs enregistrées. Poursuivez avec [Consulter le solde du fournisseur](quota.md), [Hooks, pages et autorisations](sdk.md) ou [Signer et distribuer des extensions](publishing.md).

## Explorer les exemples

[Ces dix projets](../../plugins/examples/README.md) illustrent la consultation du solde, les hooks de requête, les pages, les tâches et le traitement des événements. Dans le manuel hors ligne, décompressez `examples.zip` dans le dossier de la page d’accueil `index.html`. Essayez d’abord `temperature-cap` sur une passerelle de test. L’exemple `failover-guard` peut désactiver un canal.

---

← [Sauvegarde et restauration](operations.md)　 · 　[Hooks, pages et autorisations](sdk.md) →
