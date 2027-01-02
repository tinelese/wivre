**[Wivre](README.md)**  /  [Guide de Wivre](index.md)  /  01

[English](../en/install.md) · [简体中文](../zh/install.md) · [日本語](../ja/install.md) · [한국어](../ko/install.md) · [Español](../es/install.md) · [繁體中文](../zh-TW/install.md) · **Français** · [Русский](../ru/install.md)

# Ordinateur et Android

Téléchargez le fichier adapté à votre système sur [GitHub Releases](https://github.com/tinelese/wivre/releases). Sur un serveur sans interface graphique, utilisez la [Ligne de commande](cli.md). L’application de bureau et la CLI démarrent chacune leur propre passerelle.

## Choisir le bon fichier

**Windows x64** · Lancez `wivre-desktop-setup-1.0.0-beta31-amd64.exe` pour installer Wivre pour l’utilisateur actuel. Pour la version portable, extrayez le seul fichier `Wivre.exe` de l’archive se terminant par `windows-amd64-portable.zip`. Les icônes sont intégrées.

**Browse** ouvre le sélecteur de dossiers de Windows. Si vous choisissez un dossier parent, le programme ajoute `Wivre` à la fin du chemin. Si le dossier porte déjà ce nom, il est utilisé tel quel. L’annulation conserve le chemin initial.

Les deux éditions enregistrent la base locale, les journaux et le cache du navigateur dans `data` à côté de `Wivre.exe`. Choisissez un dossier privé accessible en écriture. Avant la mise à niveau, quittez l’ancienne version depuis la zone de notification et [sauvegardez le profil](operations.md). Déplacez ensuite le dossier entier si nécessaire.

**macOS** · Décompressez l’archive dont le nom se termine par `macos-universal.zip` et déplacez `Wivre.app` dans Applications. Le même paquet convient aux Mac Intel et aux Mac avec puce Apple.

**Linux x64** · Installez le paquet de bureau `.deb` ou `.rpm` avec le gestionnaire de paquets du système, ou décompressez l’archive `wivre-desktop`. Lancez l’application depuis le menu ou avec la commande `wivre-desktop`.

**Android 7.0 ou version ultérieure** · Installez le fichier `release.apk` correspondant à l’ABI de votre appareil. La plupart des téléphones récents utilisent `arm64-v8a`. Les autres choix sont `armeabi-v7a`, `x86_64` et `x86`. Depuis la bêta 32, le paquet signé est `io.github.tinelese.wivre`. Exportez une sauvegarde, arrêtez l’ancienne passerelle puis restaurez vos données dans Wivre avant de supprimer l’ancienne version. [Android APK](https://github.com/tinelese/wivre/releases/tag/android-v1.0.0-beta32)

## Vérifier le téléchargement

Remplacez `FILE` par le chemin du fichier téléchargé. Exécutez la commande adaptée à votre système et comparez le résultat à la ligne portant le même nom dans le fichier `SHA256SUMS` de cette version.

| | SHA-256 |
|---|---|
| Windows · PowerShell | `Get-FileHash -LiteralPath 'FILE' -Algorithm SHA256` |
| macOS | `shasum -a 256 'FILE'` |
| Linux | `sha256sum 'FILE'` |

**Signature de la bêta** · Les paquets de bureau et les archives de la CLI ne portent pas de signature de production. La version macOS n’a pas reçu la notarisation d’Apple. Android utilise un certificat de distribution fixe. En cas de différence d’empreinte, arrêtez-vous.

## Passerelle locale ou distante

**En local** · Sur ordinateur comme sur Android, chaque appareil utilise sa propre adresse `127.0.0.1:18090`. Ouvrez la console dans le navigateur depuis le menu de la zone de notification. Sur Android, la passerelle fonctionne au premier plan et peut être arrêtée depuis sa notification.

Après la sélection de la passerelle locale, les applications de bureau et Android affichent l’état du démarrage pendant l’ouverture de l’espace de travail. Les transitions respectent le réglage système de réduction des animations.

**À distance** · Saisissez l’adresse HTTPS de confiance avec le port et le préfixe éventuels, par exemple `https://gateway.example.org/studio`. Omettez `/v1`. Vérifiez l’identité de l’instance avant de vous connecter. Sur un téléphone, `127.0.0.1` désigne le téléphone lui-même.

## Partager l’API sur le réseau local

**L’accès au réseau local est désactivé au démarrage.** Dans l’application de bureau ou Android, le propriétaire peut sélectionner **Accès LAN · Désactivé** sur la page d’accueil de l’espace de travail local, en vue personnelle ou d’équipe. Ce raccourci est absent du navigateur et des espaces distants.

Sur ordinateur, l’accueil ouvre une boîte de dialogue dans l’espace de travail. Vérifiez le réseau IPv4 privé, puis choisissez **Activer le partage**. Vous pouvez y copier l’adresse ou choisir **Arrêter le partage**. La zone de notification reste accessible. Cette option nécessite une passerelle HTTP locale avec authentification. Sur Android, confirmez le partage et accordez l’accès au réseau local si nécessaire. Appuyez de nouveau sur le raccourci pour copier l’adresse ou arrêter le partage. La carte de la passerelle active offre les mêmes commandes.

Copiez l’adresse `/v1` affichée dans un client du même sous-réseau et utilisez une clé de projet dédiée. HTTP transmet les clés et le contenu en clair. Limitez le partage aux réseaux de confiance. La console reste sur l’appareil.

Ouvrez l’adresse ou sa racine pour copier l’URL et voir la commande de liste des modèles. Le rouge indique un partage actif, le noir un arrêt et l’orange un problème avec une action de reprise.

Si Windows bloque l’accès, l’option de réseau privé du menu **Pare-feu** demande une autorisation administrateur limitée à cette application, au port TCP et au sous-réseau local. L’arrêt du partage déconnecte immédiatement les clients. La règle du pare-feu reste en place jusqu’à sa suppression dans ce même menu. Les autres systèmes peuvent demander une autorisation de connexion entrante. Coupez le partage avant de changer de réseau. Android le coupe aussi automatiquement au changement de réseau.

## Rechercher les mises à jour

Dans les paramètres de version et de mise à jour, vérifiez la passerelle connectée. Activez les versions bêta pour les inclure. La vérification automatique a lieu à l’ouverture de l’espace de travail, au maximum une fois par jour.

**Windows** · Si vous utilisez la Beta 30, installez la Beta 31 manuellement une fois. Ensuite, choisissez **Mettre à jour Wivre** dans l’espace local ou recherchez les mises à jour depuis la zone de notification. Wivre télécharge et vérifie la nouvelle version. Sauvegardez vos données puis choisissez **Installer et redémarrer** pour remplacer `Wivre.exe` au même emplacement. Vous pouvez annuler avant l’installation. Pour les passerelles distantes, les navigateurs et les autres plateformes, utilisez la page des versions.

---

← [Guide de Wivre](index.md)　 · 　[Ligne de commande](cli.md) →
