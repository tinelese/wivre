**[Wivre](README.md)**  /  [Guía de Wivre](index.md)  /  02

[English](../en/cli.md) · [简体中文](../zh/cli.md) · [日本語](../ja/cli.md) · [한국어](../ko/cli.md) · **Español** · [繁體中文](../zh-TW/cli.md) · [Français](../fr/cli.md) · [Русский](../ru/cli.md)

# Línea de comandos

El ejecutable `wivre` sirve la consola web y también funciona como cliente. Comandos como `models` se ejecutan una sola vez. Para usar un servidor existente, omite la inicialización y define `WIVRE_URL`.

## Iniciar en local

Extrae el archivo `wivre-cli` de [Releases](https://github.com/tinelese/wivre/releases) para tu plataforma. Elige `darwin` para macOS, `amd64` para x64 y `arm64` para chips de Apple o ARM64. Los ejemplos suponen que `wivre` está en `PATH`. Desde el directorio extraído usa `./wivre` o `.\wivre.exe`.

```sh
wivre init
wivre config validate
wivre serve
```

Ejecuta los comandos en un directorio nuevo y privado. `init` crea `config.yml` una sola vez. Abre `http://127.0.0.1:8090/` para configurar al propietario. Detén el proceso con Ctrl+C. A partir de entonces basta con ejecutar `wivre serve` desde el mismo directorio. La ruta relativa `wivre.db` se resuelve desde el directorio de trabajo incluso con `--config FILE`.

> Ejecutar `wivre` sin argumentos inicia el servidor. Sin configuración ni variables que la sustituyan, escucha en `0.0.0.0:8090`. El archivo inicial limita el acceso al equipo local. Comprueba las variables de entorno antes de arrancar.

**¿Está ocupado el puerto 8090?** En una terminal interactiva, `wivre` y `wivre serve` piden otro puerto entre 1 y 65535. Pulsa `q` para cancelar si otra instancia puede estar usando la misma base de datos. El cambio solo vale para esta ejecución. Usa la dirección que aparece al iniciar con `--url` o `WIVRE_URL`. No se pregunta si se indica `--config`, se define `WIVRE_SERVER_PORT`, se usa un archivo PID, se pide JSON o se ejecuta sin terminal interactiva.

## Usar un servidor existente

```sh
wivre status --url http://127.0.0.1:8090
wivre doctor --url http://127.0.0.1:8090 --json
```

Para Wivre Desktop en el mismo equipo, usa `18090` en ambos comandos. Configura `WIVRE_URL` para los siguientes.

Usa la raíz del servidor sin `/v1`. `--url` tiene prioridad sobre `WIVRE_URL`. Como alternativa, `--config FILE` selecciona la dirección local e ignora `WIVRE_URL`. Las conexiones remotas requieren HTTPS. Solo se admite HTTP en la interfaz de bucle local. La CLI rechaza las redirecciones. Únicamente los tres comandos siguientes envían la clave del proyecto.

En otra terminal, asigna de forma segura una **clave de proyecto de Wivre** a `WIVRE_API_KEY` y define `WIVRE_URL` si hace falta. Sustituye `MODEL_ID` por un ID exacto de `models`. La consulta puede tener coste.

```sh
wivre models
wivre ask --model MODEL_ID
wivre usage --json
```

## Comandos y scripts

| Comando | Resultado |
|---|---|
| `wivre status` | Estado, versión y tiempo de actividad |
| `wivre doctor` | Comprueba además si hay un propietario configurado |
| `wivre models` | Un ID de modelo por línea, según los permisos de la clave |
| `wivre usage` | Registros, tokens y coste conocido acumulados para la clave |
| `wivre ask --model ID` | Envía una petición de texto por Chat Completions |
| `wivre version` · `wivre build-info` | Versión y datos de compilación sin conexión |
| `wivre version --check --beta` | Incluye betas públicas. Usa `--stable` para excluirlas |
| `wivre help COMMAND` | Opciones de cada comando |

`ask` lee una línea en modo interactivo o hasta 1 MiB de texto UTF-8 por una tubería. El cliente envía una sola petición sin streaming. La política de enrutamiento del servidor puede permitir reintentos al proveedor. El valor predeterminado de `--timeout` es `2m` para `ask` y `5s` para las demás consultas al servidor. El máximo es `1h`.

Para scripts, usa `--json`. Los resultados van a la salida estándar y los errores a la salida de error. Los códigos son `0` para éxito, `1` para fallo de ejecución y `2` para argumentos no válidos. En el JSON de `version --check`, consulta `has_update`. Encontrar una actualización también cuenta como éxito.

```sh
wivre config get server.port
wivre config preview --json
wivre config validate --config ./config.yml
wivre version --check --json
```

`config validate` comprueba la configuración sin abrir la base de datos. `preview` oculta las credenciales conocidas y las cadenas de conexión. Revisa los demás datos privados antes de compartir la salida. Las variables `WIVRE_*` prevalecen sobre el archivo de configuración. En Unix, `wivre reload` requiere un archivo cargado y `server.pid_file`. Solo solicita la recarga de las reglas de acceso por IP. Reinicia el servicio para aplicar los demás cambios.

## Instalación con scripts

Para gestionar la CLI mediante scripts, ejecuta en la carpeta extraída el comando de tu sistema con una versión concreta y la cuenta que usará el servicio. `WIVRE_HOME` indica dónde guardar los datos y `WIVRE_BIN_DIR` los ejecutables. El instalador verifica el archivo y deja la pasarela detenida.

| Linux · macOS | Windows · PowerShell |
|---|---|
| `bash ./deploy/install.sh v1.0.0-beta30` | `.\deploy\install.ps1 v1.0.0-beta30` |

Sin conexión, apunta `WIVRE_ARTIFACT_DIR` a la carpeta del archivo original de la CLI y el `SHA256SUMS` de la misma versión. Indica la versión. Usa `start`, `stop` y `restart` del mismo directorio. Detén la instancia y haz una [copia de seguridad](operations.md) antes de ejecutar `upgrade`. Conserva las mismas variables de directorio.

---

← [Escritorio y Android](install.md)　 · 　[Despliegue con Docker y Kubernetes](deploy.md) →
