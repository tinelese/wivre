<p align="center">
  <img src="frontend/public/wivre-mark.png" width="82" alt="">
</p>

<h1 align="center">Wivre</h1>

<p align="center">Une passerelle d’IA à héberger chez vous ou sur les serveurs de votre équipe.</p>

<p align="center" class="languages">
  <a href="README.md" lang="en">English</a>&nbsp;·
  <a href="README.zh-CN.md" lang="zh-CN">简体中文</a>&nbsp;·
  <a href="README.ja-JP.md" lang="ja">日本語</a>&nbsp;·
  <a href="README.ko-KR.md" lang="ko">한국어</a>&nbsp;·
  <a href="README.es-ES.md" lang="es">Español</a>&nbsp;·
  <a href="README.zh-TW.md" lang="zh-TW">繁體中文</a>&nbsp;·
  <a href="README.fr-FR.md" lang="fr" aria-current="true"><strong>Français</strong></a>&nbsp;·
  <a href="README.ru-RU.md" lang="ru">Русский</a>
</p>

<p align="center" class="actions">
  <a href="https://github.com/tinelese/wivre/releases"><strong>Télécharger la bêta</strong></a>&nbsp;·
  <a href="docs/fr/index.md">Lire le guide</a>&nbsp;·
  <a href="docs/fr/deploy.md">Déployer sur un serveur</a>&nbsp;·
  <a href="docs/fr/extensions.md">Créer une extension</a>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/showcase-fr-overview-dark.png">
    <img src="docs/assets/showcase-fr-overview-light.png" alt="Espace de travail de l’équipe dans Wivre avec les requêtes récentes, un échec et l’adresse de connexion des clients." width="100%">
  </picture>
</p>

<p align="center">
  Sur les trois requêtes envoyées à un fournisseur simulé, deux ont abouti. Vous pouvez ouvrir celle qui a échoué depuis la vue d’ensemble.<br>
  <a href="docs/assets/showcase-fr-overview-light.png">Taille réelle · Thème clair</a> · <a href="docs/assets/showcase-fr-overview-dark.png">Taille réelle · Thème sombre</a>
</p>

Accédez aux API d’OpenAI, d’Anthropic et de Gemini depuis une seule passerelle. Configurez chaque fournisseur une fois et attribuez une clé de projet à chaque outil. Si une requête échoue, vous pouvez voir quels canaux Wivre a essayés et dans quel ordre. [Découvrir cet exemple](docs/fr/gateway.md).

La console est disponible en français, anglais, chinois simplifié, coréen, japonais, espagnol et russe. Les captures utilisent des données de démonstration.

## Où exécuter Wivre ?

| Plateforme | Premiers pas |
|---|---|
| **Ordinateur** | [Windows x64, macOS universel et Linux x64](docs/fr/install.md) · Exécutez Wivre en local ou administrez une passerelle distante en HTTPS. |
| **Android** | [Choisissez un APK](docs/fr/install.md) pour Android 7.0 ou une version ultérieure. Exécutez Wivre sur le téléphone ou administrez une passerelle distante. |
| **Terminal** | [CLI pour Linux, macOS et Windows](docs/fr/cli.md) · Démarrez le service ou interrogez une passerelle depuis un script. |
| **Serveur** | [Docker Compose](deploy/compose.yaml) · [PostgreSQL](docker-compose.yml) · [Kubernetes](deploy/helm/) · [systemd](deploy/VPS-LOOPBACK.md) |

**Beta 30** · [Paquets et SHA-256](https://github.com/tinelese/wivre/releases/tag/v1.0.0-beta30) · [Historique des modifications](CHANGELOG.md) · [Périmètre des vérifications](WIVRE-STATUS.md)

[Migrer les canaux depuis AxonHub](plugins/migration/axonhub-channels/README.md) · [Extensions publiques et guides de développement](https://github.com/tinelese/wivre-plugins/blob/main/README.fr-FR.md)

Pour lire le guide hors ligne, extrayez intégralement l’archive `wivre-manual-1.0.0-beta30.zip`, puis ouvrez `index.html`.

> **Avant l’installation.** Ce guide concerne la version `v1.0.0-beta30`. Vérifiez les fichiers téléchargés à l’aide du fichier `SHA256SUMS` de la même version. Les paquets de l’application de bureau et de la CLI ne portent pas la signature de production de l’éditeur. La version macOS n’a pas fait l’objet d’une notarisation par Apple. Sur Android, chaque bêta dispose de son propre profil et utilise un certificat de débogage.

> **Avant toute mise à jour, [sauvegardez l’application et ses données](docs/fr/operations.md).** L’ouverture d’une base de données d’une ancienne version de Wivre peut entraîner sa mise à niveau. Pour une nouvelle installation, utilisez un profil vierge. Wivre refuse les bases de données AxonHub.

## Démarrer la passerelle en local

Choisissez l’une des trois méthodes ci-dessous. Elles utilisent toutes le port 8090. Après le démarrage, ouvrez <http://127.0.0.1:8090/> et créez le compte propriétaire avant d’ouvrir l’accès à d’autres utilisateurs. Les applications de bureau et Android utilisent par défaut `127.0.0.1:18090` sur leurs appareils respectifs.

### Docker Compose

Enregistrez [compose.yaml](deploy/compose.yaml) dans un répertoire dédié. Après avoir installé Docker et Compose v2, démarrez la passerelle depuis ce répertoire et vérifiez son état.

```sh
docker compose up -d --wait
docker compose exec wivre wivre doctor --json
```

Avant la création du compte propriétaire, `isInitialized` peut valoir `false` même si la passerelle fonctionne correctement.

SQLite stocke les données dans le volume `wivre_data`. Conservez le même nom de projet Compose et veillez à ce qu’une seule instance écrive dans la base. Arrêtez le service avec `docker compose down` pour conserver le volume.

L’[image GHCR](https://github.com/tinelese/wivre/pkgs/container/wivre) prend en charge `linux/amd64` et `linux/arm64`. Pour une [installation hors ligne](docs/fr/deploy.md#installation-hors-ligne), utilisez l’archive du conteneur et le fichier Compose de la même version.

### Docker CLI

Pour lancer Wivre sans Compose, utilisez plutôt les commandes suivantes. Docker conserve la base de données dans un volume distinct nommé `wivre_standalone`. Arrêtez le conteneur avec `docker stop wivre` et redémarrez-le avec `docker start wivre`.

```sh
docker run -d --name wivre --restart unless-stopped \
  -p 127.0.0.1:8090:8090 -v wivre_standalone:/data \
  -e WIVRE_SERVER_HOST=0.0.0.0 -e WIVRE_SERVER_PORT=8090 \
  -e WIVRE_DB_DIALECT=sqlite3 \
  -e 'WIVRE_DB_DSN=file:/data/wivre.db?cache=shared&_fk=1&_pragma=journal_mode(WAL)' \
  ghcr.io/tinelese/wivre:1.0.0-beta30
docker inspect -f '{{.State.Health.Status}}' wivre
```

Si l’état est `starting`, patientez quelques secondes et répétez la dernière commande. Dès qu’il passe à `healthy`, vérifiez la passerelle avec `docker exec wivre wivre doctor --json`.

### Ligne de commande

Décompressez l’[archive de la CLI](https://github.com/tinelese/wivre/releases) adaptée à votre plateforme. Une fois `wivre` dans le `PATH`, exécutez ces commandes dans un nouveau répertoire privé.

```sh
wivre init
wivre config validate
wivre serve
```

Pour les démarrages suivants, exécutez `wivre serve` dans le même répertoire. Si la passerelle existe déjà, passez l’étape d’initialisation et indiquez son URL racine sans `/v1` dans `WIVRE_URL`. Pour les connexions à distance, utilisez HTTPS.

## Connecter un fournisseur et créer une clé

Dans **Fournisseurs**, ajoutez un compte et choisissez un mode d’authentification pris en charge par le fournisseur. Sélectionnez un modèle accessible à ce compte, enregistrez le canal et activez-le.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/showcase-fr-channels-dark.png">
    <img src="docs/assets/showcase-fr-channels-light.png" alt="Paramètres des fournisseurs et des canaux dans Wivre pour connecter un compte et sélectionner des modèles." width="100%">
  </picture>
</p>

<p align="center">
  Le canal associe un compte chez le fournisseur aux modèles accessibles avec ce compte. Conservez les identifiants du fournisseur dans le canal uniquement.<br>
  Les quatre coches vertes confirment que le fournisseur simulé a réussi les deux recherches, la génération et la retouche d’images.<br>
  <a href="docs/assets/showcase-fr-channels-light.png">Taille réelle · Thème clair</a> · <a href="docs/assets/showcase-fr-channels-dark.png">Taille réelle · Thème sombre</a>
</p>

Sélectionnez le projet voulu. Dans **Clés API**, créez une clé de projet par client et ne communiquez à chacun que sa propre clé.

## Envoyer votre première requête

Si vous utilisez Docker, installez d’abord la CLI sur la machine hôte. Dans un autre terminal, [affectez la clé du projet à `WIVRE_API_KEY` de manière sécurisée](docs/fr/clients.md). Exécutez les commandes une par une. Dans la liste de `wivre models`, choisissez un modèle compatible avec Chat Completions. Remplacez `MODEL_ID` par son identifiant exact, puis saisissez un court message à l’invite.

> **Consultez d’abord les tarifs du fournisseur.** Les tests et les requêtes réelles peuvent être facturés.

```sh
wivre models
wivre ask --model MODEL_ID
wivre usage --json
```

Dans la vue d’ensemble, ouvrez **Connecter un client** pour copier la configuration. Si la passerelle est déployée sous un préfixe de chemin, conservez ce préfixe dans l’URL. [Exemples de configuration par client](docs/fr/clients.md).

| Client | URL de base de la passerelle locale |
|---|---|
| Wivre CLI · Claude Code | `http://127.0.0.1:8090` |
| Codex · OpenAI SDK · Cursor | `http://127.0.0.1:8090/v1` |
| Gemini REST | `http://127.0.0.1:8090/v1beta` |

## Suivre une requête et vérifier la consommation

Dans **Requêtes**, ouvrez une requête pour examiner les canaux essayés, la durée de chaque tentative et la réponse éventuelle, si elle a été enregistrée. Dans **Usage de la passerelle**, choisissez le même projet et la même période pour comparer les requêtes aux relevés de consommation.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/showcase-fr-usage-dark.png">
    <img src="docs/assets/showcase-fr-usage-light.png" alt="Consommation de la passerelle pour trois requêtes, dont deux réussies, et deux relevés totalisant 120 tokens." width="100%">
  </picture>
</p>

<p align="center">
  Seules les deux requêtes qui ont abouti ont généré un relevé de consommation. À raison de 60 tokens chacune, elles totalisent 120 tokens.<br>
  <a href="docs/assets/showcase-fr-usage-light.png">Taille réelle · Thème clair</a> · <a href="docs/assets/showcase-fr-usage-dark.png">Taille réelle · Thème sombre</a>
</p>

`wivre usage --json` affiche les totaux cumulés pour la clé actuelle. Le champ `request_count` indique le nombre de relevés de consommation. En l’absence de tarif, le coût reste inconnu. Si seuls certains relevés sont tarifés, le montant affiché est leur sous-total. [Comprendre le décompte des requêtes et des coûts](docs/fr/gateway.md).

## Guides et références

| Tâche | Ressources |
|---|---|
| Administrer une passerelle | [Routage et tarification](docs/fr/gateway.md) · [Stockage](STORAGE.md) · [Restauration](RECOVERY.md) |
| Étendre les fonctions d’un fournisseur | [Premier paquet](docs/fr/extensions.md) · [Quotas du fournisseur](docs/fr/quota.md) · [Hooks et pages](docs/fr/sdk.md) · [Signature et publication](docs/fr/publishing.md) |
| Connecter un client | [Routes de l’API](docs/fr/reference.md) · [Guides détaillés en anglais](docs/en/advanced.md) |
| Contribuer | [Guide du code source](docs/fr/development.md) · [Compilation](BUILDING.md) · [Android](android/README.md) · [Signaler un problème](https://github.com/tinelese/wivre/issues/new/choose) · [Signaler un problème de sécurité en privé](SECURITY.md) |

## Star History

<p align="center">Suivez l’évolution du nombre d’étoiles de Wivre sur GitHub avec <a href="https://www.star-history.com/?repos=tinelese%2Fwivre&amp;type=date&amp;legend=top-left">Star History</a>.</p>

<!-- live-chart -->
<p align="center">
  <a href="https://www.star-history.com/?repos=tinelese%2Fwivre&amp;type=date&amp;legend=top-left">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/chart?repos=tinelese/wivre&amp;type=date&amp;theme=dark&amp;legend=top-left">
      <img src="https://api.star-history.com/chart?repos=tinelese/wivre&amp;type=date&amp;legend=top-left" alt="Nombre d’étoiles de Wivre sur GitHub au fil du temps." width="560">
    </picture>
  </a>
</p>
<!-- /live-chart -->

## Crédits et licences

Wivre est développé et maintenu de façon indépendante à partir d’[un instantané documenté du code source d’AxonHub](MODIFICATIONS.md). Pour connaître les auteurs d’origine et les licences des composants, consultez [NOTICE](NOTICE), la [licence principale](LICENSE), la [licence du module LLM](llm/LICENSE) et les [mentions relatives aux composants tiers de l’interface](frontend/THIRD-PARTY-NOTICES.md).
