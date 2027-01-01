**[Wivre](../../README.es-ES.md)**  /  [Guía de Wivre](index.md)  /  03

[English](../en/deploy.md) · [简体中文](../zh/deploy.md) · [日本語](../ja/deploy.md) · [한국어](../ko/deploy.md) · **Español** · [繁體中文](../zh-TW/deploy.md) · [Français](../fr/deploy.md) · [Русский](../ru/deploy.md)

# Despliegue con Docker y Kubernetes

Beta 29 es una versión candidata. Las descargas públicas, los ejemplos de Docker y los comandos de instalación del servidor siguen usando Beta 28. Los nuevos controles requieren Beta 29.

Las imágenes de Wivre para `linux/amd64` y `linux/arm64` se publican en [GitHub Container Registry](https://github.com/tinelese/wivre/pkgs/container/wivre). Para probarlas, usa una etiqueta de versión. Para reproducir el despliegue, fija el digest del índice multiplataforma. Las betas dejan `latest` intacta.

## Empezar con SQLite

Guarda [compose.yaml](../../deploy/compose.yaml) en un directorio propio del servidor con Docker y Compose v2. Ejecuta allí estos comandos. La configuración incluye la consola, una comprobación de estado y un volumen persistente con nombre.

```sh
docker compose up -d --wait
docker compose exec wivre wivre doctor --json
```

Abre `http://127.0.0.1:8090/` en el servidor y crea la cuenta del propietario antes de permitir el acceso externo. Para un servidor remoto, abre primero un túnel SSH. Hasta completar la configuración, `doctor` puede mostrar `isInitialized: false` aunque el servicio funcione.

```sh
ssh -N -L 8090:127.0.0.1:8090 user@gateway.example.org
```

El puerto del host solo escucha en la interfaz local. Dentro del contenedor, Wivre escucha en `0.0.0.0:8090`, se ejecuta como `65532:65532` y escribe en `/data`. Conserva el nombre del proyecto de Compose para reutilizar el volumen `wivre_data`. Detén el servicio con `docker compose down` y conserva los volúmenes. Usa un único escritor para SQLite.

## Docker CLI

Si prefieres prescindir de Compose, ejecuta estos comandos en su lugar. Docker guarda la base de datos en un volumen aparte llamado `wivre_standalone`. Usa `docker stop wivre` para detener el contenedor y `docker start wivre` para volver a iniciarlo.

```sh
docker run -d --name wivre --restart unless-stopped \
  -p 127.0.0.1:8090:8090 -v wivre_standalone:/data \
  -e WIVRE_SERVER_HOST=0.0.0.0 -e WIVRE_SERVER_PORT=8090 \
  -e WIVRE_DB_DIALECT=sqlite3 \
  -e 'WIVRE_DB_DSN=file:/data/wivre.db?cache=shared&_fk=1&_pragma=journal_mode(WAL)' \
  ghcr.io/tinelese/wivre:1.0.0-beta28
docker inspect -f '{{.State.Health.Status}}' wivre
```

Si el estado es `starting`, espera unos segundos y repite el último comando. Cuando veas `healthy`, ejecuta `docker exec wivre wivre doctor --json` para comprobar la pasarela.

## Instalación sin conexión

Si el servidor no tiene acceso a GHCR, descarga `compose.yaml`, `SHA256SUMS` y la imagen comprimida de [la misma versión](https://github.com/tinelese/wivre/releases). Comprueba las sumas de la imagen y del archivo de Compose antes de transferirlos. Sustituye `ARCH` por `amd64` o `arm64` según la arquitectura del servidor Docker. Para una instalación nueva con SQLite, ejecuta estos comandos en el directorio que contiene ambos archivos.

```sh
docker load -i wivre-container-1.0.0-beta28-linux-ARCH.tar.gz
docker compose up -d --pull never --wait
docker compose exec wivre wivre doctor --json
```

## PostgreSQL

Para PostgreSQL usa [docker-compose.yml](../../docker-compose.yml) de la raíz del repositorio. Coloca al lado un `config.yml` que pueda leer el UID 65532. Para una instancia nueva basta con `{}`. Guarda `DB_PASSWORD` y `POSTGRES_IMAGE` en el entorno del servicio o en un archivo `.env` privado. Una opción para un despliegue nuevo es `postgres:17-alpine`.

```sh
docker compose -f docker-compose.yml up -d --wait
docker compose -f docker-compose.yml exec wivre wivre doctor --json
```

**Volúmenes existentes de PostgreSQL** · Conserva el nombre del proyecto, `postgres_data`, las credenciales y la versión principal de PostgreSQL. Cambiar de motor o de versión principal requiere una migración independiente. Guarda los medios externos y las copias fuera del contenedor.

## HTTPS y prefijos de ruta

Para servir bajo `/studio`, define `WIVRE_SERVER_BASE_PATH=/studio` y conserva el prefijo al reenviar las solicitudes. Comprueba `/studio/health` y `/studio/meta/wivre.json`. El [ejemplo de Nginx](../../deploy/nginx.conf) comparte red con el servicio `wivre` y recibe el certificado y la clave en `/etc/nginx/ssl`. Permite la [actualización a WebSocket](https://nginx.org/en/docs/http/websocket.html) y desactiva el almacenamiento en búfer de SSE.

## Fijar la versión y actualizar

```sh
docker buildx imagetools inspect ghcr.io/tinelese/wivre:1.0.0-beta28
```

En el archivo `.env` del proyecto Compose, define `WIVRE_IMAGE=ghcr.io/tinelese/wivre@DIGEST`. Sustituye `DIGEST` por el `Digest` completo del índice, con un único prefijo `sha256:`. Haz una copia antes de descargar y recrear el servicio en el mismo proyecto de Compose. Comprueba el acceso del propietario, los modelos y una solicitud anterior. Conserva el digest antiguo junto con la instantánea previa. Consulta [Copias de seguridad y recuperación](operations.md).

```sh
docker compose pull wivre
docker compose up -d --wait wivre
docker compose exec wivre wivre doctor --json
```

## Kubernetes · Helm

El [chart de Helm](../../deploy/helm) utiliza de forma predeterminada la clave `password` del Secret `wivre-postgres`. Para una base de datos externa, usa [values-production.yaml](../../deploy/helm/values-production.yaml) y la clave `dsn` del Secret `wivre-db`. Para una sola instancia de SQLite con almacenamiento persistente, ejecuta el siguiente comando desde la raíz del repositorio. Comprueba en tu clúster la clase de almacenamiento, las copias y las reglas de Ingress.

```sh
helm install wivre ./deploy/helm -f ./deploy/helm/values-sqlite.yaml --wait
kubectl port-forward svc/wivre 8090:8090
```

---

← [Línea de comandos](cli.md)　 · 　[Conectar un cliente](clients.md) →
