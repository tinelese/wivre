**[Wivre](README.md)**  /  [Guía de Wivre](index.md)  /  01

[English](../en/install.md) · [简体中文](../zh/install.md) · [日本語](../ja/install.md) · [한국어](../ko/install.md) · **Español** · [繁體中文](../zh-TW/install.md) · [Français](../fr/install.md) · [Русский](../ru/install.md)

# Escritorio y Android

Descarga el archivo para tu sistema desde [GitHub Releases](https://github.com/tinelese/wivre/releases). Si el equipo no tiene entorno gráfico, usa la [Línea de comandos](cli.md). La aplicación de escritorio y la CLI pueden iniciar cada una su propia instancia.

## Elige el paquete

**Windows x64** · Ejecuta `wivre-desktop-setup-1.0.0-beta31-amd64.exe` para instalarlo para el usuario actual. La versión portátil, cuyo nombre termina en `windows-amd64-portable.zip`, solo contiene `Wivre.exe`. Extráelo y ejecútalo. Los iconos están integrados.

**Browse** abre el selector de carpetas de Windows. Si eliges la carpeta principal, el instalador añade `Wivre` al final de la ruta. Si ya has elegido una carpeta con ese nombre, la usa tal cual. Al cancelar se conserva la ruta anterior.

Ambas ediciones guardan la base de datos local, los registros y la caché del navegador en `data` junto a `Wivre.exe`. Elige una carpeta privada con permiso de escritura. Antes de actualizar, cierra la versión anterior desde la bandeja y haz una [copia de seguridad](operations.md). Para cambiar de ubicación, mueve la carpeta completa.

**macOS** · Descomprime el archivo terminado en `macos-universal.zip` y mueve `Wivre.app` a Aplicaciones. El mismo paquete sirve para Intel y los chips de Apple.

**Linux x64** · Instala el paquete de escritorio `.deb` o `.rpm` con el gestor de paquetes del sistema, o extrae el archivo comprimido de `wivre-desktop`. Inicia Wivre desde el menú de aplicaciones o con `wivre-desktop`.

**Android 7.0 o posterior** · Instala el `release.apk` correspondiente a la ABI de tu dispositivo. La mayoría de los móviles recientes usan `arm64-v8a`. También hay versiones para `armeabi-v7a`, `x86_64` y `x86`. Desde la Beta 32, el paquete firmado es `io.github.tinelese.wivre`. Exporta una copia de la aplicación anterior, detén la pasarela y restaura en Wivre antes de borrar la versión anterior. [Android APK](https://github.com/tinelese/wivre/releases/tag/android-v1.0.0-beta32)

## Verifica la descarga

Sustituye `FILE` por la ruta de la descarga y ejecuta el comando de tu sistema. Compara el resultado con la entrada del mismo nombre en el archivo `SHA256SUMS` de esa versión.

| | SHA-256 |
|---|---|
| Windows · PowerShell | `Get-FileHash -LiteralPath 'FILE' -Algorithm SHA256` |
| macOS | `shasum -a 256 'FILE'` |
| Linux | `sha256sum 'FILE'` |

**Firmas de la beta** · Los paquetes de escritorio y los archivos de la CLI no tienen firma de producción. La versión de macOS no está notarizada por Apple. Android usa un certificado de distribución fijo. Si el hash no coincide, detente.

## Conexión local y remota

**Local** · El escritorio y Android usan `127.0.0.1:18090` en cada dispositivo. En el escritorio, abre la consola local en el navegador desde el menú de la bandeja. En Android, el servicio se ejecuta en primer plano y puedes detenerlo desde su notificación.

Tras elegir la pasarela local, las aplicaciones de escritorio y Android muestran el estado de inicio mientras se abre el espacio de trabajo. Las transiciones respetan la opción del sistema para reducir el movimiento.

**Remota** · Introduce la raíz HTTPS de confianza con su puerto y prefijo, por ejemplo `https://gateway.example.org/studio`. Omite `/v1`. Comprueba la identidad de la instancia antes de iniciar sesión. En el teléfono, `127.0.0.1` apunta al propio teléfono.

## Compartir la API local por LAN

**El acceso por LAN está desactivado al iniciar.** En la aplicación de escritorio o Android, el propietario puede pulsar **Acceso LAN · Desactivado** al inicio del espacio de trabajo local, en la vista personal o de equipo. El acceso directo no aparece en el navegador ni en espacios remotos.

En el escritorio, Inicio abre un diálogo sobre el área de trabajo. Comprueba la red IPv4 privada y pulsa **Compartir**. Ahí mismo puedes copiar la dirección o pulsar **Dejar de compartir**. La bandeja del sistema sigue disponible. Se requiere una pasarela HTTP local con autenticación. En Android, confirma el acceso y concede el permiso de red local si se solicita. Pulsa de nuevo el acceso directo para copiar la dirección o desactivar el acceso. También puedes hacerlo en la tarjeta de la pasarela en ejecución.

Copia la dirección `/v1` que aparece en un cliente de la misma subred y usa una clave de proyecto exclusiva. HTTP transmite las claves y el contenido sin cifrar. Comparte solo en redes de confianza. La consola permanece en el dispositivo.

Abre la dirección o la raíz en el navegador para copiar la URL y ver el comando de modelos. El rojo indica acceso activo, el negro inactivo y el ámbar un problema con instrucciones para reintentar.

Si Windows bloquea el acceso, la opción de red privada en **Cortafuegos** solicita autorización de administrador para esta aplicación, puerto TCP y subred local. Al desactivar el acceso, los clientes se desconectan de inmediato. La regla del cortafuegos permanece hasta que la elimines desde ese menú. Otros sistemas pueden pedir permiso para aceptar conexiones. Desactiva el acceso antes de cambiar de red. Android también lo desactiva al cambiar de red.

## Buscar actualizaciones

En los ajustes de versión y actualizaciones, comprueba la pasarela conectada. Activa la opción de incluir versiones beta para recibirlas. La comprobación automática se ejecuta al abrir el espacio de trabajo, como máximo una vez al día.

**Windows** · Si usas Beta 30, instala Beta 31 manualmente una vez. Después, elige **Actualizar Wivre** en el espacio local o busca actualizaciones desde la bandeja. Wivre descarga y verifica la nueva versión. Haz una copia de seguridad y elige **Instalar y reiniciar** para reemplazar `Wivre.exe` en la misma ruta. Puedes cancelar antes de instalar. Para pasarelas remotas, navegadores y otras plataformas, usa la página de versiones.

---

← [Guía de Wivre](index.md)　 · 　[Línea de comandos](cli.md) →
