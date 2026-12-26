#!/usr/bin/env bash
# A disposable Actions-only image. Do not log tokens or export a runtime profile.
set -euo pipefail
[[ "$RUNNER_ENVIRONMENT" == github-hosted && "$GITHUB_ACTIONS" == true && $EUID != 0 ]]
out=$1
scratch=$(mktemp -d "$RUNNER_TEMP/wivre-image.XXXXXXXX")
image="wivre-check:$GITHUB_RUN_ID-$GITHUB_RUN_ATTEMPT"
container=
cleanup() {
    if [[ -n "$container" ]]; then docker container rm -f "$container" >/dev/null || :; fi
    docker image rm "$image" >/dev/null 2>&1 || :
    rm -rf -- "$scratch"
}
trap cleanup EXIT
docker version --format '{{.Server.Version}}'
DB_PASSWORD=placeholder WIVRE_IMAGE="$image" POSTGRES_IMAGE=postgres:17-alpine docker compose config --quiet
docker build --progress=plain --tag "$image" .
mkdir -m 700 "$scratch/profile"
start() {
    container=$(docker run --detach --read-only --user "$(id -u):$(id -g)" --init \
        --cap-drop=ALL --security-opt=no-new-privileges --tmpfs /tmp:rw,nosuid,nodev \
        --mount "type=bind,source=$scratch/profile,target=/data" --workdir /data \
        -p 127.0.0.1::8090 -e WIVRE_SERVER_HOST=0.0.0.0 -e WIVRE_SERVER_PORT=8090 \
        -e WIVRE_DB_DIALECT=sqlite3 -e 'WIVRE_DB_DSN=file:/data/wivre.db?cache=shared&_fk=1&_pragma=journal_mode(WAL)' \
        "$image")
    local endpoint
    endpoint=$(docker port "$container" 8090/tcp)
    [[ "$endpoint" =~ ^127\.0\.0\.1:[0-9]+$ ]]
    for _ in {1..100}; do
        if curl --silent --fail --max-time 2 "http://$endpoint/health" >/dev/null; then break; fi
        if [[ $(docker inspect -f '{{.State.Running}}' "$container") != true ]]; then
            docker logs "$container" 2>&1 | grep -Ei 'error|permission|fatal|panic' | head -8 | cut -c1-200 || :
            echo 'Error: test container exited before readiness'
            return 1
        fi
        sleep 1
    done
    python3 - "$endpoint" "$scratch/$1" <<'PY'
import json, sys, uuid, urllib.request
from pathlib import Path

def get(path):
    with urllib.request.urlopen("http://" + sys.argv[1] + path, timeout=10) as response:
        assert response.status == 200
        return response.read(1024 * 1024)

get("/health")
assert json.loads(get("/admin/system/status"))
data = json.loads(get("/meta/wivre.json"))
assert data["product"] == "wivre" and data["managementProtocolVersion"] == 1
assert b"wivre" in get("/").lower() and b"<script" in get("/")
Path(sys.argv[2]).write_text(str(uuid.UUID(data["instanceId"])))
PY
    docker stop -t 30 "$container" >/dev/null
    docker container rm "$container" >/dev/null
    container=
    test -s "$scratch/profile/wivre.db"
}
start first
start second
cmp "$scratch/first" "$scratch/second"
mkdir -p "$out"
docker image inspect --format '{{.Size}}' "$image" | python3 -c 'import sys,json,os
print(json.dumps(dict(revision=os.environ["GITHUB_SHA"],imageBytes=int(sys.stdin.read()),composeValid=True,
    sqlite=True,readOnlyRoot=True,unprivileged=True,metadataVersion=1,embeddedWeb=True,
    health=True,recreatedWithSameIdentity=True),indent=2))' > "$out/container.json"
echo "PASS recreated container and retained the gateway profile on a separate volume"
