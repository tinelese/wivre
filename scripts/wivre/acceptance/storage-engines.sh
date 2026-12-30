#!/usr/bin/env bash
# Manual hosted check. The test never accepts an application DSN.
set -euo pipefail
[[ "$RUNNER_ENVIRONMENT" == github-hosted && "$GITHUB_ACTIONS" == true && $EUID != 0 ]]
export WIVRE_ENGINE_REPORT=$1
pg=
my=
cleanup() {
    if [[ -n "$pg" ]]; then docker container rm -fv "$pg" >/dev/null || true; fi
    if [[ -n "$my" ]]; then docker container rm -fv "$my" >/dev/null || true; fi
}
trap cleanup EXIT
export WIVRE_FIXTURE_PASS
WIVRE_FIXTURE_PASS=$(openssl rand -hex 16)
pg=$(docker run -d --publish 127.0.0.1::5432 --tmpfs /var/lib/postgresql/data \
    -e POSTGRES_DB=wivre_fixture -e POSTGRES_USER=wivre_test -e POSTGRES_PASSWORD="$WIVRE_FIXTURE_PASS" postgres:17-alpine)
my=$(docker run -d --publish 127.0.0.1::3306 --tmpfs /var/lib/mysql \
    -e MYSQL_DATABASE=wivre_fixture -e MYSQL_USER=wivre_test -e MYSQL_PASSWORD="$WIVRE_FIXTURE_PASS" -e MYSQL_RANDOM_ROOT_PASSWORD=yes mysql:8.4)
export WIVRE_TEST_POSTGRES WIVRE_TEST_MYSQL
WIVRE_TEST_POSTGRES=$(docker port "$pg" 5432/tcp)
WIVRE_TEST_MYSQL=$(docker port "$my" 3306/tcp)
go test -mod=readonly -count=1 -v -timeout 5m -run '^TestWivreStorageEngines$' ./scripts/wivre/acceptance/engines
go -C cmd/wivre-desktop test -mod=readonly -count=1 -v -timeout 2m -run '^TestWivreTrayStorageEngines$' .
for name in postgres mysql tray-engines; do
    test -s "$WIVRE_ENGINE_REPORT/$name.json"
done
