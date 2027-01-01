**[Wivre](../../README.es-ES.md)**  /  [Guía de Wivre](index.md)  /  05

[English](../en/gateway.md) · [简体中文](../zh/gateway.md) · [日本語](../ja/gateway.md) · [한국어](../ko/gateway.md) · **Español** · [繁體中文](../zh-TW/gateway.md) · [Français](../fr/gateway.md) · [Русский](../ru/gateway.md)

# Canales, enrutamiento y consumo

Un **canal** guarda la dirección, las credenciales y los modelos del proveedor. Un **proyecto** permite emitir claves para los clientes. Si la prueba del canal funciona pero el cliente falla, revisa primero el proyecto, los permisos de la clave y el ID del modelo.

## Añadir o editar un canal

1. En **Proveedores**, elige el proveedor y un método de acceso disponible. **Formato API** determina el protocolo. Para OAuth, selecciona la cuenta correspondiente. Importa `auth.json` solo desde tu propia instalación de confianza de Codex.

| | OAuth |
|---|---|
| OpenAI | Codex OAuth |
| Anthropic | Claude Code OAuth |
| Google | Gemini OAuth |
| xAI | Grok OAuth |

Selecciona el proveedor arriba a la izquierda para buscar y cambiar sin salir del editor. Pulsa Esc para cerrar la lista y seguir editando.

Menú de proveedores · [Escritorio](../assets/zh-editor-providers-1320.png) · [Móvil](../assets/zh-editor-providers-390.png)

2. Busca el proveedor por nombre y comprueba la URL base antes de cargar los modelos. Las claves guardadas aparecen ocultas. Escribe las nuevas, una por línea, para añadirlas a la lista. Puedes deshacer una eliminación antes de guardar. Para sustituir todas las claves tendrás que confirmarlo. Si cambias el destino, introduce las credenciales correspondientes.

3. Confirma la selección de modelos. Ajusta el enrutamiento, el transporte o los reintentos si hace falta. Guarda y revisa los intentos de la primera solicitud para ver el canal y el modelo utilizados. **Sincronizar ahora** actualiza la lista guardada de inmediato. Cancelar la edición no deshace la sincronización.

## Cómo leer la lista de canales

Elige las columnas y su orden desde el menú de la tabla. Haz doble clic en el peso o la nota para editarlos, o usa el lápiz. Si otro administrador modificó el canal, vuelve a cargarlo antes de guardar.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="../assets/showcase-es-channels-dark.png">
    <img src="../assets/showcase-es-channels-light.png" alt="Cuatro canales con sus niveles, pesos, protocolos y estados de las herramientas." width="100%">
  </picture>
</p>

**Endpoints** muestra los protocolos. **Verificar protocolos** envía solicitudes reales que pueden generar cargos. Solo los resultados satisfactorios con HTTP 2xx se añaden al borrador. Revísalos antes de guardar.

En **Herramientas independientes** puedes comprobar por separado la búsqueda web, Alpha Search y la generación y edición de imágenes. Elige un modelo y verifica la herramienta. Cada clic envía una solicitud real al proveedor guardado y puede tener coste. Solo se marca como correcta si hay un resultado utilizable. El modelo, la hora y el resultado permanecen en esta pestaña hasta que cambie el canal. El tráfico normal no modifica la verificación.

En el menú del canal, abre **Límite de solicitudes → Comprobar concurrencia de la clave** y elige una clave guardada y un modelo de texto. Se envían hasta 7 solicitudes breves en tandas de 1, 2 y 4, con posible coste. Si hay una sola clave activa y el proveedor declara un límite, se rellena el campo vacío. En otros casos puedes aplicar la cifra observada. El proveedor puede poner solicitudes en cola y un HTTP 429 por sí solo no indica el máximo. Al guardar, el límite se aplica a todo el canal.

En **Precio del modelo → Consultar precios del proveedor**, consulta un modelo o la lista filtrada. Wivre completa los precios pendientes cuando el ID coincide exactamente y el catálogo del proveedor incluye tarifas de entrada y salida. Si no usas USD, introduce el valor de un dólar en tu moneda. Revisa el precio por millón de tokens y guarda. Se conservan los precios personalizados. Si falta una tarifa, consulta la biblioteca o introduce un precio verificado.

[Verificación de herramientas](../assets/channel-tool-observations.png) · [Concurrencia sugerida](../assets/probe-concurrency.png) · [Precios de modelos](../assets/probe-prices.png)

## Cómo se elige el canal

Primero se comprueban los permisos, el modelo, las funciones y la cuota. En igualdad de disponibilidad, el orden es **Preferente**, **Estándar** y **Reserva**. Solo se reutiliza un canal del nivel más alto disponible. Para el resto, tienen preferencia las asociaciones con el número de prioridad más bajo. El peso no cambia el nivel.

A igualdad de nivel y prioridad, **Adaptativo** combina rendimiento y peso. Interpreta 0 como el valor predeterminado de 100. **Conmutación por error** y **Corte por modelo** dan preferencia a los pesos más altos y dejan el 0 para el final. El segundo aísla los fallos por canal y modelo. **Por turnos** alterna por ID de canal sin tomar en cuenta el peso. Desactiva el canal para dejar de usarlo.

La estrategia definida en la clave de API tiene prioridad sobre la del modelo de destino. Si ninguna está definida, se usa la del sistema. Los límites de reintentos determinan cuántas veces se puede repetir una solicitud o cambiar de canal.

**Reserva de cuota** se configura con el porcentaje consumido. Con un límite del 80 % en cinco horas, las solicitudes afectadas se suspenden cuando el proveedor registra ese 80 %. Las cuentas OAuth de Codex y Claude Code admiten también un periodo de siete días. Antes de enviar la solicitud se comprueban todos los periodos configurados. Si se alcanza un límite o faltan datos para comprobarlo, la ruta queda bloqueada para esa solicitud. Las herramientas autorizadas, las solicitudes simultáneas y los retrasos en la medición pueden reducir el saldo por debajo del 20 %.

## Interpretar las cifras

En el ejemplo se completaron dos solicitudes y falló una. Solo las dos completadas comunicaron consumo, con 60 tokens cada una. El resultado es **3 solicitudes, un 66,7 % de éxito, 2 registros de consumo y 120 tokens**. Una solicitud puede requerir varios intentos.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="../assets/showcase-es-usage-dark.png">
    <img src="../assets/showcase-es-usage-light.png" alt="Dos modelos usaron 60 tokens cada uno. Solo uno de los registros tiene precio." width="100%">
  </picture>
</p>

Los totales, la tendencia y las clasificaciones abarcan los mismos 30 días de forma predeterminada. Despliega el total de solicitudes para ver los estados. Elige registros de uso, tokens o coste conocido para cambiar de indicador sin salir de la vista. Los filtros se conservan al alternar entre la tendencia y las clasificaciones por canal, modelo, clave de API o usuario del sistema.

**Uso de la pasarela** agrupa las solicitudes por hora de inicio y el uso por hora de registro. Si los datos abarcan dos días, comprueba la zona horaria indicada. Los miembros del proyecto aparecen en un panel aparte. Tanto la vista de rendimiento como la comparación de periodos indican su alcance.

**Precio del modelo** · Tiene prioridad la tarifa del canal, aunque sea cero. Después se consulta la biblioteca de modelos y, por último, las estimaciones incluidas. Si solo hay precio para parte de los registros, el importe es un subtotal. La ausencia de precio indica un coste desconocido. Contrástalo con la factura del proveedor.

**Cuotas de proveedores** muestra el saldo de la cuenta del proveedor cuando admite consultas. El límite de gasto de la clave del proyecto se gestiona por separado. Para añadir un proveedor, consulta [Consultar el saldo del proveedor](quota.md).

**Navegación y espacio de trabajo** · Las vistas personal y de equipo comparten datos y permisos, pero guardan sus propios accesos directos. Localiza la función en **Funciones** y fíjala en la barra lateral o de herramientas.

---

← [Conectar un cliente](clients.md)　 · 　[Copias de seguridad y recuperación](operations.md) →
