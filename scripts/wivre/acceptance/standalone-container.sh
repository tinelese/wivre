#!/usr/bin/env bash
# Exercise the documented direct Docker launch on the disposable CI runner.
set -euo pipefail
[[ "$RUNNER_ENVIRONMENT" == github-hosted && "$GITHUB_ACTIONS" == true && $EUID != 0 ]]
[[ "$GITHUB_REPOSITORY" == tinelese/wivre && "$GITHUB_RUN_ID" =~ ^[0-9]+$ ]]
image=$1
name="wivre-standalone-${GITHUB_RUN_ID}-${GITHUB_RUN_ATTEMPT}"
volume="${name}-data"
[[ -z $(docker ps -aq --filter "name=^/$name$") ]]
if docker volume inspect "$volume" >/dev/null 2>&1; then exit 1; fi
cid=
cleanup() {
    if [[ -n "$cid" ]]; then docker rm -f "$cid" >/dev/null 2>&1 || :; fi
    docker volume rm "$volume" >/dev/null 2>&1 || :
}
trap cleanup EXIT

start_container() {
    cid=$(docker run -d --name "$name" --restart unless-stopped \
      -p 127.0.0.1:8090:8090 -v "$volume:/data" \
      -e WIVRE_SERVER_HOST=0.0.0.0 -e WIVRE_SERVER_PORT=8090 \
      -e WIVRE_DB_DIALECT=sqlite3 \
      -e 'WIVRE_DB_DSN=file:/data/wivre.db?cache=shared&_fk=1&_pragma=journal_mode(WAL)' \
      "$image")
}

check_instance() {
    set -e
    local state
    for _ in {1..120}; do
        state=$(docker inspect -f '{{.State.Health.Status}}' "$cid")
        if [[ "$state" == healthy ]]; then break; fi
        if [[ "$state" != starting ]]; then return 1; fi
        sleep 1
    done
    [[ "$state" == healthy ]]
    [[ $(docker port "$cid" 8090/tcp) == 127.0.0.1:8090 ]]
    [[ $(docker exec "$cid" id -u) == 65532 ]]
    docker exec "$cid" test -s /data/wivre.db
    docker exec "$cid" wivre doctor --json | jq -e '.isInitialized==false' >/dev/null
    curl --noproxy '*' --fail --silent --show-error --max-time 8 http://127.0.0.1:8090/meta/wivre.json |
        jq -er 'select(.product == "wivre") | .instanceId | select(length==36)'
}

start_container
first=$(check_instance)
[[ -n "$first" ]]
docker stop --timeout 35 "$cid" >/dev/null
docker start "$cid" >/dev/null
second=$(check_instance)
[[ "$second" == "$first" ]]
docker stop --timeout 35 "$cid" >/dev/null
docker rm "$cid" >/dev/null
cid=
start_container
third=$(check_instance)
[[ "$third" == "$first" ]]
echo 'PASS Docker CLI on loopback, first owner pending, same SQLite identity on restart and recreation'
