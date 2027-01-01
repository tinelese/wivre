**[Wivre](../../README.es-ES.md)**  /  [Guía de Wivre](index.md)  /  09

[English](../en/quota.md) · [简体中文](../zh/quota.md) · [日本語](../ja/quota.md) · [한국어](../ko/quota.md) · **Español** · [繁體中文](../zh-TW/quota.md) · [Français](../fr/quota.md) · [Русский](../ru/quota.md)

# Consultar el saldo del proveedor

Usa esta opción si el proveedor documenta una API para consultar el saldo de la cuenta. Wivre muestra la lectura sin cambiar el enrutamiento ni fijar un presupuesto local. Los recopiladores integrados siguen su propia programación. Las consultas de una extensión se realizan solo a petición del operador.

## Asignar los campos de la respuesta

Copia el [manifiesto de ejemplo](../../plugins/examples/quota-preset/manifest.json) y cambia la dirección, el modelo y las rutas de los campos. En cada preajuste, `providers[].quota` indica de dónde leer los valores. Aquí tienes la asignación completa y una respuesta de ejemplo.

```json
{
  "path": "/v1/account/balance",
  "auth": "bearer",
  "unit": "credits",
  "remaining": "data.remaining",
  "limit": "data.limit",
  "used": "data.used",
  "resetAt": "data.reset_at"
}
```

```json
{
  "data": {
    "remaining": 71.25,
    "limit": 100,
    "used": 28.75,
    "reset_at": "2030-01-01T00:00:00Z"
  }
}
```

El resultado es **71,25 créditos**. Cero también es válido. Usa rutas distintas, separadas por puntos, hacia números o cadenas decimales. Si omites `remaining`, incluye `limit` y `used` para calcular `max(0, limit - used)`. El campo opcional `resetAt` admite RFC 3339, segundos Unix o `null`.

**`unit`**　 `USD` · `CNY` · `EUR` · `tokens` · `requests` · `credits`

## Identificar la cuenta

1. Antes de empaquetar, define `providers[].quota.auth` en `manifest.json`. Para una clave activa, elige `bearer` (predeterminado) o `x-api-key`. Usa `oauth` solo si el canal ya dispone de un token de acceso OAuth válido. La consulta no inicia sesión.

2. [Instala y activa](extensions.md) la extensión. Activa un canal con la misma URL base HTTPS, incluidos el puerto y la ruta. La barra final es opcional. El protocolo debe coincidir con el preajuste, `openai` (Chat Completions o Responses) o `anthropic`.

3. En **Settings → Provider quotas → Provider extensions**, revisa el canal, el número de cuenta y el destino. Para ver la lista, inicia sesión con `read_settings`, `read_channels` y `read_plugins`. **Comprobar el saldo** requiere además `write_channels`. Actualiza la lista si cambias el canal o la extensión.

Cada clic envía un `GET`. La ruta absoluta sustituye a la ruta base y conserva el host y el puerto HTTPS. Se excluyen parámetros de consulta, fragmentos y redirecciones. Los límites son 8 s y 64 KiB. La pasarela gestiona las credenciales y procesa la respuesta sin entregárselas a la extensión. Si falla la consulta, el saldo queda sin determinar.

---

← [Hooks, páginas y permisos](sdk.md)　 · 　[Firmar y distribuir extensiones](publishing.md) →
