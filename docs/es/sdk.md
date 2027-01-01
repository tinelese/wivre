**[Wivre](../../README.es-ES.md)**  /  [Guía de Wivre](index.md)  /  08

[English](../en/sdk.md) · [简体中文](../zh/sdk.md) · [日本語](../ja/sdk.md) · [한국어](../ko/sdk.md) · **Español** · [繁體中文](../zh-TW/sdk.md) · [Français](../fr/sdk.md) · [Русский](../ru/sdk.md)

# Hooks, páginas y permisos

Elige la opción que requiera menos permisos. Para preconfigurar un proveedor o consultar el saldo basta con el manifiesto. Para procesar solicitudes, exporta las funciones por nombre en `plugin.js` junto a `manifest.json`.

## Modificar una solicitud de chat

En [Temperature Cap](../../plugins/examples/temperature-cap/manifest.json), `hooks.request.enabled` vale `true` y `requestTypes` incluye `chat`. El script **fija** la temperatura de cada solicitud coincidente en el valor configurado, aunque el original sea inferior.

```js
export function onRequest(ctx, req) {
  const configured = ctx.config && ctx.config.maxTemperature;
  return { ...req, temperature: temperatureOf(configured) };
}

function temperatureOf(value) {
  if (typeof value !== "number" || !isFinite(value)) {
    return 0.2;
  }
  return value;
}
```

Ejecuta el ejemplo desde la raíz del código. Si solo tienes la CLI, guarda el [manifiesto](../../plugins/examples/temperature-cap/manifest.json) y el script juntos y usa esa ruta. Activa el paquete sin paso directo ni reglas de sustitución en un canal de prueba. Al enviar `temperature: 0.1`, el proveedor simulado debe recibir `0.2`.

```sh
wivre-plugin test ./plugins/examples/temperature-cap
```

**`onRequest`** se ejecuta una vez antes del enrutamiento. Un objeto sustituye todos los campos públicos y una lista aplica un parche RFC 6902. Devolver `undefined` descarta las modificaciones directas. Conserva `stream`. Para rechazar una solicitud, pasa a `ctx.reject` el código 400, 403 o 429 y un mensaje.

**`onAttempt`** recibe el objeto JSON de salida en cada intento que coincida, tras el paso directo y antes de aplicar los ajustes del canal. Indica el protocolo en `hooks.attempt.apiFormats`. Conserva `model` y `stream`. Cada reintento genera un cuerpo nuevo.

## Datos y permisos

[Event Log](../../plugins/examples/event-log/) escucha `request.completed` mediante `onEvent`. Los eventos se entregan como máximo una vez y omiten los cuerpos de la solicitud y la respuesta. Usa `ctx.state` para cada solicitud, `ctx.kv` para datos persistentes y [tareas programadas](../../plugins/examples/model-catalog-check/) para procesos periódicos.

[Notes](../../plugins/examples/notes/) carga `../../_wivre/bridge.js` desde `ui/notes/index.html`. Usa rutas relativas y llama una vez a `await window.wivre.ready()`. Las operaciones GraphQL de la página requieren permisos del usuario y de la extensión. Limita `network` a los destinos HTTPS necesarios. Prioriza las tablas gestionadas. El permiso `sql` concede todos los privilegios de la cuenta de base de datos de la pasarela.

## Límites y errores

El `.wivplug` admite 5 MiB, 200 entradas y 20 MiB descomprimido. El archivo `plugin.js` de la raíz admite 1 MiB. Cada hook anterior dispone de 10 s. Un error o tiempo de espera agotado conserva la solicitud previa o descarta el evento. Si un hook de solicitud o intento no consigue una máquina virtual, la pasarela devuelve 429 `plugin_overloaded`. El middleware del servidor comparte un plazo independiente de 25 ms.

[API · English](../en/development/plugins.md) · [API · 简体中文](../zh/development/plugins.md)

---

← [Crear una extensión](extensions.md)　 · 　[Consultar el saldo del proveedor](quota.md) →
