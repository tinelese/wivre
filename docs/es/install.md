**[Wivre](../../README.es-ES.md)**  /  [Guía de Wivre](index.md)  /  01

[English](../en/install.md) · [简体中文](../zh/install.md) · [日本語](../ja/install.md) · [한국어](../ko/install.md) · **Español** · [繁體中文](../zh-TW/install.md) · [Français](../fr/install.md) · [Русский](../ru/install.md)

# Escritorio y Android

Descarga el archivo para tu sistema desde [GitHub Releases](https://github.com/tinelese/wivre/releases). Si el equipo no tiene entorno gráfico, usa la [Línea de comandos](cli.md). La aplicación de escritorio y la CLI pueden iniciar cada una su propia instancia.

## Elige el paquete

**Windows x64** · Ejecuta `wivre-desktop-setup-1.0.0-beta28-amd64.exe` para instalarlo en tu cuenta. Si prefieres la versión portátil, extrae todo el archivo terminado en `windows-amd64-portable.zip` y abre `Wivre.exe` sin mover los demás archivos.

**Browse** abre el selector de carpetas de Windows. Si eliges la carpeta principal, el instalador añade `Wivre` al final de la ruta. Si ya has elegido una carpeta con ese nombre, la usa tal cual. Al cancelar se conserva la ruta anterior.

**macOS** · Descomprime el archivo terminado en `macos-universal.zip` y mueve `Wivre.app` a Aplicaciones. El mismo paquete sirve para Intel y los chips de Apple.

**Linux x64** · Instala el paquete de escritorio `.deb` o `.rpm` con el gestor de paquetes del sistema, o extrae el archivo comprimido de `wivre-desktop`. Inicia Wivre desde el menú de aplicaciones o con `wivre-desktop`.

**Android 7.0 o posterior** · Instala el `debug.apk` correspondiente a la ABI de tu dispositivo. La mayoría de los móviles recientes usan `arm64-v8a`. También hay versiones para `armeabi-v7a`, `x86_64` y `x86`. Beta28 usa `io.github.tinelese.wivre.debug.beta28` y guarda sus datos por separado. Detén el servidor anterior desde la notificación antes de iniciar el nuevo.

## Verifica la descarga

Sustituye `FILE` por la ruta de la descarga y ejecuta el comando de tu sistema. Compara el resultado con la entrada del mismo nombre en el archivo `SHA256SUMS` de esa versión.

| | SHA-256 |
|---|---|
| Windows · PowerShell | `Get-FileHash -LiteralPath 'FILE' -Algorithm SHA256` |
| macOS | `shasum -a 256 'FILE'` |
| Linux | `sha256sum 'FILE'` |

**Firmas de la beta** · Los paquetes de escritorio y los archivos de la CLI no tienen firma de producción. La versión de macOS no está notarizada por Apple. Los APK de prueba usan un certificado de depuración. Para instalar `release-unsigned.apk` hace falta la firma del distribuidor. Si el hash no coincide, detente.

## Conexión local y remota

**Local** · El escritorio y Android usan `127.0.0.1:18090` en cada dispositivo. En el escritorio, abre la consola local en el navegador desde el menú de la bandeja. En Android, el servicio se ejecuta en primer plano y puedes detenerlo desde su notificación.

**Remota** · Introduce la raíz HTTPS de confianza con su puerto y prefijo, por ejemplo `https://gateway.example.org/studio`. Omite `/v1`. Comprueba la identidad de la instancia antes de iniciar sesión. En el teléfono, `127.0.0.1` apunta al propio teléfono.

## Buscar actualizaciones

Abre **Settings → Version & updates** para comprobar el servidor conectado. Activa **Include beta releases** para ver versiones preliminares. La comprobación automática se ejecuta al abrir Wivre, como máximo una vez al día. El panel de escritorio comprueba la aplicación local incluso durante una conexión remota. Lee las notas y haz una copia antes de actualizar.

---

← [Guía de Wivre](index.md)　 · 　[Línea de comandos](cli.md) →
