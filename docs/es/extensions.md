**[Wivre](../../README.es-ES.md)**  /  [Guía de Wivre](index.md)  /  07

[English](../en/extensions.md) · [简体中文](../zh/extensions.md) · [日本語](../ja/extensions.md) · [한국어](../ko/extensions.md) · **Español** · [繁體中文](../zh-TW/extensions.md) · [Français](../fr/extensions.md) · [Русский](../ru/extensions.md)

# Crear una extensión

Empieza con un preajuste de proveedor. Un único archivo `manifest.json` basta para rellenar el protocolo, la dirección y los modelos de un canal sin ejecutar JavaScript. Usa `wivre-plugin`, incluido en el paquete de [Línea de comandos](cli.md).

Este ejemplo requiere una pasarela compatible con `.wivplug`. Comprueba que el formato aparezca en `wivre-plugin --help`. Si usas una CLI anterior, consulta el manual de esa versión.

## 1 · Crear el preajuste

```sh
wivre-plugin init ./sample example.provider
```

Abre `sample/manifest.json`. Para este ejercicio conserva `example.provider`. Antes de distribuir, elige un ID único en minúsculas con segmentos separados por puntos. El host compara `axonhubVersion` con la versión base. El nombre del campo forma parte del formato del paquete.

```json
{
  "schemaVersion": 1,
  "id": "example.provider",
  "name": "My provider",
  "version": "1.0.0",
  "axonhubVersion": "^1.0.0",
  "pluginApiVersion": 1,
  "providers": [
    {
      "id": "default",
      "protocol": "openai",
      "name": "My provider",
      "baseURL": "https://example.invalid/v1",
      "models": [
        "example-model"
      ]
    }
  ]
}
```

Antes de enviar solicitudes reales, sustituye `example.invalid` y `example-model` según la documentación del proveedor. Se admiten entre 1 y 32 preajustes, cada uno con entre 1 y 128 ID de modelo únicos. Usa `openai` o `anthropic` y una URL HTTPS sin credenciales, parámetros de consulta ni fragmentos. Cada usuario aporta sus credenciales en Wivre.

## 2 · Validar y empaquetar

```sh
wivre-plugin validate ./sample
wivre-plugin test ./sample
wivre-plugin pack ./sample ./example.provider-1.0.0.wivplug
```

`validate` y `test` usan el mismo analizador del host para comprobar declaraciones, recursos y funciones exportadas. Prueba aparte el comportamiento en ejecución. `wivre-plugin dev ./sample` repite la comprobación cada segundo. Carga solo código de confianza. `pack` crea un archivo nuevo e imprime el ID, la versión y el SHA-256.

Para comprobar un paquete descargado, sustituye `SHA256` por el hash de 64 caracteres hexadecimales en minúsculas obtenido de una fuente de confianza. La verificación compara el archivo antes de cargar los módulos.

```sh
wivre-plugin verify ./example.provider-1.0.0.wivplug SHA256
```

Wivre también importa archivos ZIP `.axplugin` existentes. Para una versión antigua del host, ejecuta `wivre-plugin pack-legacy ./sample ./example.provider-1.0.0.axplugin` y comprueba que admita las API utilizadas.

### Transferencias privadas sin conexión

Los paquetes del mercado público no necesitan contraseña. Para una transferencia privada, `passgen` guarda una contraseña aleatoria en un archivo al que solo tiene acceso tu cuenta. Guárdalo fuera de las carpetas de código y de publicación y envíalo por separado. Si usas tu propio archivo, restringe el acceso a tu cuenta y escribe una sola línea de 12 a 4096 bytes que no contenga solo espacios.

```sh
wivre-plugin passgen ../private.pass
wivre-plugin seal ./example.provider-1.0.0.wivplug ./private.wivplug ../private.pass
```

Sustituye `SHA256` por el hash del **archivo cifrado** obtenido de una fuente de confianza. El destinatario ejecuta los dos últimos comandos en su equipo y sube solo el paquete descifrado. Usa rutas de salida nuevas cada vez.

```sh
wivre-plugin verify ./private.wivplug SHA256 ../private.pass
wivre-plugin unseal ./private.wivplug ./restored.wivplug ../private.pass
```

## 3 · Comprobar el resultado en Wivre

Como propietario de una pasarela de prueba, abre **Complementos → Subir paquete**, selecciona el `.wivplug` y revisa los permisos. Actívalo en **Instalados**. Empieza a crear un canal y, antes de introducir las credenciales, elige **My provider**. Verifica la URL, el protocolo y el modelo. Cancela antes de enviar datos a la dirección de ejemplo.

Desactiva la extensión y abre de nuevo el selector. El preajuste debería desaparecer. Los canales creados conservan los valores guardados. Continúa con [Consultar el saldo del proveedor](quota.md), [Hooks, páginas y permisos](sdk.md) o [Firmar y distribuir extensiones](publishing.md).

## Explora los ejemplos

[Diez proyectos](../../plugins/examples/README.md) muestran cómo consultar saldos, interceptar solicitudes, crear páginas, programar tareas y procesar eventos. En el manual sin conexión, extrae `examples.zip` en la carpeta que contiene la portada `index.html`. Prueba primero `temperature-cap` en una pasarela de prueba. El ejemplo `failover-guard` puede desactivar un canal.

---

← [Copias de seguridad y recuperación](operations.md)　 · 　[Hooks, páginas y permisos](sdk.md) →
