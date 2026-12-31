**[Wivre](../../README.md)**  /  [Guía de Wivre](index.md)  /  05

[English](../en/gateway.md) · [简体中文](../zh/gateway.md) · [日本語](../ja/gateway.md) · [한국어](../ko/gateway.md) · **Español** · [繁體中文](../zh-TW/gateway.md) · [Français](../fr/gateway.md) · [Русский](../ru/gateway.md)

# Canales, enrutamiento y consumo

Un **canal** guarda la dirección, las credenciales y los modelos del proveedor. Un **proyecto** permite emitir claves para los clientes. Si la prueba del canal funciona pero el cliente falla, revisa primero el proyecto, los permisos de la clave y el ID del modelo.

## Añadir o editar un canal

1. En **Providers**, elige el proveedor y un método de acceso disponible. **API Format** determina el protocolo. Para OAuth, selecciona la cuenta correspondiente. Importa `auth.json` solo desde tu propia instalación de confianza de Codex.

| | OAuth |
|---|---|
| OpenAI | Codex OAuth |
| Anthropic | Claude Code OAuth |
| Google | Gemini OAuth |
| xAI | Grok OAuth |

2. Comprueba la URL base antes de obtener los modelos. Para conservar las claves del mismo servicio, deja en blanco el campo de sustitución. Si cambias de destino, proporciona las credenciales correspondientes. Introduce una clave por línea.

3. Confirma la selección de modelos. Ajusta el enrutamiento, el transporte o los reintentos si hace falta. Guarda y revisa los intentos de la primera solicitud para ver el canal y el modelo utilizados. **Sync Now** actualiza la lista guardada de inmediato. Cancelar la edición no deshace la sincronización.

## Interpretar las cifras

En el ejemplo se completaron dos solicitudes y falló una. Solo las dos completadas comunicaron consumo, con 60 tokens cada una. El resultado es **3 solicitudes, un 66,7 % de éxito, 2 registros de consumo y 120 tokens**. Una solicitud puede requerir varios intentos.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../assets/gateway-usage-dark.png">
  <img src="../assets/gateway-usage-light.png" alt="Consumo de la pasarela. Dos de tres solicitudes correctas. Dos registros sin precio suman 120 tokens." width="100%">
</picture>

En la captura, los totales y las clasificaciones abarcan todo el historial y el gráfico muestra los últimos 30 días. Selecciona un intervalo antes de comparar.

**Gateway usage** · Compara canales, modelos, claves de API, usuarios, miembros del proyecto o rendimiento en el mismo periodo. Pulsa en cualquier parte del indicador para cambiar la tendencia. Las solicitudes se cuentan al inicio y el consumo al registrarse. Cerca de medianoche, comprueba la zona horaria.

**Model Price** · Tiene prioridad la tarifa del canal, aunque sea cero. Después se consulta la biblioteca de modelos y, por último, las estimaciones incluidas. Si solo hay precio para parte de los registros, el importe es un subtotal. La ausencia de precio indica un coste desconocido. Contrástalo con la factura del proveedor.

**Provider quotas** muestra el saldo de la cuenta del proveedor cuando admite consultas. El límite de gasto de la clave del proyecto se gestiona por separado. Para añadir un proveedor, consulta [Consultar el saldo del proveedor](quota.md).

**Navigation & workspace** · Las vistas personal y de equipo comparten datos y permisos, pero guardan sus propios accesos directos. Localiza la función en **All features** y fíjala en la barra lateral o de herramientas.

---

← [Conectar un cliente](clients.md)　 · 　[Copias de seguridad y recuperación](operations.md) →
