**[Wivre](../../README.es-ES.md)**  /  [Guía de Wivre](index.md)  /  12

[English](../en/development.md) · [简体中文](../zh/development.md) · [日本語](../ja/development.md) · [한국어](../ko/development.md) · **Español** · [繁體中文](../zh-TW/development.md) · [Français](../fr/development.md) · [Русский](../ru/development.md)

# Contribuir a Wivre

Empieza por un ejemplo reproducible. Para preajustes de proveedor y hooks de solicitud, consulta la [guía de extensiones](extensions.md). Si cambias la pasarela, incluye el formato del cliente, una solicitud mínima con datos ficticios y el resultado esperado. Comunica problemas de seguridad [en privado](../../SECURITY.md).

## Compilar desde el código fuente

Consulta las dependencias nativas en la [guía de compilación](../../BUILDING.md). GitHub Actions usa Go 1.27.5, Node.js 26.15.1 y pnpm 12.31.0 para la pasarela. En Linux, con Git, Make y un compilador de C, parte de una copia limpia.

```sh
git clone https://github.com/tinelese/wivre.git
cd wivre
pnpm --dir frontend install --frozen-lockfile
make build
./wivre version
```

`make build` incorpora la consola al servidor. Sigue la guía de [Línea de comandos](cli.md) para iniciar una base de datos nueva. Los [flujos de CI](../../.github/workflows/) definen las comprobaciones de cada versión. La publicación corresponde al responsable del proyecto.

## Dónde hacer los cambios

| Wivre | Git |
|---|---|
| CLI | [cmd/wivre](../../cmd/wivre/) · [cmd/wivre-plugin](../../cmd/wivre-plugin/) |
| HTTP · GraphQL | [internal/server](../../internal/server/) · [internal/ent/schema](../../internal/ent/schema/) |
| LLM | [llm/pipeline](../../llm/pipeline/) · [llm/transformer](../../llm/transformer/) |
| Web · Desktop · Android | [frontend/src](../../frontend/src/) · [cmd/wivre-desktop](../../cmd/wivre-desktop/) · [android](../../android/) |
| CI | [scripts/wivre](../../scripts/wivre/) · [.github/workflows](../../.github/workflows/) |

La raíz, `llm/` y `cmd/wivre-desktop/` son módulos Go independientes. Ejecuta los comandos en el módulo correspondiente. Edita los esquemas Ent y las definiciones GraphQL originales, ejecuta `make generate` en la raíz y revisa los cambios. Incluye una prueba de regresión y explica el impacto en latencia, memoria o datos almacenados.

## Traducir para quien lee

Conserva las tareas, los ejemplos y los enlaces en los ocho idiomas. Adapta la redacción. Mantén los nombres de productos, las rutas, las opciones, los ID de modelos, los campos de API y las etiquetas reales de la interfaz. Por ejemplo, `axonhubVersion` y `window.axonhub` forman parte de la API de extensiones. Actualiza a la vez la interfaz en inglés y en chino simplificado.

[Issues](https://github.com/tinelese/wivre/issues/new/choose) · [Pull requests](https://github.com/tinelese/wivre/pulls) · [LICENSE](../../LICENSE) · [NOTICE](../../NOTICE) · [MODIFICATIONS](../../MODIFICATIONS.md)

---

← [Referencia de la API](reference.md)　 · 　[Guía de Wivre](index.md) →
