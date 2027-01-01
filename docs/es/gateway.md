**[Wivre](../../README.es-ES.md)**  /  [Guía de Wivre](index.md)  /  05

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

[Proveedores en escritorio](../assets/zh-editor-directory-1320.png) · [Catálogo en móvil](../assets/zh-editor-directory-390.png) · [Puerta de enlace personalizada](../assets/zh-editor-gateway.png)

Menú de proveedores · [Escritorio](../assets/zh-editor-providers-1320.png) · [Móvil](../assets/zh-editor-providers-390.png)

2. Comprueba el destino antes de cargar los modelos. Las claves guardadas aparecen ocultas. Escribe las nuevas, una por línea, para añadirlas a la lista. Puedes deshacer una eliminación antes de guardar. Para sustituir todas las claves tendrás que confirmarlo. Si cambias el destino, introduce las credenciales correspondientes.

3. Puedes pegar varios ID de modelo separados por comas o saltos de línea. Confirma la selección de modelos. Ajusta el enrutamiento, el transporte o los reintentos si hace falta. Guarda y revisa los intentos de la primera solicitud para ver el canal y el modelo utilizados. **Sincronizar ahora** actualiza la lista guardada de inmediato. Cancelar la edición no deshace la sincronización.

## Importar canales

Abre **Importación por lotes** en la lista de canales o desde **Más** en el móvil. Empieza con la plantilla `.wivchannels` de Wivre. Este formato rechaza las credenciales. Si ya tienes un CSV, cambia a su plantilla, separa los modelos con `|` y deja vacía la columna de la clave para añadirla después.

En el navegador, descarga la plantilla y elige un archivo UTF-8 o pega los datos. En la aplicación de Android, copia la plantilla y pega el texto completado. El límite es de 1000 canales y 5 MiB por operación.

Para migrar desde AxonHub, el propietario instala el [complemento de exportación](../../plugins/migration/axonhub-channels/README.md) en la **instancia de origen de AxonHub**, concede `read_channels` y lo activa. En **Export to Wivre**, revisa y selecciona los canales y descarga el archivo `.wivchannels`. Solo se transfieren ajustes no sensibles, como URL, modelos, etiquetas y pesos. Se excluyen credenciales, enrutamiento, facturación y registros. El archivo es de texto sin cifrar. Revisa los nombres y las direcciones internas antes de compartirlo.

En la vista previa, resuelve los nombres duplicados, incluidos los de canales archivados, y comprueba cada destino antes de añadir claves. La importación solo crea canales nuevos, todos **desactivados**, independientemente del estado original. Si se interrumpe, comprueba cuáles se han creado antes de reintentarlo. Completa la autenticación y prueba cada canal antes de activarlo.

[Vista previa de la importación](../assets/channel-import.png)

## Cómo leer la lista de canales

Elige las columnas y su orden desde el menú de la tabla. Haz doble clic en el peso o la nota para editarlos, o usa el lápiz. Si otro administrador modificó el canal, vuelve a cargarlo antes de guardar.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="../assets/showcase-es-channels-dark.png">
    <img src="../assets/showcase-es-channels-light.png" alt="Cuatro canales con sus niveles, pesos, protocolos y estados de las herramientas." width="100%">
  </picture>
</p>

**Endpoints** muestra los protocolos. **Verificar protocolos** envía solicitudes reales que pueden generar cargos. Solo los resultados satisfactorios con HTTP 2xx se añaden al borrador. Revísalos antes de guardar.

La verificación requiere un canal activo y permisos de lectura y edición de canales. En **Herramientas independientes**, elige un modelo y pulsa **Verificar todo**. Wivre comprueba en serie las herramientas permitidas de búsqueda web, Alpha Search, generación y edición de imágenes, con hasta cuatro solicitudes reales. Cancelar, cambiar de modelo o cerrar el panel detiene las solicitudes pendientes. **El proveedor puede cobrar las ya enviadas.** Solo se valida una herramienta si devuelve un resultado utilizable. La pestaña conserva los resultados por modelo hasta que cambie el canal. Repetir la verificación sustituye los de ese modelo. El tráfico normal no afecta al estado.

En el menú del canal, abre **Límite de solicitudes → Comprobar concurrencia de la clave** y elige una clave guardada y un modelo de texto. Se envían hasta 7 solicitudes breves en tandas de 1, 2 y 4, con posible coste. Si hay una sola clave activa y el proveedor declara un límite, se rellena el campo vacío. En otros casos puedes aplicar la cifra observada. El proveedor puede poner solicitudes en cola y un HTTP 429 por sí solo no indica el máximo. Al guardar, el límite se aplica a todo el canal.

En el menú del canal, abre **Precio del modelo → Los enlaces automáticos → Consultar precios del proveedor** para un modelo o la lista filtrada. Wivre consulta bajo demanda los precios públicos de New API o la plaza de modelos de Sub2API del canal guardado. Si la plaza está desactivada o falta un modelo, puede usar tarifas explícitas de la lista de modelos del proveedor. Solo rellena huecos del borrador si el ID coincide exactamente y hay tarifas de entrada y salida en USD. Se respetan los precios personalizados.

Wivre omite los modelos con tarifas distintas por grupo, horario o tramo. Si falta una tarifa válida, usa una referencia de la biblioteca o introduce el precio confirmado para tu grupo. Para otra moneda, indica el valor de un dólar estadounidense. Comprueba el origen, los descuentos y el precio por millón de tokens antes de guardar.

[Verificación de herramientas](../assets/channel-tool-observations.png) · [Concurrencia sugerida](../assets/probe-concurrency.png) · [Precios de modelos](../assets/probe-prices.png)

[Verificación en el móvil](../assets/channel-tools-320.png) · [Catálogo de modelos desactivado](../assets/probe-plaza-disabled.png)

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
