**[Wivre](README.md)**  /  [v1.0.0-beta31](https://github.com/tinelese/wivre/releases/tag/v1.0.0-beta31)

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

1. Dans **Fournisseurs**, ajoutez un canal, vérifiez l’adresse, saisissez les identifiants et choisissez un modèle. **Enregistrer et ouvrir les tests** laisse le nouveau canal désactivé. Lancez les tests utiles, puis activez le canal. Les tests peuvent être facturés.

2. Sélectionnez le projet voulu et créez sa clé dans **Clés API**. Conservez les identifiants du fournisseur dans le canal. Dans la vue d’ensemble, ouvrez **Connecter un client** et copiez l’adresse.

3. Envoyez un court message depuis le client. Dans **Requêtes**, vérifiez le canal retenu, la réponse et les délais. Consultez **Usage de la passerelle** pour contrôler les tokens et les coûts.

## Guides pratiques

[Connecter un client](clients.md) · [Canaux, routage et consommation](gateway.md) · [Sauvegarde et restauration](operations.md) · [Référence de l’API](reference.md)

## Développement d’extensions

[Créer une extension](extensions.md) · [Hooks, pages et autorisations](sdk.md) · [Consulter le solde du fournisseur](quota.md) · [Signer et distribuer des extensions](publishing.md) · [Contribuer à Wivre](development.md)

La console est disponible en français, anglais, chinois simplifié, coréen, japonais, espagnol et russe. Les captures utilisent des données de démonstration.

---

[Ordinateur et Android](install.md) →
