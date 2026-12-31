**[Wivre](../../README.fr-FR.md)**  /  [Guide de Wivre](index.md)  /  01

[English](../en/install.md) · [简体中文](../zh/install.md) · [日本語](../ja/install.md) · [한국어](../ko/install.md) · [Español](../es/install.md) · [繁體中文](../zh-TW/install.md) · **Français** · [Русский](../ru/install.md)

# Ordinateur et Android

Téléchargez le fichier adapté à votre système sur [GitHub Releases](https://github.com/tinelese/wivre/releases). Sur un serveur sans interface graphique, utilisez la [Ligne de commande](cli.md). L’application de bureau et la CLI démarrent chacune leur propre passerelle.

## Choisir le bon fichier

**Windows x64** · Lancez `wivre-desktop-setup-1.0.0-beta28-amd64.exe` pour installer Wivre dans votre compte. Pour la version portable, extrayez tout le contenu de l’archive dont le nom se termine par `windows-amd64-portable.zip` et ouvrez `Wivre.exe` sans déplacer les autres fichiers.

**Browse** ouvre le sélecteur de dossiers de Windows. Si vous choisissez un dossier parent, le programme ajoute `Wivre` à la fin du chemin. Si le dossier porte déjà ce nom, il est utilisé tel quel. L’annulation conserve le chemin initial.

**macOS** · Décompressez l’archive dont le nom se termine par `macos-universal.zip` et déplacez `Wivre.app` dans Applications. Le même paquet convient aux Mac Intel et aux Mac avec puce Apple.

**Linux x64** · Installez le paquet de bureau `.deb` ou `.rpm` avec le gestionnaire de paquets du système, ou décompressez l’archive `wivre-desktop`. Lancez l’application depuis le menu ou avec la commande `wivre-desktop`.

**Android 7.0 ou version ultérieure** · Installez le fichier `debug.apk` correspondant à l’ABI de votre appareil. La plupart des téléphones récents utilisent `arm64-v8a`. Les autres choix sont `armeabi-v7a`, `x86_64` et `x86`. Beta28 utilise `io.github.tinelese.wivre.debug.beta28` et stocke ses données séparément. Arrêtez l’ancienne passerelle depuis sa notification avant de lancer la nouvelle.

## Vérifier le téléchargement

Remplacez `FILE` par le chemin du fichier téléchargé. Exécutez la commande adaptée à votre système et comparez le résultat à la ligne portant le même nom dans le fichier `SHA256SUMS` de cette version.

| | SHA-256 |
|---|---|
| Windows · PowerShell | `Get-FileHash -LiteralPath 'FILE' -Algorithm SHA256` |
| macOS | `shasum -a 256 'FILE'` |
| Linux | `sha256sum 'FILE'` |

**Signature de la bêta** · Les paquets de bureau et les archives de la CLI ne portent pas de signature de production. La version macOS n’a pas reçu la notarisation d’Apple. Les APK de test utilisent un certificat de débogage. L’installation de `release-unsigned.apk` nécessite la signature du distributeur. En cas de différence d’empreinte, arrêtez-vous.

## Passerelle locale ou distante

**En local** · Sur ordinateur comme sur Android, chaque appareil utilise sa propre adresse `127.0.0.1:18090`. Ouvrez la console dans le navigateur depuis le menu de la zone de notification. Sur Android, la passerelle fonctionne au premier plan et peut être arrêtée depuis sa notification.

**À distance** · Saisissez l’adresse HTTPS de confiance avec le port et le préfixe éventuels, par exemple `https://gateway.example.org/studio`. Omettez `/v1`. Vérifiez l’identité de l’instance avant de vous connecter. Sur un téléphone, `127.0.0.1` désigne le téléphone lui-même.

## Rechercher les mises à jour

Ouvrez **Settings → Version & updates** pour vérifier la passerelle connectée. Activez **Include beta releases** pour inclure les préversions. La vérification automatique s’effectue à l’ouverture de Wivre, au plus une fois par jour. Même en connexion distante, le panneau de bureau vérifie la version de l’application locale. Consultez les notes et sauvegardez vos données avant l’installation.

---

← [Guide de Wivre](index.md)　 · 　[Ligne de commande](cli.md) →
