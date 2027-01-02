<h1 align="center"><img src="../../frontend/public/wivre-mark.png" width="48" align="center" alt=""> Wivre</h1>

<p align="center"><strong>Собственный шлюз для клиентов OpenAI, Anthropic и Gemini.</strong><br>Распределяйте запросы между провайдерами, отслеживайте каждую попытку и проверяйте расходы по проектам.</p>

<p align="center" class="languages"><a href="../../README.md" lang="en">English</a> · <a href="../zh/README.md" lang="zh-CN">简体中文</a> · <a href="../ja/README.md" lang="ja">日本語</a> · <a href="../ko/README.md" lang="ko">한국어</a> · <a href="../es/README.md" lang="es">Español</a> · <a href="../zh-TW/README.md" lang="zh-TW">繁體中文</a> · <a href="../fr/README.md" lang="fr">Français</a> · <a href="README.md" lang="ru" aria-current="true"><strong>Русский</strong></a></p>
<p align="center" class="actions"><a href="https://github.com/tinelese/wivre/releases/tag/v1.0.0-beta31"><strong>Скачать Beta 31</strong></a> &nbsp;·&nbsp; <a href="index.md">Руководство</a> &nbsp;·&nbsp; <a href="https://github.com/tinelese/wivre-plugins/blob/main/docs/ru/README.md">Плагины</a> &nbsp;·&nbsp; <a href="https://github.com/tinelese/wivre/issues/new?template=05-ru-RU.yml">Сообщить о проблеме</a></p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="../assets/showcase-ru-overview-dark.png">
    <img src="../assets/showcase-ru-overview-light.png" alt="Рабочая область команды в Wivre. Видны последние запросы, запрос с ошибкой и адрес для подключения клиентов." width="100%">
  </picture>
</p>

## Установка Wivre

**[Windows x64](https://github.com/tinelese/wivre/releases/download/v1.0.0-beta31/wivre-desktop-setup-1.0.0-beta31-amd64.exe) · [macOS](https://github.com/tinelese/wivre/releases/download/v1.0.0-beta31/wivre-desktop-1.0.0-beta31-macos-universal.zip) · [Linux x64](https://github.com/tinelese/wivre/releases/download/v1.0.0-beta31/wivre-desktop-1.0.0-beta31-linux-amd64.tar.gz) · [APK для Android](install.md) · [CLI](cli.md)**

[Все загрузки](https://github.com/tinelese/wivre/releases/tag/v1.0.0-beta31) · [Инструкция](install.md) · [Офлайн-руководство](https://github.com/tinelese/wivre/releases/download/v1.0.0-beta31/wivre-manual-1.0.0-beta31.zip)

> Сверьте файлы с `SHA256SUMS` этой версии. Приложения для компьютера и CLI не подписаны. Версия для macOS не прошла нотарификацию, а начиная с Beta 32 Android использует подпись выпуска. Сохраните данные перед тем, как удалить отладочную версию. Перед обновлением [сделайте резервную копию](operations.md).

## Запуск через Docker Compose

Сохраните [compose.yaml](https://github.com/tinelese/wivre/releases/download/v1.0.0-beta31/compose.yaml) в пустой папке и выполните в ней команды ниже.

```sh
docker compose up -d --wait
docker compose exec wivre wivre doctor --json
```

Откройте [локальную консоль](http://127.0.0.1:8090/) и создайте аккаунт владельца перед открытием сетевого доступа. Для удалённого сервера см. [руководство по развёртыванию](deploy.md).

## Подключение клиента

1. В разделе **Поставщики** добавьте канал, выберите доступную модель и включите канал.
2. Создайте ключ проекта в разделе **Ключи API**. Скопируйте адрес из раздела **Подключить клиент**. По умолчанию клиенты с поддержкой OpenAI используют `http://127.0.0.1:8090/v1`.
3. Отправьте сообщение. Проверьте маршрут в разделе **Запросы** и стоимость в разделе **Расход шлюза**. За запрос может взиматься плата.

[Клиенты](clients.md) · [Каналы и маршруты](gateway.md) · [Сборка](development.md) · [Изменения](../releases/CHANGELOG.md) · [Безопасность](../../.github/SECURITY.md)

---

**Благодарности** · Wivre основан на [AxonHub](https://github.com/looplj/axonhub). [Изменения](../legal/MODIFICATIONS.md) · [Лицензии и авторы](../../NOTICE) · [LICENSE](../../LICENSE)
