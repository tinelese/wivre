<h1 align="center"><img src="../../frontend/public/wivre-mark.png" width="48" align="center" alt=""> Wivre</h1>

<p align="center"><strong>Una pasarela de IA autoalojada para clientes de OpenAI, Anthropic y Gemini.</strong><br>Distribuye solicitudes entre proveedores, revisa cada intento y consulta el gasto por proyecto.</p>

<p align="center" class="languages"><a href="../../README.md" lang="en">English</a> · <a href="../zh/README.md" lang="zh-CN">简体中文</a> · <a href="../ja/README.md" lang="ja">日本語</a> · <a href="../ko/README.md" lang="ko">한국어</a> · <a href="README.md" lang="es" aria-current="true"><strong>Español</strong></a> · <a href="../zh-TW/README.md" lang="zh-TW">繁體中文</a> · <a href="../fr/README.md" lang="fr">Français</a> · <a href="../ru/README.md" lang="ru">Русский</a></p>
<p align="center" class="actions"><a href="https://github.com/tinelese/wivre/releases/tag/v1.0.0-beta32"><strong>Descargar Beta 32</strong></a> &nbsp;·&nbsp; <a href="index.md">Guía</a> &nbsp;·&nbsp; <a href="https://github.com/tinelese/wivre-plugins/blob/main/docs/es/README.md">Complementos</a> &nbsp;·&nbsp; <a href="https://github.com/tinelese/wivre/issues/new?template=06-es-ES.yml">Informar de un problema</a></p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="../assets/showcase-es-overview-dark.png">
    <img src="../assets/showcase-es-overview-light.png" alt="Espacio de trabajo del equipo en Wivre con las últimas solicitudes, un fallo y la dirección de conexión para los clientes." width="100%">
  </picture>
</p>

## Instalar Wivre

**[Windows x64](https://github.com/tinelese/wivre/releases/download/v1.0.0-beta32/wivre-desktop-setup-1.0.0-beta32-amd64.exe) · [macOS](https://github.com/tinelese/wivre/releases/download/v1.0.0-beta32/wivre-desktop-1.0.0-beta32-macos-universal.zip) · [Linux x64](https://github.com/tinelese/wivre/releases/download/v1.0.0-beta32/wivre-desktop-1.0.0-beta32-linux-amd64.tar.gz) · [APK de Android](install.md) · [CLI](cli.md)**

[Todas las descargas](https://github.com/tinelese/wivre/releases/tag/v1.0.0-beta32) · [Instalación](install.md) · [Manual sin conexión](https://github.com/tinelese/wivre/releases/download/v1.0.0-beta32/wivre-manual-1.0.0-beta32.zip)

> Verifica los archivos con `SHA256SUMS` de la misma versión. Las aplicaciones de escritorio y la CLI no están firmadas. La versión de macOS no está notarizada y Android usa una firma de publicación desde la Beta 32. Exporta los datos de las versiones de depuración anteriores. [Haz una copia de seguridad](operations.md) antes de actualizar.

## Iniciar con Docker Compose

Guarda [compose.yaml](https://github.com/tinelese/wivre/releases/download/v1.0.0-beta32/compose.yaml) en un directorio vacío y ejecuta allí estos comandos.

```sh
docker compose up -d --wait
docker compose exec wivre wivre doctor --json
```

Abre la [consola local](http://127.0.0.1:8090/) y crea la cuenta del propietario antes de permitir el acceso por red. Para un servidor remoto, consulta la [guía de despliegue](deploy.md).

## Conectar un cliente

1. En **Proveedores**, añade un canal, elige un modelo disponible y activa el canal.
2. Crea una clave de proyecto en **Claves API** y copia la dirección en **Conectar un cliente**. Los clientes compatibles con OpenAI usan `http://127.0.0.1:8090/v1` de forma predeterminada.
3. Envía un mensaje. Comprueba la ruta en **Solicitudes** y el coste en **Uso de la pasarela**. El proveedor puede aplicar cargos.

[Clientes](clients.md) · [Canales y rutas](gateway.md) · [Compilación](development.md) · [Cambios](../releases/CHANGELOG.md) · [Seguridad](../../.github/SECURITY.md)

---

**Agradecimientos** · Wivre se basa en [AxonHub](https://github.com/looplj/axonhub). [Modificaciones](../legal/MODIFICATIONS.md) · [Licencias y créditos](../../NOTICE) · [LICENSE](../../LICENSE)
