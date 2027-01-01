<p align="center">
  <img src="frontend/public/wivre-mark.png" width="82" alt="">
</p>

<h1 align="center">Wivre</h1>

<p align="center">Una pasarela de IA que puedes alojar en tu propia infraestructura y compartir con tu equipo.</p>

<p align="center" class="languages">
  <a href="README.md" lang="en">English</a>&nbsp;·
  <a href="README.zh-CN.md" lang="zh-CN">简体中文</a>&nbsp;·
  <a href="README.ja-JP.md" lang="ja">日本語</a>&nbsp;·
  <a href="README.ko-KR.md" lang="ko">한국어</a>&nbsp;·
  <a href="README.es-ES.md" lang="es" aria-current="true"><strong>Español</strong></a>&nbsp;·
  <a href="README.zh-TW.md" lang="zh-TW">繁體中文</a>&nbsp;·
  <a href="README.fr-FR.md" lang="fr">Français</a>&nbsp;·
  <a href="README.ru-RU.md" lang="ru">Русский</a>
</p>

<p align="center" class="actions">
  <a href="https://github.com/tinelese/wivre/releases"><strong>Descargar la beta</strong></a>&nbsp;·
  <a href="docs/es/index.md">Leer la guía</a>&nbsp;·
  <a href="docs/es/deploy.md">Desplegar en un servidor</a>&nbsp;·
  <a href="docs/es/extensions.md">Crear una extensión</a>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/showcase-es-overview-dark.png">
    <img src="docs/assets/showcase-es-overview-light.png" alt="Espacio de trabajo del equipo en Wivre con las últimas solicitudes, un fallo y la dirección de conexión para los clientes." width="100%">
  </picture>
</p>

<p align="center">
  De las tres solicitudes enviadas a un proveedor simulado, dos se completaron con éxito. Puedes abrir la que falló desde la vista general.<br>
  <a href="docs/assets/showcase-es-overview-light.png">Ver original en modo claro</a> · <a href="docs/assets/showcase-es-overview-dark.png">Ver original en modo oscuro</a>
</p>

Accede a las API de OpenAI, Anthropic y Gemini desde una misma pasarela. Configura cada proveedor una sola vez y asigna una clave de proyecto a cada herramienta. Si falla una solicitud, puedes ver qué canales probó Wivre y en qué orden. [Explora el ejemplo](docs/es/gateway.md).

La consola está disponible en español, inglés, chino simplificado, coreano, japonés, ruso y francés. Las capturas muestran datos de ejemplo.

## Dónde ejecutar Wivre

| Plataforma | Primeros pasos |
|---|---|
| **Escritorio** | [Windows x64, macOS universal y Linux x64](docs/es/install.md) · Ejecuta Wivre en local o administra una pasarela remota por HTTPS. |
| **Android** | [Elige un APK](docs/es/install.md) para Android 7.0 o posterior. Ejecuta Wivre en el teléfono o administra una pasarela remota. |
| **Terminal** | [CLI para Linux, macOS y Windows](docs/es/cli.md) · Inicia el servicio o consulta una pasarela desde un script. |
| **Servidor** | [Docker Compose](deploy/compose.yaml) · [PostgreSQL](docker-compose.yml) · [Kubernetes](deploy/helm/) · [systemd](deploy/VPS-LOOPBACK.md) |

**Beta 30** · [Paquetes y SHA-256](https://github.com/tinelese/wivre/releases/tag/v1.0.0-beta30) · [Cambios](CHANGELOG.md) · [Alcance de las pruebas](WIVRE-STATUS.md)

[Migrar canales de AxonHub](plugins/migration/axonhub-channels/README.md) · [Complementos públicos y guías de desarrollo](https://github.com/tinelese/wivre-plugins/blob/main/README.es-ES.md)

Para leer sin conexión, extrae todo el archivo `wivre-manual-1.0.0-beta30.zip` y abre `index.html`.

> **Antes de instalar.** Esta guía corresponde a `v1.0.0-beta30`. Comprueba las descargas con el archivo `SHA256SUMS` de la misma versión. Los paquetes de escritorio y de la CLI no llevan la firma de producción del editor. La aplicación para macOS no está notarizada por Apple. En Android se usa un certificado de depuración y un perfil independiente para cada beta.

> **Antes de actualizar, [haz una copia de seguridad de la aplicación y sus datos](docs/es/operations.md).** Al abrir una base de datos de una versión anterior de Wivre, el programa puede actualizarla. Para una instalación nueva, usa un perfil vacío. Wivre rechaza las bases de datos de AxonHub.

## Inicia la pasarela en local

Elige una de las tres opciones. Todas usan el puerto 8090. Tras el arranque, abre <http://127.0.0.1:8090/> y crea la cuenta del propietario antes de dar acceso a otros usuarios. Las aplicaciones de escritorio y Android usan de forma predeterminada `127.0.0.1:18090` en cada dispositivo.

### Docker Compose

Guarda [compose.yaml](deploy/compose.yaml) en un directorio exclusivo para Wivre. Una vez instalados Docker y Compose v2, inicia la pasarela desde ese directorio y comprueba su estado.

```sh
docker compose up -d --wait
docker compose exec wivre wivre doctor --json
```

Hasta que crees la cuenta del propietario, `isInitialized` puede indicar `false` aunque la pasarela funcione correctamente.

SQLite guarda los datos en el volumen `wivre_data`. Mantén el mismo nombre de proyecto de Compose y deja que una sola instancia escriba en la base de datos. Usa `docker compose down` para detener el servicio y conservar el volumen.

La [imagen de GHCR](https://github.com/tinelese/wivre/pkgs/container/wivre) es compatible con `linux/amd64` y `linux/arm64`. Para una [instalación sin conexión](docs/es/deploy.md#instalación-sin-conexión), usa el archivo del contenedor y el de Compose de la misma versión.

### Docker CLI

Si prefieres prescindir de Compose, ejecuta estos comandos en su lugar. Docker guarda la base de datos en un volumen aparte llamado `wivre_standalone`. Usa `docker stop wivre` para detener el contenedor y `docker start wivre` para volver a iniciarlo.

```sh
docker run -d --name wivre --restart unless-stopped \
  -p 127.0.0.1:8090:8090 -v wivre_standalone:/data \
  -e WIVRE_SERVER_HOST=0.0.0.0 -e WIVRE_SERVER_PORT=8090 \
  -e WIVRE_DB_DIALECT=sqlite3 \
  -e 'WIVRE_DB_DSN=file:/data/wivre.db?cache=shared&_fk=1&_pragma=journal_mode(WAL)' \
  ghcr.io/tinelese/wivre:1.0.0-beta30
docker inspect -f '{{.State.Health.Status}}' wivre
```

Si el estado es `starting`, espera unos segundos y repite el último comando. Cuando veas `healthy`, ejecuta `docker exec wivre wivre doctor --json` para comprobar la pasarela.

### Línea de comandos

Descomprime el [paquete de la CLI](https://github.com/tinelese/wivre/releases) para tu plataforma. Con `wivre` en el `PATH`, ejecuta estos comandos en un directorio privado que acabes de crear.

```sh
wivre init
wivre config validate
wivre serve
```

La próxima vez, ejecuta `wivre serve` en el mismo directorio. Si ya tienes una pasarela, omite la inicialización y asigna a `WIVRE_URL` su URL raíz sin `/v1`. Usa HTTPS para las conexiones remotas.

## Conecta un proveedor y crea una clave

Abre **Proveedores**, añade una cuenta y elige un método de autenticación compatible con el proveedor. Selecciona un modelo disponible para esa cuenta, guarda el canal y actívalo.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/showcase-es-channels-dark.png">
    <img src="docs/assets/showcase-es-channels-light.png" alt="Configuración de proveedores y canales de Wivre para conectar una cuenta y seleccionar modelos." width="100%">
  </picture>
</p>

<p align="center">
  El canal vincula la cuenta del proveedor con los modelos que tiene disponibles. Guarda las credenciales del proveedor solo en el canal.<br>
  Las cuatro marcas verdes indican que el proveedor simulado superó las dos pruebas de búsqueda, la de generación de imágenes y la de edición.<br>
  <a href="docs/assets/showcase-es-channels-light.png">Ver original en modo claro</a> · <a href="docs/assets/showcase-es-channels-dark.png">Ver original en modo oscuro</a>
</p>

Cambia al proyecto que vas a usar. En **Claves API**, crea una clave de proyecto para cada cliente y entrega a cada uno únicamente su propia clave.

## Envía tu primera solicitud

Si usas Docker, instala primero la CLI en el equipo anfitrión. En otro terminal, [asigna la clave del proyecto a `WIVRE_API_KEY` de forma segura](docs/es/clients.md). Ejecuta los comandos de uno en uno. Elige en la lista de `wivre models` un modelo compatible con Chat Completions. Sustituye `MODEL_ID` por su identificador exacto y escribe un mensaje breve cuando se te pida.

> **Consulta primero las tarifas del proveedor.** Tanto las pruebas como las solicitudes reales pueden generar cargos.

```sh
wivre models
wivre ask --model MODEL_ID
wivre usage --json
```

Abre **Conectar un cliente** en la vista general para copiar la configuración. Si la pasarela se aloja en una subruta, conserva ese prefijo en la URL. [Ejemplos de configuración por cliente](docs/es/clients.md).

| Cliente | URL base de la pasarela local |
|---|---|
| Wivre CLI · Claude Code | `http://127.0.0.1:8090` |
| Codex · OpenAI SDK · Cursor | `http://127.0.0.1:8090/v1` |
| Gemini REST | `http://127.0.0.1:8090/v1beta` |

## Sigue una solicitud y comprueba el consumo

En **Solicitudes**, abre una solicitud para ver qué canales probó Wivre, cuánto duró cada intento y qué respuesta se guardó, si la hay. En **Uso de la pasarela**, selecciona el mismo proyecto y periodo para comparar las solicitudes con los registros de consumo.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/showcase-es-usage-dark.png">
    <img src="docs/assets/showcase-es-usage-light.png" alt="Consumo de la pasarela para tres solicitudes, dos respuestas correctas y dos registros que suman 120 tokens." width="100%">
  </picture>
</p>

<p align="center">
  Solo las dos solicitudes que se completaron con éxito registraron consumo. A razón de 60 tokens cada una, suman 120 tokens.<br>
  <a href="docs/assets/showcase-es-usage-light.png">Ver original en modo claro</a> · <a href="docs/assets/showcase-es-usage-dark.png">Ver original en modo oscuro</a>
</p>

`wivre usage --json` muestra el consumo acumulado de la clave actual. El campo `request_count` indica el número de registros de consumo. Si falta la tarifa, el coste se desconoce. Si solo algunos registros tienen tarifa, se muestra el subtotal de esos registros. [Cómo se contabilizan las solicitudes y los costes](docs/es/gateway.md).

## Guías y referencias

| Tarea | Recursos |
|---|---|
| Administrar la pasarela | [Enrutamiento y precios](docs/es/gateway.md) · [Almacenamiento](STORAGE.md) · [Recuperación](RECOVERY.md) |
| Ampliar las funciones de un proveedor | [Primer paquete](docs/es/extensions.md) · [Cuotas del proveedor](docs/es/quota.md) · [Hooks y páginas](docs/es/sdk.md) · [Firma y publicación](docs/es/publishing.md) |
| Conectar un cliente | [Rutas de la API](docs/es/reference.md) · [Guías detalladas en inglés](docs/en/advanced.md) |
| Contribuir | [Guía del código fuente](docs/es/development.md) · [Compilación](BUILDING.md) · [Android](android/README.md) · [Informar de un problema](https://github.com/tinelese/wivre/issues/new/choose) · [Comunicar un problema de seguridad en privado](SECURITY.md) |

## Star History

<p align="center">Consulta la evolución de las estrellas de Wivre en GitHub con <a href="https://www.star-history.com/?repos=tinelese%2Fwivre&amp;type=date&amp;legend=top-left">Star History</a>.</p>

<!-- live-chart -->
<p align="center">
  <a href="https://www.star-history.com/?repos=tinelese%2Fwivre&amp;type=date&amp;legend=top-left">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/chart?repos=tinelese/wivre&amp;type=date&amp;theme=dark&amp;legend=top-left">
      <img src="https://api.star-history.com/chart?repos=tinelese/wivre&amp;type=date&amp;legend=top-left" alt="Evolución del número de estrellas de Wivre en GitHub por fecha." width="560">
    </picture>
  </a>
</p>
<!-- /live-chart -->

## Créditos y licencias

Wivre se desarrolla y mantiene de forma independiente a partir de [una copia del código fuente de AxonHub cuya versión está documentada](MODIFICATIONS.md). Para consultar los créditos originales y las licencias de cada componente, revisa [NOTICE](NOTICE), la [licencia principal](LICENSE), la [licencia del módulo LLM](llm/LICENSE) y los [avisos de terceros del frontend](frontend/THIRD-PARTY-NOTICES.md).
