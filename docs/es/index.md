**[Wivre](../../README.es-ES.md)**  /  [v1.0.0-beta29](https://github.com/tinelese/wivre/actions/workflows/hosted.yml)

[English](../en/index.md) · [简体中文](../zh/index.md) · [日本語](../ja/index.md) · [한국어](../ko/index.md) · **Español** · [繁體中文](../zh-TW/index.md) · [Français](../fr/index.md) · [Русский](../ru/index.md)

# Guía de Wivre

Beta 29 es una versión candidata. Las descargas públicas, los ejemplos de Docker y los comandos de instalación del servidor siguen usando Beta 28. Los nuevos controles requieren Beta 29.

Wivre conecta tus herramientas de IA con los proveedores que elijas. Configura cada proveedor una vez, crea una clave por cliente y sigue el recorrido de cada solicitud hasta conocer su duración y el coste registrado.

## Elige dónde ejecutar la pasarela

| Objetivo | Guía |
|---|---|
| Ejecutar en el dispositivo o administrar un servidor HTTPS existente | [Escritorio y Android](install.md) |
| Iniciar el servicio y utilizarlo desde scripts | [Línea de comandos](cli.md) |
| Mantenerlo activo en un servidor | [Despliegue con Docker y Kubernetes](deploy.md) |

**¿Vas a actualizar?** Haz primero una copia de seguridad coherente. Consulta [Copias de seguridad y recuperación](operations.md) antes de abrir la base de datos con la nueva versión.

## Envía tu primera solicitud

1. En **Proveedores**, añade un proveedor y selecciona un método de autenticación compatible. Elige un modelo disponible para tu cuenta, guarda el canal y actívalo. La prueba puede generar cargos.

2. Cambia al proyecto que vas a usar y crea una clave en **Claves API**. Guarda la credencial del proveedor solo en el canal. Abre **Conectar un cliente** en la vista general y copia la dirección.

3. Envía un mensaje breve desde el cliente. Comprueba el canal, la respuesta y los tiempos en **Solicitudes**. Consulta los tokens y el coste en **Uso de la pasarela**.

## Guías por tarea

[Conectar un cliente](clients.md) · [Canales, enrutamiento y consumo](gateway.md) · [Copias de seguridad y recuperación](operations.md) · [Referencia de la API](reference.md)

## Desarrollo de extensiones

[Crear una extensión](extensions.md) · [Hooks, páginas y permisos](sdk.md) · [Consultar el saldo del proveedor](quota.md) · [Firmar y distribuir extensiones](publishing.md) · [Contribuir a Wivre](development.md)

La consola está disponible en español, inglés, chino simplificado, coreano, japonés, ruso y francés. Las capturas muestran datos de ejemplo.

---

[Escritorio y Android](install.md) →
