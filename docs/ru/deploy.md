**[Wivre](../../README.ru-RU.md)**  /  [Руководство по Wivre](index.md)  /  03

[English](../en/deploy.md) · [简体中文](../zh/deploy.md) · [日本語](../ja/deploy.md) · [한국어](../ko/deploy.md) · [Español](../es/deploy.md) · [繁體中文](../zh-TW/deploy.md) · [Français](../fr/deploy.md) · **Русский**

# Развёртывание в Docker и Kubernetes

Beta 29 — кандидат на выпуск. Для общедоступных загрузок, примеров Docker и команд установки сервера используется выпущенная версия Beta 28. Новые элементы управления требуют Beta 29.

Образы Wivre для `linux/amd64` и `linux/arm64` публикуются в [GitHub Container Registry](https://github.com/tinelese/wivre/pkgs/container/wivre). Для знакомства используйте тег версии. Для воспроизводимого развёртывания закрепите дайджест индекса платформ. Выпуск бета-версии не меняет тег `latest`.

## Быстрый запуск с SQLite

На машине с Docker и Compose v2 сохраните [compose.yaml](../../deploy/compose.yaml) в отдельном каталоге и выполните в нём команды ниже. В конфигурацию входят консоль, проверка работоспособности и именованный том для хранения данных.

```sh
docker compose up -d --wait
docker compose exec wivre wivre doctor --json
```

Откройте `http://127.0.0.1:8090/` на сервере и создайте владельца до открытия внешнего доступа. Для удалённого сервера сначала установите SSH-туннель. До завершения настройки `doctor` может сообщать `isInitialized: false`.

```sh
ssh -N -L 8090:127.0.0.1:8090 user@gateway.example.org
```

На хосте порт привязан к локальному интерфейсу. В контейнере Wivre слушает `0.0.0.0:8090`, работает от имени `65532:65532` и пишет данные в `/data`. Сохраните имя проекта Compose, чтобы том `wivre_data` остался прежним. Останавливайте сервис командой `docker compose down` с сохранением томов. В SQLite должен писать только один экземпляр.

## Docker CLI

Чтобы запустить Wivre без Compose, выполните вместо предыдущих команд следующие. Docker сохранит базу данных в отдельном томе `wivre_standalone`. Для остановки контейнера выполните `docker stop wivre`, для повторного запуска — `docker start wivre`.

```sh
docker run -d --name wivre --restart unless-stopped \
  -p 127.0.0.1:8090:8090 -v wivre_standalone:/data \
  -e WIVRE_SERVER_HOST=0.0.0.0 -e WIVRE_SERVER_PORT=8090 \
  -e WIVRE_DB_DIALECT=sqlite3 \
  -e 'WIVRE_DB_DSN=file:/data/wivre.db?cache=shared&_fk=1&_pragma=journal_mode(WAL)' \
  ghcr.io/tinelese/wivre:1.0.0-beta28
docker inspect -f '{{.State.Health.Status}}' wivre
```

Если отображается `starting`, немного подождите и повторите последнюю команду. Когда появится `healthy`, проверьте шлюз командой `docker exec wivre wivre doctor --json`.

## Установка без доступа к сети

Если на сервере нет доступа к GHCR, скачайте `compose.yaml`, `SHA256SUMS` и архив образа со [страницы одного и того же выпуска](https://github.com/tinelese/wivre/releases). Сверьте контрольные суммы архива и файла Compose перед переносом на сервер. Вместо `ARCH` подставьте `amd64` или `arm64` в зависимости от архитектуры хоста Docker. Для новой установки с SQLite выполните команды в каталоге с обоими файлами.

```sh
docker load -i wivre-container-1.0.0-beta28-linux-ARCH.tar.gz
docker compose up -d --pull never --wait
docker compose exec wivre wivre doctor --json
```

## PostgreSQL

Для PostgreSQL используйте [docker-compose.yml](../../docker-compose.yml) из корня репозитория. Положите рядом файл `config.yml`, доступный для чтения UID 65532. Для новой установки достаточно содержимого `{}`. Задайте `DB_PASSWORD` и `POSTGRES_IMAGE` в окружении службы или закрытом файле `.env`. Для новой установки подойдёт `postgres:17-alpine`.

```sh
docker compose -f docker-compose.yml up -d --wait
docker compose -f docker-compose.yml exec wivre wivre doctor --json
```

**Существующие тома PostgreSQL** · Сохраните имя проекта, `postgres_data`, учётные данные и основную версию PostgreSQL. Смена СУБД или основной версии требует отдельной миграции. Внешние медиафайлы и резервные копии храните вне контейнера.

## HTTPS и префикс пути

Для размещения по пути `/studio` задайте `WIVRE_SERVER_BASE_PATH=/studio` и сохраните префикс при проксировании. Проверьте `/studio/health` и `/studio/meta/wivre.json`. В [примере Nginx](../../deploy/nginx.conf) прокси находится в одной сети со службой `wivre`, сертификат и ключ подключены в `/etc/nginx/ssl`. Передавайте [заголовки перехода на WebSocket](https://nginx.org/en/docs/http/websocket.html) и отключите буферизацию SSE.

## Фиксация версии и обновление

```sh
docker buildx imagetools inspect ghcr.io/tinelese/wivre:1.0.0-beta28
```

В файле `.env` проекта Compose укажите `WIVRE_IMAGE=ghcr.io/tinelese/wivre@DIGEST`. Вместо `DIGEST` вставьте всё значение поля `Digest` верхнего уровня с одним префиксом `sha256:`. Создайте резервную копию, загрузите образ и пересоздайте шлюз в том же проекте Compose. Проверьте вход владельца, список моделей и один старый запрос. Сохраните прежний дайджест вместе со снимком до обновления. См. раздел «[Резервное копирование и восстановление](operations.md)».

```sh
docker compose pull wivre
docker compose up -d --wait wivre
docker compose exec wivre wivre doctor --json
```

## Kubernetes · Helm

По умолчанию [чарт Helm](../../deploy/helm) читает пароль PostgreSQL из ключа `password` объекта Secret `wivre-postgres`. Для внешней базы используйте [values-production.yaml](../../deploy/helm/values-production.yaml) и ключ `dsn` объекта Secret `wivre-db`. Для одного экземпляра SQLite с постоянным хранилищем выполните команду из корня репозитория. Проверьте класс хранилища, резервное копирование и настройки Ingress в своём кластере.

```sh
helm install wivre ./deploy/helm -f ./deploy/helm/values-sqlite.yaml --wait
kubectl port-forward svc/wivre 8090:8090
```

---

← [Командная строка](cli.md)　 · 　[Подключение клиента](clients.md) →
