**[Wivre](../../README.ru-RU.md)**  /  [Руководство по Wivre](index.md)  /  12

[English](../en/development.md) · [简体中文](../zh/development.md) · [日本語](../ja/development.md) · [한국어](../ko/development.md) · [Español](../es/development.md) · [繁體中文](../zh-TW/development.md) · [Français](../fr/development.md) · **Русский**

# Участие в разработке Wivre

Начните с воспроизводимого примера. Для настройки провайдеров и обработчиков запросов см. [руководство по расширениям](extensions.md). При изменении шлюза укажите формат клиента, минимальный запрос с вымышленными данными и ожидаемый результат. О проблемах безопасности сообщайте [конфиденциально](../../SECURITY.md).

## Сборка из исходного кода

Системные зависимости описаны в [инструкции по сборке](../../BUILDING.md). Для сборки шлюза в GitHub Actions используются Go 1.27.5, Node.js 26.15.1 и pnpm 12.31.0. Начните с чистой копии репозитория в Linux с Git, Make и компилятором C.

```sh
git clone https://github.com/tinelese/wivre.git
cd wivre
pnpm --dir frontend install --frozen-lockfile
make build
./wivre version
```

`make build` встраивает консоль в сервер. Для запуска с новой базой данных см. раздел [Командная строка](cli.md). Проверки перед выпуском заданы в [процессах CI](../../.github/workflows/). Выпуски публикует сопровождающий проекта.

## Где вносить изменения

| Wivre | Git |
|---|---|
| CLI | [cmd/wivre](../../cmd/wivre/) · [cmd/wivre-plugin](../../cmd/wivre-plugin/) |
| HTTP · GraphQL | [internal/server](../../internal/server/) · [internal/ent/schema](../../internal/ent/schema/) |
| LLM | [llm/pipeline](../../llm/pipeline/) · [llm/transformer](../../llm/transformer/) |
| Web · Desktop · Android | [frontend/src](../../frontend/src/) · [cmd/wivre-desktop](../../cmd/wivre-desktop/) · [android](../../android/) |
| CI | [scripts/wivre](../../scripts/wivre/) · [.github/workflows](../../.github/workflows/) |

Корень репозитория, `llm/` и `cmd/wivre-desktop/` — отдельные модули Go. Запускайте команды Go в нужном модуле. Меняйте исходные схемы Ent и определения GraphQL, затем запускайте `make generate` из корня и проверяйте разницу. Добавьте регрессионный тест и опишите влияние на задержки, память и хранимые данные.

## Правила перевода

Сохраните задачи, примеры и ссылки во всех восьми версиях руководства. Пишите естественно для каждого языка. Не переводите названия продуктов, пути, флаги, ID моделей, поля API и надписи из интерфейса. Например, `axonhubVersion` и `window.axonhub` входят в API расширений. Обновляйте текст интерфейса на английском и упрощённом китайском одновременно.

[Issues](https://github.com/tinelese/wivre/issues/new/choose) · [Pull requests](https://github.com/tinelese/wivre/pulls) · [LICENSE](../../LICENSE) · [NOTICE](../../NOTICE) · [MODIFICATIONS](../../MODIFICATIONS.md)

---

← [Справочник по API](reference.md)　 · 　[Руководство по Wivre](index.md) →
