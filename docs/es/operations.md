**[Wivre](README.md)**  /  [Guía de Wivre](index.md)  /  06

[English](../en/operations.md) · [简体中文](../zh/operations.md) · [日本語](../ja/operations.md) · [한국어](../ko/operations.md) · **Español** · [繁體中文](../zh-TW/operations.md) · [Français](../fr/operations.md) · [Русский](../ru/operations.md)

# Copias de seguridad y recuperación

**Antes de actualizar, conserva juntos el programa anterior y una copia coherente de sus datos.** Al abrir la base por primera vez, Wivre puede convertir registros de versiones anteriores de Wivre. Las bases de otras pasarelas se rechazan. Para empezar de cero, usa un perfil vacío.

## Qué debes conservar

| Wivre Desktop | SQLite |
|---|---|
| Windows | `Wivre.exe` → `data` |
| macOS | `~/Library/Application Support/Wivre` |
| Linux | `~/.config/wivre-desktop` |

En **escritorio**, sal también de la aplicación desde la bandeja. Copia el perfil completo, incluidos `config.yml`, `owner.secret` y la base real. Comprueba en el DSN si se usa otra ruta o un servidor aparte. Protege la copia como una contraseña. En otro equipo, ajusta las rutas absolutas de la copia antes de iniciar.

**Windows** · En el primer inicio, si el destino predeterminado está vacío, Wivre copia el perfil reconocido de `%APPDATA%\Wivre` y la caché predeterminada de `%LOCALAPPDATA%\Wivre\WebView2`. Conserva los originales sin fusionar perfiles. Para restaurar por separado sin importar datos, asigna a `WIVRE_DESKTOP_DATA_DIR` una ruta local absoluta, privada y con permiso de escritura. Comprueba también si definiste `WEBVIEW2_USER_DATA_FOLDER`.

**Android** · Conserva la aplicación anterior y sus datos. Cada beta de depuración tiene un perfil propio. Guarda la copia fuera de la aplicación y prueba la restauración antes de borrar datos o desinstalar. Si no aparece el selector, conserva los originales y usa una copia externa verificada. En modo remoto, haz la copia en el servidor.

**Copia de seguridad y restauración** exporta las categorías seleccionadas y puede incluir credenciales. Omite las instalaciones de extensiones, el KV y el secreto JWT de la instancia. Guarda aparte la base de datos completa, los objetos externos y tus claves de firma. Cifra y verifica cada copia.

## Probar la restauración

1. Detén las escrituras antes de copiar archivos. Para SQLite en ejecución, usa una [copia en línea](https://sqlite.org/backup.html). Copiar solo `wivre.db` puede omitir transacciones pendientes en el [WAL](https://sqlite.org/wal.html). Para PostgreSQL y MySQL, usa el método de copia coherente del motor.

2. Restaura en un directorio o base de datos aislados y usa otro puerto. Revisa los conflictos por categoría. Omitir conserva los datos actuales y sobrescribir los sustituye. Comprueba el acceso, los proyectos, los canales, las extensiones, el consumo acumulado y una respuesta guardada.

3. Para volver atrás, detén la versión nueva y conserva su base para comparar. Abre una copia nueva de la instantánea anterior con el ejecutable antiguo. Evita abrir la base actualizada con la versión anterior. Concilia aparte las escrituras posteriores al cambio.

## Almacenamiento y diagnóstico

**Almacenamiento y limpieza** · Empieza con Balanced. La captura, la retención y la compresión son independientes. Cambiar la compresión afecta a las escrituras nuevas. Revisa la estimación antes de limpiar. Las páginas reutilizables de SQLite ya cuentan en el tamaño del archivo y pueden seguir ocupando espacio.

**Error `30000`** · Localiza la solicitud por el ID de traza y la hora. Antes de reintentar, revisa el intento fallido, el formato de la API, el modelo y los campos. El código por sí solo no identifica la causa. Envía pasos de reproducción sin datos sensibles, versión y plataforma a [Issues](https://github.com/tinelese/wivre/issues/new/choose). Informa de problemas de seguridad [en privado](../../.github/SECURITY.md).

---

← [Canales, enrutamiento y consumo](gateway.md)　 · 　[Crear una extensión](extensions.md) →
