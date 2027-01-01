**[Wivre](README.md)**  /  [Guide de Wivre](index.md)  /  06

[English](../en/operations.md) · [简体中文](../zh/operations.md) · [日本語](../ja/operations.md) · [한국어](../ko/operations.md) · [Español](../es/operations.md) · [繁體中文](../zh-TW/operations.md) · **Français** · [Русский](../ru/operations.md)

# Sauvegarde et restauration

**Avant une mise à jour, conservez ensemble l’ancien programme et une copie cohérente de ses données.** À la première ouverture, Wivre peut convertir les enregistrements des versions antérieures de Wivre. Les bases d’autres passerelles sont refusées. Pour une nouvelle installation, utilisez un profil vide.

## Éléments à conserver

| Wivre Desktop | SQLite |
|---|---|
| Windows | `Wivre.exe` → `data` |
| macOS | `~/Library/Application Support/Wivre` |
| Linux | `~/.config/wivre-desktop` |

Sur **ordinateur**, quittez aussi l’application depuis la zone de notification. Copiez tout le profil, y compris `config.yml`, `owner.secret` et la base réellement utilisée. Vérifiez si le DSN pointe vers un autre chemin ou un serveur distinct. Protégez cette copie comme un mot de passe. Sur une autre machine, adaptez les chemins absolus de la copie avant le démarrage.

**Windows** · Au premier démarrage, si le dossier par défaut est vide, Wivre copie le profil reconnu dans `%APPDATA%\Wivre` et le cache par défaut de `%LOCALAPPDATA%\Wivre\WebView2`. Les originaux restent intacts et les profils ne sont jamais fusionnés. Pour restaurer séparément sans importation, définissez `WIVRE_DESKTOP_DATA_DIR` sur un chemin local absolu, privé et accessible en écriture. Vérifiez aussi le réglage de `WEBVIEW2_USER_DATA_FOLDER`.

**Android** · Conservez l’ancienne application et ses données. Chaque bêta de débogage utilise un profil distinct. Enregistrez la copie hors de l’application et testez sa restauration avant tout effacement ou désinstallation. Si le sélecteur ne s’ouvre pas, conservez les originaux et utilisez une sauvegarde externe vérifiée. En mode distant, sauvegardez le serveur.

**Sauvegarde et restauration** exporte les catégories choisies et peut inclure des identifiants. Les installations d’extensions, le KV et le secret JWT de l’instance en sont exclus. Sauvegardez séparément la base complète, les objets externes et vos clés de signature. Chiffrez et vérifiez chaque copie.

## Tester la restauration

1. Arrêtez les écritures avant de copier les fichiers. Pour SQLite en cours d’exécution, utilisez la [sauvegarde en ligne](https://sqlite.org/backup.html). Copier uniquement `wivre.db` risque de perdre les transactions encore dans le [WAL](https://sqlite.org/wal.html). Pour PostgreSQL et MySQL, utilisez la procédure de sauvegarde cohérente du moteur.

2. Restaurez dans un répertoire ou une base isolés et choisissez un autre port. Vérifiez les conflits par catégorie. Ignorer conserve les éléments en place, écraser les remplace. Contrôlez la connexion, les projets, les canaux, les extensions, les totaux de consommation et une réponse enregistrée.

3. Pour revenir en arrière, arrêtez la nouvelle version et gardez sa base pour comparaison. Ouvrez une nouvelle copie de l’instantané initial avec l’ancien programme. N’ouvrez jamais la base convertie avec une version antérieure. Réconciliez séparément les écritures intervenues depuis la mise à jour.

## Stockage et dépannage

**Stockage et nettoyage** · Commencez par Balanced. La collecte, la rétention et la compression se règlent séparément. Le changement de compression concerne les nouvelles écritures. Vérifiez l’estimation avant le nettoyage. Les pages réutilisables de SQLite comptent déjà dans le fichier, dont la taille peut rester inchangée.

**Erreur `30000`** · Retrouvez la requête à partir de l’identifiant de trace et de l’heure. Vérifiez la tentative en échec, le format d’API, le modèle et les champs avant de réessayer. Le code seul ne suffit pas à déterminer la cause. Déposez dans [Issues](https://github.com/tinelese/wivre/issues/new/choose) des étapes de reproduction expurgées, la version et la plateforme. Signalez les problèmes de sécurité [en privé](../../.github/SECURITY.md).

---

← [Canaux, routage et consommation](gateway.md)　 · 　[Créer une extension](extensions.md) →
