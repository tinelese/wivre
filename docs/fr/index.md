**[Wivre](../../README.fr-FR.md)**  /  [v1.0.0-beta28](https://github.com/tinelese/wivre/releases)

[English](../en/index.md) · [简体中文](../zh/index.md) · [日本語](../ja/index.md) · [한국어](../ko/index.md) · [Español](../es/index.md) · [繁體中文](../zh-TW/index.md) · **Français** · [Русский](../ru/index.md)

# Guide de Wivre

Wivre relie vos outils d’IA aux fournisseurs de votre choix. Configurez chaque fournisseur une seule fois, attribuez une clé à chaque client et suivez le parcours d’une requête, des premières tentatives au coût enregistré.

## Choisir où exécuter la passerelle

| Objectif | Guide |
|---|---|
| Travailler en local ou administrer une passerelle HTTPS existante | [Ordinateur et Android](install.md) |
| Démarrer le service et l’appeler depuis un script | [Ligne de commande](cli.md) |
| Assurer un fonctionnement continu sur un serveur | [Déploiement avec Docker et Kubernetes](deploy.md) |

**Vous effectuez une mise à jour ?** Créez une sauvegarde cohérente et consultez le chapitre [Sauvegarde et restauration](operations.md) avant d’ouvrir la base de données avec la nouvelle version.

## Envoyer une première requête

1. Dans **Providers**, ajoutez un fournisseur et choisissez un mode d’authentification pris en charge. Sélectionnez un modèle accessible à votre compte, enregistrez le canal et activez-le. Le test peut être facturé.

2. Sélectionnez le projet voulu et créez sa clé dans **API Keys**. Conservez les identifiants du fournisseur dans le canal. Dans la vue d’ensemble, ouvrez **Connect a client** et copiez l’adresse.

3. Envoyez un court message depuis le client. Dans **Requests**, vérifiez le canal retenu, la réponse et les délais. Consultez **Gateway usage** pour contrôler les tokens et les coûts.

## Guides pratiques

[Connecter un client](clients.md) · [Canaux, routage et consommation](gateway.md) · [Sauvegarde et restauration](operations.md) · [Référence de l’API](reference.md)

## Développement d’extensions

[Créer une extension](extensions.md) · [Hooks, pages et autorisations](sdk.md) · [Consulter le solde du fournisseur](quota.md) · [Signer et distribuer des extensions](publishing.md) · [Contribuer à Wivre](development.md)

L’interface est disponible en anglais et en chinois simplifié. Les guides reprennent les libellés anglais ainsi que les noms exacts des commandes, protocoles et champs.

---

[Ordinateur et Android](install.md) →
