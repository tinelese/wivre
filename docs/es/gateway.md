**[Wivre](README.md)**  /  [Guía de Wivre](index.md)  /  05

[English](../en/gateway.md) · [简体中文](../zh/gateway.md) · [日本語](../ja/gateway.md) · [한국어](../ko/gateway.md) · **Español** · [繁體中文](../zh-TW/gateway.md) · [Français](../fr/gateway.md) · [Русский](../ru/gateway.md)

# Canales, enrutamiento y consumo

Un **canal** guarda la dirección, las credenciales y los modelos del proveedor. Un **proyecto** permite emitir claves para los clientes. Si la prueba del canal funciona pero el cliente falla, revisa primero el proyecto, los permisos de la clave y el ID del modelo.

## Añadir o editar un canal

1. Crea un canal en **Proveedores**. Explora las categorías de API, pasarelas, acceso con cuenta y preajustes de complementos o busca por nombre, alias o dominio. Para New API o Sub2API, elige **Pasarela personalizada** e introduce su URL base. **Formato API** determina el protocolo. Para OAuth, selecciona la cuenta correspondiente. Importa `auth.json` solo desde tu propia instalación de confianza de Codex.

| | OAuth |
|---|---|
| OpenAI | Codex OAuth |
| Anthropic | Claude Code OAuth |
| Google | Gemini OAuth |
| xAI | Grok OAuth |

Al editar o copiar un canal, abre el menú de proveedores arriba a la izquierda para buscar y cambiar de proveedor sin salir del editor. Esc cierra el menú y conserva el borrador. Las cuentas ya autorizadas mantienen su proveedor.

[Primer canal · escritorio](../assets/channel-first-1440.png) · [Móvil](../assets/channel-first-320.png)

[Proveedores en escritorio](../assets/zh-editor-directory-1320.png) · [Catálogo en móvil](../assets/zh-editor-directory-390.png) · [Puerta de enlace personalizada](../assets/zh-editor-gateway.png)

Menú de proveedores · [Escritorio](../assets/zh-editor-providers-1320.png) · [Móvil](../assets/zh-editor-providers-390.png)

2. Comprueba el destino antes de cargar los modelos. Las claves guardadas aparecen ocultas. Escribe las nuevas, una por línea, para añadirlas a la lista. Puedes deshacer una eliminación antes de guardar. Para sustituir todas las claves tendrás que confirmarlo. Si cambias el destino, introduce las credenciales correspondientes. En **Conexión**, elige conexión directa, proxy del entorno o proxy personalizado antes de consultar los modelos. La consulta usa el borrador actual. Al cambiar de proxy para HTTP sin cifrar, introduce una clave nueva o usa HTTPS.

3. Puedes pegar varios ID de modelo separados por comas o saltos de línea. Confirma la selección de modelos. Ajusta el enrutamiento, el transporte o los reintentos si hace falta. Guarda y revisa los intentos de la primera solicitud para ver el canal y el modelo utilizados. **Sincronizar ahora** actualiza la lista guardada de inmediato. Cancelar la edición no deshace la sincronización.

4. Revisa la afinidad de sesión y define el nivel, el peso y los límites en **Rutas**. Configura alias y conversiones en **Modelos**. En **Conexión**, los canales Responses compatibles admiten WebSocket. Ajusta los tiempos de espera en **Red**. En **Pruebas**, elige **Guardar y abrir pruebas** para guardar el canal desactivado. Ejecuta las pruebas que necesites y actívalo después.

[Enrutamiento y límites](../assets/editor-flow-routing.png) · [Reglas de modelos](../assets/editor-flow-models.png) · [Verificación](../assets/editor-flow-checks.png)

## Importar canales

Abre **Canales → Importación por lotes**. En el móvil, usa el acceso directo inferior al empezar o abre **Más**. La plantilla `.wivchannels` sin cifrar solo contiene ajustes. En CSV, separa los modelos con `|` y deja vacía la columna de claves si vas a compartir el archivo.

En el navegador, descarga la plantilla y elige un archivo UTF-8 o pega los datos. En la aplicación de Android, copia la plantilla y pega el texto completado. El límite es de 1000 canales y 5 MiB por operación.

Para trasladar credenciales, elige el archivo `.wivchannels` cifrado e introduce el código guardado por separado. Solo el propietario puede hacerlo por HTTPS o en el equipo local. La vista previa agrupa los canales por estado y oculta las claves de API y los tokens de OAuth. Comprueba cada destino y confirma la activación solo si los canales activos pueden recibir tráfico de inmediato.

La importación cifrada conserva los canales activos, inactivos y archivados. Un nombre repetido, incluso en el archivo, bloquea toda la operación. La importación sin cifrar conserva los archivados y desactiva los demás. Si se interrumpe, revisa la lista antes de reintentar. Protege la copia original. Si ambas instancias renuevan la misma sesión de OAuth, puede que tengas que volver a iniciar sesión en el destino.

[Vista previa de la importación](../assets/channel-import.png) · [Importación cifrada por estado](../assets/channel-transfer.png)

## Cómo leer la lista de canales

Elige las columnas y su orden desde el menú de la tabla. Haz doble clic en el peso o la nota para editarlos, o usa el lápiz. Si otro administrador modificó el canal, vuelve a cargarlo antes de guardar.

Si todos los canales están archivados, **Ver canales archivados** abre el filtro sin activar ningún canal.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="../assets/showcase-es-channels-dark.png">
    <img src="../assets/showcase-es-channels-light.png" alt="Cuatro canales con sus niveles, pesos, protocolos y estados de las herramientas." width="100%">
  </picture>
</p>

**Ejecutar pruebas** · Con permisos de lectura y edición puedes probar canales guardados, activos o inactivos. Los archivados quedan excluidos. Solo se ejecuta una tarea por canal. Si cierras el panel, la tarea continúa en la misma pestaña del navegador. Mantén la pestaña abierta y vuelve al panel para ver el progreso o cancelar. Las solicitudes enviadas pueden generar cargos.

**Protocolos y herramientas** · Elige un modelo para probar una herramienta o todas las visibles. La lista muestra cuatro habituales y se puede ampliar. La prueba conjunta en el editor o en **Endpoints** envía hasta tres solicitudes de protocolo y once de herramientas. Comprueba el número antes de iniciar. Añade al borrador los protocolos correctos con HTTP 2xx y las herramientas verificadas, y guarda. El vídeo requiere confirmación aparte. La aceptación solo confirma el envío del trabajo de 4 segundos a 1280×720. Puede generar cargos aunque cierres el panel.

**Concurrencia de la clave** · Elige una clave guardada y un modelo de texto. Envía de 1 a 10 solicitudes breves a la vez (5 por defecto), sin reintentos. Compara los éxitos, el máximo de solicitudes en curso y el máximo en espera del primer byte. El proveedor puede ponerlas en cola. Un HTTP 429 no determina el límite. Si solo hay una clave activa, el límite declarado puede rellenar el campo vacío. Al guardar, se aplica a todo el canal.

**Comprobar el cargo** · Deja la clave libre y elige el sistema de facturación. Puede cobrarse una solicitud breve. New API busca el ID y el modelo en el registro. Sub2API estima la diferencia solo si hay una solicitud nueva, coinciden los tokens y la diferencia se estabiliza. Si hay dudas, el cargo queda sin determinar. Un cargo no permite deducir las tarifas de entrada y salida por separado.

En el menú del canal, abre **Precio del modelo → Los enlaces automáticos → Consultar precios del proveedor** para un modelo o la lista filtrada. Wivre consulta bajo demanda los precios públicos de New API o la plaza de modelos de Sub2API del canal guardado. Si la plaza está desactivada o falta un modelo, puede usar tarifas explícitas de la lista de modelos del proveedor. Solo rellena huecos del borrador si el ID coincide exactamente y hay tarifas de entrada y salida en USD. Se respetan los precios personalizados.

Si las tarifas difieren, elige el grupo de facturación de la clave y vuelve a consultar los precios. Las tarifas por horario, por tramos o que sigan en conflicto quedan en blanco. Si no hay oferta, usa la referencia de la biblioteca o introduce una tarifa verificada. Antes de guardar, comprueba los descuentos, el cambio de un dólar y el precio por millón de tokens.

[Verificación de herramientas](../assets/channel-tool-observations.png) · [Concurrencia sugerida](../assets/probe-concurrency.png) · [Precios de modelos](../assets/probe-prices.png)

[Verificación en el móvil](../assets/channel-tools-320.png) · [Catálogo de modelos desactivado](../assets/probe-plaza-disabled.png)

[Cargo por solicitud](../assets/probe-charge.png) · [Precios de grupo](../assets/price-groups-ambiguous.png) · [Concurrencia en el móvil](../assets/probe-concurrency-320.png) · [Cargo en el móvil](../assets/probe-charge-320.png)

## Cómo se elige el canal

En la lista de canales, abre **Herramientas → Equilibrio de carga del sistema**. En el móvil, empieza en **Más**. El cuadro de diálogo muestra la estrategia predeterminada y si se reutiliza el canal anterior. Puedes guardar los cambios si tienes permiso para editar la configuración del sistema. Cancelar deja los ajustes intactos. Se conservan los filtros y la página de la lista.

[Balanceo de carga en escritorio](../assets/channel-routing-1440.png) · [Balanceo de carga en móvil](../assets/channel-routing-320.png)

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
