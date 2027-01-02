**[Wivre](README.md)**  /  [Guide de Wivre](index.md)  /  02

[English](../en/cli.md) · [简体中文](../zh/cli.md) · [日本語](../ja/cli.md) · [한국어](../ko/cli.md) · [Español](../es/cli.md) · [繁體中文](../zh-TW/cli.md) · **Français** · [Русский](../ru/cli.md)

# Ligne de commande

L’exécutable `wivre` héberge la console web et sert aussi de client. Les commandes comme `models` s’exécutent une seule fois. Pour utiliser une passerelle existante, passez l’initialisation et définissez `WIVRE_URL`.

## Démarrer en local

Décompressez le fichier `wivre-cli` adapté à votre plateforme depuis les [versions publiées](https://github.com/tinelese/wivre/releases). Choisissez `darwin` pour macOS, `amd64` pour x64 et `arm64` pour les puces Apple ou ARM64. Les exemples supposent que `wivre` figure dans le `PATH`. Depuis le dossier extrait, utilisez `./wivre` ou `.\wivre.exe`.

```sh
wivre init
wivre config validate
wivre serve
```

Exécutez ces commandes dans un nouveau répertoire privé. `init` crée `config.yml` une seule fois. Ouvrez `http://127.0.0.1:8090/` pour configurer le propriétaire. Arrêtez le processus avec Ctrl+C. Par la suite, lancez simplement `wivre serve` depuis le même répertoire. Même avec `--config FILE`, le chemin relatif `wivre.db` est résolu depuis le répertoire de travail.

> Sans argument, `wivre` démarre le serveur. En l’absence de configuration et de variables d’environnement, il écoute sur `0.0.0.0:8090`. Le fichier initial limite l’écoute à la machine locale. Vérifiez les variables héritées avant le premier démarrage.

**Le port 8090 est occupé ?** Dans un terminal interactif, `wivre` et `wivre serve` demandent un autre port entre 1 et 65535. Saisissez `q` pour annuler si une autre instance risque d’utiliser la même base. Le choix vaut pour ce lancement uniquement. Utilisez l’adresse affichée au démarrage avec `--url` ou `WIVRE_URL`. Il n’y a pas de question avec `--config` explicite, `WIVRE_SERVER_PORT`, un fichier PID, le mode JSON ou une exécution non interactive.

## Utiliser une passerelle existante

```sh
wivre status --url http://127.0.0.1:8090
wivre doctor --url http://127.0.0.1:8090 --json
```

Pour Wivre Desktop sur la même machine, utilisez `18090` dans les deux commandes. Définissez `WIVRE_URL` pour les suivantes.

Indiquez l’adresse racine sans `/v1`. `--url` prime sur `WIVRE_URL`. Vous pouvez aussi utiliser `--config FILE` pour sélectionner l’adresse locale et ignorer `WIVRE_URL`. HTTPS est obligatoire à distance. HTTP est réservé au bouclage. La CLI refuse les redirections. Seules les trois commandes suivantes transmettent la clé du projet.

Dans un autre terminal, affectez une **clé de projet Wivre** à `WIVRE_API_KEY` de manière sécurisée. Définissez `WIVRE_URL` si nécessaire. Remplacez `MODEL_ID` par un identifiant exact renvoyé par `models`. La requête peut être facturée.

```sh
wivre models
wivre ask --model MODEL_ID
wivre usage --json
```

## Commandes et scripts

| Commande | Résultat |
|---|---|
| `wivre status` | État, version et durée de fonctionnement |
| `wivre doctor` | Vérifie aussi si le propriétaire est configuré |
| `wivre models` | Identifiants des modèles accessibles à cette clé, un par ligne |
| `wivre usage` | Cumul des relevés, tokens et coûts connus pour cette clé |
| `wivre ask --model ID` | Envoie une requête texte via Chat Completions |
| `wivre version` · `wivre build-info` | Version locale et détails de compilation hors ligne |
| `wivre version --check --beta` | Inclut les bêtas publiques. Pour les exclure, utilisez `--stable` |
| `wivre help COMMAND` | Options de la commande |

`ask` lit une ligne en mode interactif ou jusqu’à 1 Mio de texte UTF-8 depuis un flux d’entrée. Le client envoie une seule requête sans streaming. La passerelle peut réessayer auprès du fournisseur selon les règles de routage. Le délai `--timeout` vaut par défaut `2m` pour `ask` et `5s` pour les autres requêtes à la passerelle. Le maximum est `1h`.

Dans un script, passez `--json`. Les résultats arrivent sur la sortie standard et les erreurs sur la sortie d’erreur. Le code de sortie vaut `0` en cas de succès, `1` en cas d’échec d’exécution et `2` pour des arguments incorrects. Lisez `has_update` dans le JSON de `version --check`. La détection d’une mise à jour est un succès.

```sh
wivre config get server.port
wivre config preview --json
wivre config validate --config ./config.yml
wivre version --check --json
```

`config validate` contrôle la configuration sans ouvrir la base. `preview` masque les identifiants connus et les chaînes de connexion. Vérifiez les autres données privées avant tout partage. Les variables `WIVRE_*` ont priorité sur le fichier de configuration. Sous Unix, `wivre reload` nécessite un fichier chargé et `server.pid_file`. Seules les règles d’accès IP sont rechargées. Les autres changements nécessitent un redémarrage.

## Installation par script

Pour gérer la CLI par script, exécutez dans le dossier extrait la commande de votre système en précisant la version, avec le compte prévu pour le service. `WIVRE_HOME` définit le dossier des données et `WIVRE_BIN_DIR` celui des exécutables. Le script vérifie l’archive et laisse la passerelle à l’arrêt.

| Linux · macOS | Windows · PowerShell |
|---|---|
| `bash ./deploy/install.sh v1.0.0-beta31` | `.\deploy\install.ps1 v1.0.0-beta31` |

Hors ligne, faites pointer `WIVRE_ARTIFACT_DIR` vers le dossier contenant l’archive d’origine de la CLI et le fichier `SHA256SUMS` de la même version. Précisez la version. Utilisez `start`, `stop` et `restart` du même dossier. Arrêtez l’instance et faites une [sauvegarde](operations.md) avant `upgrade`. Conservez les mêmes variables de répertoire.

---

← [Ordinateur et Android](install.md)　 · 　[Déploiement avec Docker et Kubernetes](deploy.md) →
