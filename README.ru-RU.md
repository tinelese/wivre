<p align="center">
  <img src="frontend/public/wivre-mark.png" width="82" alt="">
</p>

<h1 align="center">Wivre</h1>

<p align="center">Шлюз для ИИ-инструментов, который можно развернуть у себя и использовать вместе с командой.</p>

<p align="center" class="languages">
  <a href="README.md" lang="en">English</a>&nbsp;·
  <a href="README.zh-CN.md" lang="zh-CN">简体中文</a>&nbsp;·
  <a href="README.ja-JP.md" lang="ja">日本語</a>&nbsp;·
  <a href="README.ko-KR.md" lang="ko">한국어</a>&nbsp;·
  <a href="README.es-ES.md" lang="es">Español</a>&nbsp;·
  <a href="README.zh-TW.md" lang="zh-TW">繁體中文</a>&nbsp;·
  <a href="README.fr-FR.md" lang="fr">Français</a>&nbsp;·
  <a href="README.ru-RU.md" lang="ru" aria-current="true"><strong>Русский</strong></a>
</p>

<p align="center" class="actions">
  <a href="https://github.com/tinelese/wivre/releases"><strong>Скачать бета-версию</strong></a>&nbsp;·
  <a href="docs/ru/index.md">Открыть руководство</a>&nbsp;·
  <a href="docs/ru/deploy.md">Развернуть на сервере</a>&nbsp;·
  <a href="docs/ru/extensions.md">Создать расширение</a>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/showcase-ru-overview-dark.png">
    <img src="docs/assets/showcase-ru-overview-light.png" alt="Рабочая область команды в Wivre. Видны последние запросы, запрос с ошибкой и адрес для подключения клиентов." width="100%">
  </picture>
</p>

<p align="center">
  Из трёх запросов к имитатору провайдера два завершились успешно. Запрос с ошибкой можно открыть прямо со страницы обзора.<br>
  <a href="docs/assets/showcase-ru-overview-light.png">Оригинал · Светлая тема</a> · <a href="docs/assets/showcase-ru-overview-dark.png">Оригинал · Тёмная тема</a>
</p>

Подключите инструменты к API OpenAI, Anthropic и Gemini через единый шлюз. Достаточно один раз настроить каждого провайдера и выдать отдельный ключ проекта каждому инструменту. Если запрос завершится ошибкой, можно посмотреть, через какие каналы и в каком порядке Wivre пытался его отправить. [Разобрать пример](docs/ru/gateway.md).

Консоль доступна на русском, английском, упрощённом китайском, корейском, японском, испанском и французском языках. На снимках показаны демонстрационные данные.

## Где запустить Wivre

| Платформа | С чего начать |
|---|---|
| **Компьютер** | [Windows x64, универсальная сборка для macOS и Linux x64](docs/ru/install.md) · Запустите шлюз локально или управляйте удалённым шлюзом по HTTPS. |
| **Android** | [Выберите APK](docs/ru/install.md) для Android 7.0 или новее. Запустите шлюз на телефоне или управляйте удалённым шлюзом. |
| **Терминал** | [CLI для Linux, macOS и Windows](docs/ru/cli.md) · Запустите службу или обращайтесь к шлюзу из скрипта. |
| **Сервер** | [Docker Compose](deploy/compose.yaml) · [PostgreSQL](docker-compose.yml) · [Kubernetes](deploy/helm/) · [systemd](deploy/VPS-LOOPBACK.md) |

**Beta 30** · [Пакеты и SHA-256](https://github.com/tinelese/wivre/releases/tag/v1.0.0-beta30) · [История изменений](CHANGELOG.md) · [Объём проверок](WIVRE-STATUS.md)

[Перенос каналов из AxonHub](plugins/migration/axonhub-channels/README.md) · [Открытые плагины и руководства для разработчиков](https://github.com/tinelese/wivre-plugins/blob/main/README.ru-RU.md)

Чтобы читать руководство без интернета, полностью распакуйте архив `wivre-manual-1.0.0-beta30.zip` и откройте `index.html`.

> **Перед установкой.** Руководство относится к версии `v1.0.0-beta30`. Сверьте загруженные файлы с `SHA256SUMS` из того же выпуска. Пакеты для компьютера и CLI не имеют официальной подписи издателя. Приложение для macOS не прошло процедуру нотаризации Apple. В Android используется отладочный сертификат и отдельный профиль для каждой бета-версии.

> **Перед обновлением [создайте резервную копию приложения и данных](docs/ru/operations.md).** При открытии базы данных предыдущей версии Wivre её формат может обновиться. Для новой установки используйте пустой профиль. Wivre не открывает базы данных AxonHub.

## Запуск локального шлюза

Выберите один из трёх вариантов. Все они используют порт 8090. После запуска откройте <http://127.0.0.1:8090/> и создайте учётную запись владельца, прежде чем предоставлять доступ другим пользователям. Приложения для компьютера и Android по умолчанию используют адрес `127.0.0.1:18090` на своём устройстве.

### Docker Compose

Сохраните [compose.yaml](deploy/compose.yaml) в отдельном каталоге. Установите Docker и Compose v2, затем из этого каталога запустите шлюз и проверьте его состояние.

```sh
docker compose up -d --wait
docker compose exec wivre wivre doctor --json
```

До создания учётной записи владельца поле `isInitialized` может иметь значение `false` и при исправной работе шлюза.

Данные SQLite хранятся в томе `wivre_data`. Сохраняйте имя проекта Compose и разрешайте запись в базу только одному экземпляру шлюза. Команда `docker compose down` останавливает службу и сохраняет том.

[Образ в GHCR](https://github.com/tinelese/wivre/pkgs/container/wivre) поддерживает `linux/amd64` и `linux/arm64`. Для [установки без доступа к сети](docs/ru/deploy.md#установка-без-доступа-к-сети) используйте архив контейнера и файл Compose из одного выпуска.

### Docker CLI

Чтобы запустить Wivre без Compose, выполните вместо предыдущих команд следующие. Docker сохранит базу данных в отдельном томе `wivre_standalone`. Для остановки контейнера выполните `docker stop wivre`, для повторного запуска — `docker start wivre`.

```sh
docker run -d --name wivre --restart unless-stopped \
  -p 127.0.0.1:8090:8090 -v wivre_standalone:/data \
  -e WIVRE_SERVER_HOST=0.0.0.0 -e WIVRE_SERVER_PORT=8090 \
  -e WIVRE_DB_DIALECT=sqlite3 \
  -e 'WIVRE_DB_DSN=file:/data/wivre.db?cache=shared&_fk=1&_pragma=journal_mode(WAL)' \
  ghcr.io/tinelese/wivre:1.0.0-beta30
docker inspect -f '{{.State.Health.Status}}' wivre
```

Если отображается `starting`, немного подождите и повторите последнюю команду. Когда появится `healthy`, проверьте шлюз командой `docker exec wivre wivre doctor --json`.

### Командная строка

Распакуйте [архив CLI](https://github.com/tinelese/wivre/releases) для своей платформы. Добавьте каталог с `wivre` в `PATH`, создайте каталог, доступный только вам, и выполните в нём команды ниже.

```sh
wivre init
wivre config validate
wivre serve
```

При следующем запуске выполните `wivre serve` в том же каталоге. Если шлюз уже работает, пропустите инициализацию и укажите в `WIVRE_URL` его корневой URL без `/v1`. Для удалённого подключения используйте HTTPS.

## Подключение провайдера и создание ключа

В разделе **Поставщики** добавьте учётную запись и выберите способ аутентификации, который поддерживает провайдер. Укажите доступную для этой записи модель, сохраните канал и включите его.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/showcase-ru-channels-dark.png">
    <img src="docs/assets/showcase-ru-channels-light.png" alt="Настройки провайдеров и каналов Wivre для подключения учётной записи и выбора моделей." width="100%">
  </picture>
</p>

<p align="center">
  Канал связывает учётную запись у провайдера с доступными ей моделями. Храните данные для доступа к провайдеру только в канале.<br>
  Четыре зелёные галочки означают, что тестовый провайдер прошёл обе проверки поиска, а также проверки генерации и редактирования изображений.<br>
  <a href="docs/assets/showcase-ru-channels-light.png">Оригинал · Светлая тема</a> · <a href="docs/assets/showcase-ru-channels-dark.png">Оригинал · Тёмная тема</a>
</p>

Перейдите в нужный проект. В разделе **Ключи API** создайте отдельный ключ проекта для каждого клиента. Передавайте каждому клиенту только его собственный ключ.

## Первый запрос

Если шлюз работает в Docker, сначала установите CLI на хосте. В другом терминале [безопасно задайте ключ проекта в переменной `WIVRE_API_KEY`](docs/ru/clients.md). Выполняйте команды по одной. В списке `wivre models` выберите модель с поддержкой Chat Completions. Подставьте её точный идентификатор вместо `MODEL_ID` и введите короткий запрос, когда появится приглашение.

> **Заранее проверьте тарифы провайдера.** Плата может взиматься как за тесты, так и за обычные запросы.

```sh
wivre models
wivre ask --model MODEL_ID
wivre usage --json
```

На странице обзора откройте **Подключить клиент** и скопируйте настройки. Если шлюз доступен по адресу с префиксом пути, сохраните этот префикс в URL. [Примеры настройки клиентов](docs/ru/clients.md).

| Клиент | Базовый URL локального шлюза |
|---|---|
| Wivre CLI · Claude Code | `http://127.0.0.1:8090` |
| Codex · OpenAI SDK · Cursor | `http://127.0.0.1:8090/v1` |
| Gemini REST | `http://127.0.0.1:8090/v1beta` |

## Как отследить запрос и проверить расход

Откройте запрос в разделе **Запросы**, чтобы увидеть, какие каналы пробовал Wivre, сколько времени заняла каждая попытка и какой ответ сохранился. В разделе **Расход шлюза** выберите тот же проект и период и сопоставьте запросы с записями о расходе.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/showcase-ru-usage-dark.png">
    <img src="docs/assets/showcase-ru-usage-light.png" alt="Расход шлюза по трём запросам. Два запроса завершились успешно, в двух записях учтено 120 токенов." width="100%">
  </picture>
</p>

<p align="center">
  Данные о расходе поступили только по двум успешным запросам. На каждый пришлось по 60 токенов, всего 120 токенов.<br>
  <a href="docs/assets/showcase-ru-usage-light.png">Оригинал · Светлая тема</a> · <a href="docs/assets/showcase-ru-usage-dark.png">Оригинал · Тёмная тема</a>
</p>

`wivre usage --json` показывает итоговые значения за всё время для текущего ключа. Поле `request_count` содержит число записей о расходе. Если цена не указана, стоимость остаётся неизвестной. Если цена есть лишь у части записей, отображается сумма только по ним. [Как Wivre учитывает запросы и расходы](docs/ru/gateway.md).

## Руководства и справочные материалы

| Задача | Материалы |
|---|---|
| Управление шлюзом | [Маршрутизация и цены](docs/ru/gateway.md) · [Хранение данных](STORAGE.md) · [Восстановление](RECOVERY.md) |
| Расширение функций провайдера | [Первый пакет](docs/ru/extensions.md) · [Квоты провайдера](docs/ru/quota.md) · [Обработчики и страницы](docs/ru/sdk.md) · [Подпись и публикация](docs/ru/publishing.md) |
| Подключение клиента | [Маршруты API](docs/ru/reference.md) · [Подробные руководства на английском](docs/en/advanced.md) |
| Участие в разработке | [Работа с исходным кодом](docs/ru/development.md) · [Сборка](BUILDING.md) · [Android](android/README.md) · [Сообщить о проблеме](https://github.com/tinelese/wivre/issues/new/choose) · [Конфиденциально сообщить о проблеме безопасности](SECURITY.md) |

## Star History

<p align="center">На сайте <a href="https://www.star-history.com/?repos=tinelese%2Fwivre&amp;type=date&amp;legend=top-left">Star History</a> можно посмотреть, как менялось число звёзд Wivre на GitHub.</p>

<!-- live-chart -->
<p align="center">
  <a href="https://www.star-history.com/?repos=tinelese%2Fwivre&amp;type=date&amp;legend=top-left">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/chart?repos=tinelese/wivre&amp;type=date&amp;theme=dark&amp;legend=top-left">
      <img src="https://api.star-history.com/chart?repos=tinelese/wivre&amp;type=date&amp;legend=top-left" alt="Изменение числа звёзд Wivre на GitHub по датам." width="560">
    </picture>
  </a>
</p>
<!-- /live-chart -->

## Благодарности и лицензии

Wivre разрабатывается и поддерживается независимо на основе [зафиксированной версии исходного кода AxonHub](MODIFICATIONS.md). Сведения об авторах и лицензиях компонентов приведены в [NOTICE](NOTICE). См. также [основную лицензию](LICENSE), [лицензию модуля LLM](llm/LICENSE) и [уведомления о сторонних компонентах интерфейса](frontend/THIRD-PARTY-NOTICES.md).
