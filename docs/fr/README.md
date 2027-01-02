<h1 align="center"><img src="../../frontend/public/wivre-mark.png" width="48" align="center" alt=""> Wivre</h1>

<p align="center"><strong>Une passerelle IA auto-hébergée pour les clients OpenAI, Anthropic et Gemini.</strong><br>Répartissez les requêtes entre fournisseurs, suivez chaque tentative et consultez les coûts par projet.</p>

<p align="center" class="languages"><a href="../../README.md" lang="en">English</a> · <a href="../zh/README.md" lang="zh-CN">简体中文</a> · <a href="../ja/README.md" lang="ja">日本語</a> · <a href="../ko/README.md" lang="ko">한국어</a> · <a href="../es/README.md" lang="es">Español</a> · <a href="../zh-TW/README.md" lang="zh-TW">繁體中文</a> · <a href="README.md" lang="fr" aria-current="true"><strong>Français</strong></a> · <a href="../ru/README.md" lang="ru">Русский</a></p>
<p align="center" class="actions"><a href="https://github.com/tinelese/wivre/releases/tag/v1.0.0-beta31"><strong>Télécharger la Beta 31</strong></a> &nbsp;·&nbsp; <a href="index.md">Guide</a> &nbsp;·&nbsp; <a href="https://github.com/tinelese/wivre-plugins/blob/main/docs/fr/README.md">Extensions</a> &nbsp;·&nbsp; <a href="https://github.com/tinelese/wivre/issues/new?template=07-fr-FR.yml">Signaler un problème</a></p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="../assets/showcase-fr-overview-dark.png">
    <img src="../assets/showcase-fr-overview-light.png" alt="Espace de travail de l’équipe dans Wivre avec les requêtes récentes, un échec et l’adresse de connexion des clients." width="100%">
  </picture>
</p>

## Installer Wivre

**[Windows x64](https://github.com/tinelese/wivre/releases/download/v1.0.0-beta31/wivre-desktop-setup-1.0.0-beta31-amd64.exe) · [macOS](https://github.com/tinelese/wivre/releases/download/v1.0.0-beta31/wivre-desktop-1.0.0-beta31-macos-universal.zip) · [Linux x64](https://github.com/tinelese/wivre/releases/download/v1.0.0-beta31/wivre-desktop-1.0.0-beta31-linux-amd64.tar.gz) · [APK Android](install.md) · [CLI](cli.md)**

[Tous les fichiers](https://github.com/tinelese/wivre/releases/tag/v1.0.0-beta31) · [Installation](install.md) · [Manuel hors ligne](https://github.com/tinelese/wivre/releases/download/v1.0.0-beta31/wivre-manual-1.0.0-beta31.zip)

> Vérifiez les fichiers avec le `SHA256SUMS` de la même version. Les applications de bureau et la CLI ne sont pas signées. La version macOS n’est pas notariée et Android utilise une signature de distribution depuis la bêta 32. Exportez les données de l’ancienne application de débogage. [Sauvegardez vos données](operations.md) avant la mise à jour.

## Démarrer avec Docker Compose

Enregistrez [compose.yaml](https://github.com/tinelese/wivre/releases/download/v1.0.0-beta31/compose.yaml) dans un dossier vide et exécutez ces commandes depuis ce dossier.

```sh
docker compose up -d --wait
docker compose exec wivre wivre doctor --json
```

Ouvrez la [console locale](http://127.0.0.1:8090/) et créez le compte propriétaire avant d’autoriser l’accès réseau. Pour un serveur distant, consultez le [guide de déploiement](deploy.md).

## Connecter un client

1. Dans **Fournisseurs**, ajoutez un canal, choisissez un modèle disponible et activez le canal.
2. Créez une clé de projet dans **Clés API** et copiez l’adresse dans **Connecter un client**. Les clients compatibles avec OpenAI utilisent `http://127.0.0.1:8090/v1` par défaut.
3. Envoyez un message. Vérifiez le chemin dans **Requêtes** et le coût dans **Usage de la passerelle**. Des frais peuvent être facturés par le fournisseur.

[Clients](clients.md) · [Canaux et routage](gateway.md) · [Compilation](development.md) · [Versions](../releases/CHANGELOG.md) · [Sécurité](../../.github/SECURITY.md)

---

**Remerciements** · Wivre s’appuie sur [AxonHub](https://github.com/looplj/axonhub). [Modifications](../legal/MODIFICATIONS.md) · [Licences et crédits](../../NOTICE) · [LICENSE](../../LICENSE)
