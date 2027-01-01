[Wivre guide](../index.md) · [Detailed references](../advanced.md) · [简体中文](../../zh/development/development.md)

# Wivre development

Start with the [source guide](../development.md) and [native build instructions](../../development/BUILDING.md). The maintained branch is [main](https://github.com/tinelese/wivre/tree/main). The CLI, web interface, Desktop and Android share the same gateway source.

- **Protocol changes** · Follow [request processing](../getting-started/request-processing.md) and the [transformation flow](transformation-flow.md). Cover streaming and non-streaming paths.
- **Persistence** · Review the [data model](erd.md), [access checks](authz-coding-guidelines.md) and [storage boundaries](../../operations/STORAGE.md). Use isolated copies.
- **Extensions** · Use the [package tutorial](../extensions.md) and [API contract](plugins.md) before changing the host.
- **Review** · Describe the observable effect, include a regression test and follow the [contribution guide](git-workflow.md).
