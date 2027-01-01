**[Wivre](../../README.es-ES.md)**  /  [Guía de Wivre](index.md)  /  10

[English](../en/publishing.md) · [简体中文](../zh/publishing.md) · [日本語](../ja/publishing.md) · [한국어](../ko/publishing.md) · **Español** · [繁體中文](../zh-TW/publishing.md) · [Français](../fr/publishing.md) · [Русский](../ru/publishing.md)

# Firmar y distribuir extensiones

Para un solo espacio de trabajo, comprueba el resumen y [sube el paquete](extensions.md). Para instalaciones y actualizaciones repetibles, publica un catálogo firmado. Wivre comprueba la firma Ed25519 del índice y el SHA-256 del paquete elegido. Revisa también el código y los permisos.

## 1 · Preparar la publicación localmente

Trabaja en un directorio privado. Genera la clave de firma una sola vez, fuera del árbol de código y de la raíz web. Restringe `registry.key` a su propietario. Comparte solo `registry.pub` por un canal independiente de confianza.

```sh
wivre-plugin keygen ../catalog-keys
```

Desde el directorio del paquete, sustituye la URL base HTTPS por la tuya. Usa un directorio de salida nuevo cada vez. Incluye todas las versiones que quieras conservar. Si cambia el contenido, cambia la versión.

Conserva el paquete `1.0.0` del ejercicio anterior. En `sample/manifest.json`, cambia `version` a `1.1.0` y añade `example-model-2` a `models`. Mantén el primer modelo y el ID de la extensión.

```sh
wivre-plugin pack ./sample ./example.provider-1.1.0.wivplug
wivre-plugin publish ./release https://plugins.example.org/catalog ../catalog-keys/registry.key ./example.provider-1.0.0.wivplug ./example.provider-1.1.0.wivplug
```

`publish` escribe los paquetes, `registry.pub`, `registry.json` y `registry.json.sig` en el equipo local. Sube primero los paquetes y luego sustituye juntos el índice y la firma, sin cambiar el formato. Renueva el índice antes de `expires`, tres meses naturales después de generarlo.

## 2 · Configurar la pasarela

El propietario puede añadir un índice HTTPS de confianza en **Complementos → Mercado de complementos → Gestionar fuentes**. Introduce un ID único en minúsculas, un nombre, la URL del índice y la clave pública Ed25519 en Base64 sin relleno. **Verificar y guardar** comprueba la firma y la caducidad y aplica los cambios de inmediato. Puedes combinar o sustituir el catálogo sin conexión o desactivar todas las fuentes. Se conservan los complementos instalados. Si el servidor define `WIVRE_PLUGIN_MARKETS`, esa lista tiene prioridad y la pantalla es de solo lectura.

El [repositorio oficial de complementos de Wivre](https://github.com/tinelese/wivre-plugins) mantiene un catálogo firmado independiente en `packages/registry.json`. Cuando esté disponible, usa la URL del archivo que aparece debajo y comprueba `registry.pub` por otra vía de confianza. Puedes conservar el catálogo local. Los paquetes públicos `.wivplug` no necesitan contraseña. Al actualizar el catálogo se mantienen las versiones instaladas. El propietario elige y confirma cada actualización.

```text
https://raw.githubusercontent.com/tinelese/wivre-plugins/main/packages/registry.json
```

Asigna esta lista JSON a la variable de entorno `WIVRE_PLUGIN_MARKETS` de la pasarela. Cambia la URL y pega la clave pública verificada en Base64 sin relleno. Reinicia la pasarela. La lista sustituye al catálogo local incluido y admite hasta 16 fuentes. La lista vacía `[]` desactiva el mercado.

```json
[
  {
    "id": "example",
    "name": "Example",
    "indexURL": "https://plugins.example.org/catalog/registry.json",
    "verificationKey": "<raw-base64-ed25519-public-key>"
  }
]
```

Con los archivos Compose de Wivre, asigna la lista en una sola línea a `WIVRE_PLUGIN_MARKETS` en el archivo `.env` del proyecto y vuelve a crear el servicio.

```sh
docker compose up -d --wait wivre
```

## 3 · Probar la actualización y la vuelta atrás

Usa otra pasarela donde nunca hayas subido este ID a mano. Como propietario, instala y activa `1.0.0` desde el catálogo. Haz una [copia de seguridad](operations.md), revisa los cambios, actualiza a `1.1.0` y vuelve a `1.0.0`. En cada paso, crea un canal y elige **My provider**. La cantidad de modelos debe variar de **1 → 2 → 1**. Cancela sin enviar solicitudes.

Si hay un conflicto, conserva la instalación y revisa el ID, la URL, la clave pública y el método de instalación inicial. Desinstalar borra el KV de esa instalación. Purgar las tablas gestionadas también elimina sus datos. Volver a una versión anterior no revierte acciones externas ni migraciones.

---

← [Consultar el saldo del proveedor](quota.md)　 · 　[Referencia de la API](reference.md) →
