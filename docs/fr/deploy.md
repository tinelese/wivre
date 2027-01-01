**[Wivre](../../README.fr-FR.md)**  /  [Guide de Wivre](index.md)  /  03

[English](../en/deploy.md) · [简体中文](../zh/deploy.md) · [日本語](../ja/deploy.md) · [한국어](../ko/deploy.md) · [Español](../es/deploy.md) · [繁體中文](../zh-TW/deploy.md) · **Français** · [Русский](../ru/deploy.md)

# Déploiement avec Docker et Kubernetes

Beta 29 est une version candidate. Les téléchargements publics, les exemples Docker et les commandes d’installation du serveur utilisent toujours Beta 28. Les nouvelles commandes de l’interface nécessitent Beta 29.

Les images Wivre pour `linux/amd64` et `linux/arm64` sont publiées sur [GitHub Container Registry](https://github.com/tinelese/wivre/pkgs/container/wivre). Pour un essai, utilisez une étiquette de version. Pour reproduire le déploiement, fixez l’empreinte de l’index multiplateforme. Les bêtas laissent `latest` inchangée.

## Démarrer avec SQLite

Sur un hôte équipé de Docker et de Compose v2, enregistrez [compose.yaml](../../deploy/compose.yaml) dans un répertoire dédié. Exécutez les commandes suivantes dans ce répertoire. La configuration inclut la console, une sonde de disponibilité et un volume nommé persistant.

```sh
docker compose up -d --wait
docker compose exec wivre wivre doctor --json
```

Ouvrez `http://127.0.0.1:8090/` sur l’hôte et créez le compte propriétaire avant toute exposition externe. Pour un serveur distant, ouvrez d’abord un tunnel SSH. Tant que la configuration est inachevée, `doctor` peut indiquer `isInitialized: false`.

```sh
ssh -N -L 8090:127.0.0.1:8090 user@gateway.example.org
```

Sur l’hôte, le port est limité à l’interface de bouclage. Dans le conteneur, Wivre écoute sur `0.0.0.0:8090`, s’exécute sous l’identité `65532:65532` et écrit dans `/data`. Conservez le nom du projet Compose pour retrouver le volume `wivre_data`. Arrêtez le service avec `docker compose down` en préservant les volumes. Une seule instance doit écrire dans SQLite.

## Docker CLI

Pour lancer Wivre sans Compose, utilisez plutôt les commandes suivantes. Docker conserve la base de données dans un volume distinct nommé `wivre_standalone`. Arrêtez le conteneur avec `docker stop wivre` et redémarrez-le avec `docker start wivre`.

```sh
docker run -d --name wivre --restart unless-stopped \
  -p 127.0.0.1:8090:8090 -v wivre_standalone:/data \
  -e WIVRE_SERVER_HOST=0.0.0.0 -e WIVRE_SERVER_PORT=8090 \
  -e WIVRE_DB_DIALECT=sqlite3 \
  -e 'WIVRE_DB_DSN=file:/data/wivre.db?cache=shared&_fk=1&_pragma=journal_mode(WAL)' \
  ghcr.io/tinelese/wivre:1.0.0-beta28
docker inspect -f '{{.State.Health.Status}}' wivre
```

Si l’état est `starting`, patientez quelques secondes et répétez la dernière commande. Dès qu’il passe à `healthy`, vérifiez la passerelle avec `docker exec wivre wivre doctor --json`.

## Installation hors ligne

Si l’hôte ne peut pas accéder à GHCR, téléchargez `compose.yaml`, `SHA256SUMS` et l’archive de l’image depuis [la même version](https://github.com/tinelese/wivre/releases). Vérifiez les sommes de contrôle de l’archive et du fichier Compose avant de les transférer. Remplacez `ARCH` par `amd64` ou `arm64` selon l’architecture de l’hôte Docker. Pour une nouvelle installation avec SQLite, exécutez ces commandes dans le répertoire contenant les deux fichiers.

```sh
docker load -i wivre-container-1.0.0-beta28-linux-ARCH.tar.gz
docker compose up -d --pull never --wait
docker compose exec wivre wivre doctor --json
```

## PostgreSQL

Pour PostgreSQL, utilisez [docker-compose.yml](../../docker-compose.yml) à la racine du dépôt. Placez à côté un fichier `config.yml` lisible par l’UID 65532. Pour une nouvelle instance, `{}` suffit. Définissez `DB_PASSWORD` et `POSTGRES_IMAGE` dans l’environnement du service ou dans un fichier `.env` privé. Pour une nouvelle installation, vous pouvez choisir `postgres:17-alpine`.

```sh
docker compose -f docker-compose.yml up -d --wait
docker compose -f docker-compose.yml exec wivre wivre doctor --json
```

**Volumes PostgreSQL existants** · Conservez le nom du projet, `postgres_data`, les identifiants et la version majeure de PostgreSQL. Changer de moteur ou de version majeure nécessite une migration distincte. Gardez les médias externes et les sauvegardes hors du conteneur.

## HTTPS et préfixes de chemin

Pour servir Wivre sous `/studio`, définissez `WIVRE_SERVER_BASE_PATH=/studio` et conservez le préfixe lors du transfert. Vérifiez `/studio/health` et `/studio/meta/wivre.json`. L’[exemple Nginx](../../deploy/nginx.conf) partage le réseau du service `wivre` et charge le certificat et la clé depuis `/etc/nginx/ssl`. Autorisez la [négociation WebSocket](https://nginx.org/en/docs/http/websocket.html) et désactivez la mise en mémoire tampon des flux SSE.

## Fixer et mettre à jour la version

```sh
docker buildx imagetools inspect ghcr.io/tinelese/wivre:1.0.0-beta28
```

Dans le fichier `.env` du projet Compose, définissez `WIVRE_IMAGE=ghcr.io/tinelese/wivre@DIGEST`. Remplacez `DIGEST` par la valeur complète du `Digest` de l’index, avec un seul préfixe `sha256:`. Sauvegardez l’instance, puis récupérez l’image et recréez la passerelle dans le même projet Compose. Vérifiez la connexion du propriétaire, la liste des modèles et une ancienne requête. Conservez l’ancienne empreinte avec l’instantané initial. Consultez [Sauvegarde et restauration](operations.md).

```sh
docker compose pull wivre
docker compose up -d --wait wivre
docker compose exec wivre wivre doctor --json
```

## Kubernetes · Helm

Par défaut, le [chart Helm](../../deploy/helm) lit la clé `password` du Secret `wivre-postgres`. Pour une base externe, utilisez [values-production.yaml](../../deploy/helm/values-production.yaml) et la clé `dsn` du Secret `wivre-db`. Pour une instance SQLite avec stockage persistant, exécutez la commande ci-dessous à la racine du dépôt. Vérifiez la classe de stockage, les sauvegardes et les règles Ingress dans votre cluster.

```sh
helm install wivre ./deploy/helm -f ./deploy/helm/values-sqlite.yaml --wait
kubectl port-forward svc/wivre 8090:8090
```

---

← [Ligne de commande](cli.md)　 · 　[Connecter un client](clients.md) →
