**[Wivre](README.md)**  /  [Guía de Wivre](index.md)  /  04

[English](../en/clients.md) · [简体中文](../zh/clients.md) · [日本語](../ja/clients.md) · [한국어](../ko/clients.md) · **Español** · [繁體中文](../zh-TW/clients.md) · [Français](../fr/clients.md) · [Русский](../ru/clients.md)

# Conectar un cliente

Abre **Conectar un cliente** en la página de inicio y copia la dirección del servidor. Crea una clave de proyecto de Wivre para cada herramienta. La clave del proveedor se guarda en el canal. Los ejemplos usan el servidor local de la CLI y una clave de proyecto en `WIVRE_API_KEY`. Si elegiste otro puerto para esta sesión, sustituye `8090` por ese puerto en los ejemplos.

| | URL |
|---|---|
| Wivre CLI · `WIVRE_URL` | `http://127.0.0.1:8090` |
| Wivre Desktop · Android | `http://127.0.0.1:18090` |
| Codex · OpenAI SDK · Cursor | `http://127.0.0.1:8090/v1` |
| Claude Code | `http://127.0.0.1:8090` |
| Gemini | `http://127.0.0.1:8090/v1beta` |

**Comprueba el acceso antes de enviar una consulta.** Configura la clave en la sesión mediante tu gestor de secretos. El ejemplo de Bash también permite introducirla sin mostrarla ni guardarla en el historial de comandos. Elige un ID de modelo de la respuesta.

```bash
read -r -s -p 'WIVRE_API_KEY  ' WIVRE_API_KEY
printf '\n'
export WIVRE_API_KEY
wivre models --url http://127.0.0.1:8090
```

## Codex · Responses

Haz una copia de `~/.codex/config.toml` e integra estas líneas sin borrar otros proveedores. Coloca `model_provider` en el nivel superior, antes de la primera tabla. Elige un modelo compatible con Responses. Consulta la [configuración de proveedores de Codex](https://learn.chatgpt.com/docs/config-file/config-advanced).

```toml
model_provider = "wivre"

[model_providers.wivre]
name = "Wivre"
base_url = "http://127.0.0.1:8090/v1"
env_key = "WIVRE_API_KEY"
wire_api = "responses"
```

## Codex por HTTPS en la aplicación de escritorio

Inicia la pasarela local. En la configuración de compatibilidad con Codex, elige el canal del catálogo, activa la compatibilidad y guarda los cambios. Copia la dirección y la ruta de la CA. Usa la ruta de WSL si el cliente se ejecuta en WSL con los puntos de montaje predeterminados.

Integra estos valores al principio de `~/.codex/config.toml`, antes de la primera tabla. Si el puerto o la ruta difieren, usa la dirección mostrada en todos los campos. Si hay conversaciones que utilizan `[model_providers.OpenAI]`, actualiza también su `base_url`.

```toml
model_provider = "openai"
openai_base_url = "https://127.0.0.1:18443/codex"
chatgpt_base_url = "https://127.0.0.1:18443/codex"
cli_auth_credentials_store = "file"
```

Configura una clave de proyecto de Wivre exclusiva para el cliente. Define ambas variables en el entorno de inicio de Codex o del host de extensiones y reinicia el proceso. Sustituye la ruta de ejemplo por la de `wivre-ca.pem` que copiaste. Guarda `server.pem` en privado en la pasarela. La aplicación gestiona el certificado al iniciarse y conserva la configuración de confianza del sistema.

```sh
export CODEX_AUTHAPI_BASE_URL='https://127.0.0.1:18443/codex'
export CODEX_CA_CERTIFICATE='/path/to/wivre-ca.pem'
```

## Claude Code · Messages

Usa la raíz del servidor. El cliente añade `/v1/messages`. Define estas variables en una terminal aparte e inicia allí el cliente. Antes de combinar métodos de autenticación, consulta la [guía de Claude Code](https://code.claude.com/docs/en/llm-gateway-connect).

```sh
export ANTHROPIC_BASE_URL='http://127.0.0.1:8090'
export ANTHROPIC_AUTH_TOKEN="${WIVRE_API_KEY:?Set WIVRE_API_KEY}"
```

## OpenAI SDK · Python

```python
import os
from openai import OpenAI

client = OpenAI(base_url="http://127.0.0.1:8090/v1", api_key=os.environ["WIVRE_API_KEY"])
print(client.models.list())
```

## Gemini · REST

```sh
curl -fsS http://127.0.0.1:8090/v1beta/models \
  -H "x-goog-api-key: $WIVRE_API_KEY"
```

Si el servidor está bajo `/studio`, incluye el prefijo una sola vez. Para probar la aplicación de escritorio en el mismo equipo, sustituye `8090` por `18090`. Un cliente que envía peticiones desde la nube necesita una dirección HTTPS accesible. La lista solo confirma que los modelos son visibles. Una solicitud real puede generar cargos.

[Canales, enrutamiento y consumo](gateway.md) · [Referencia de la API](reference.md)

---

← [Despliegue con Docker y Kubernetes](deploy.md)　 · 　[Canales, enrutamiento y consumo](gateway.md) →
