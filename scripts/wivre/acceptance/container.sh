#!/usr/bin/env bash
# A disposable, hosted Compose project only. No host database or real credentials.
set -euo pipefail
[[ "$RUNNER_ENVIRONMENT" == github-hosted && "$GITHUB_ACTIONS" == true && $EUID != 0 ]]
[[ "$GITHUB_REPOSITORY" == tinelese/wivre && "$GITHUB_RUN_ID" =~ ^[0-9]+$ ]]
out=$1
mkdir -p "$out"
scratch=$(mktemp -d "$RUNNER_TEMP/wivre-image.XXXXXXXX")
image=${WIVRE_TEST_IMAGE:-wivre-check:$GITHUB_RUN_ID-$GITHUB_RUN_ATTEMPT}
version=$(cat internal/build/VERSION)
arch=$(docker version -f '{{.Server.Arch}}')
case "$arch" in amd64|arm64) ;; *) exit 1 ;; esac
project="wivrecheck$GITHUB_RUN_ID-$GITHUB_RUN_ATTEMPT-$arch"
compose() { docker compose --project-directory "$scratch" -p "$project-$dialect" -f "$scratch/$dialect.yml" "$@"; }
proxy=
cleanup() {
    if [[ -n $proxy ]]; then docker rm -f "$proxy" >/dev/null 2>&1 || :; fi
    if [[ -n ${dialect:-} ]]; then compose down -v --remove-orphans >/dev/null 2>&1 || :; fi
    rm -rf -- "$scratch"
}
trap cleanup EXIT
docker compose version
if [[ -z ${WIVRE_TEST_IMAGE:-} ]]; then
    docker build --provenance=false --progress=plain --tag "$image" \
      --build-arg "REVISION=$GITHUB_SHA" --build-arg "VERSION=$version" \
      --build-arg "BUILD_TIME=$(git log -1 --format=%cI)" .
fi
[[ $(docker image inspect --format '{{.Architecture}}' "$image") == "$arch" ]]
[[ $(docker image inspect --format '{{.Config.User}}' "$image") == 65532:65532 ]]
[[ $(docker image inspect --format '{{.Config.WorkingDir}}' "$image") == /data ]]
[[ $(docker image inspect -f '{{index .Config.Labels "org.opencontainers.image.source"}}' "$image") == "https://github.com/tinelese/wivre" ]]
[[ $(docker image inspect -f '{{index .Config.Labels "org.opencontainers.image.revision"}}' "$image") == "$GITHUB_SHA" ]]
docker run --rm --read-only --network none "$image" build-info --json |
    jq -e --arg sha "$GITHUB_SHA" --arg v "$version" --arg p "linux/$arch" \
    '.version==$v and .commit==$sha and .platform==$p' >/dev/null

bash scripts/wivre/acceptance/standalone-container.sh "$image"

cp deploy/compose.yaml "$scratch/sqlite.yml"
cp docker-compose.yml "$scratch/postgres.yml"
printf 'server:\n  host: 127.0.0.1\n  name: wivre-compose\n  base_path: /gateway\n' > "$scratch/config.yml"
chmod 644 "$scratch/config.yml"
export WIVRE_IMAGE="$image" POSTGRES_IMAGE=postgres:17-alpine WIVRE_HOST_PORT=18091
DB_PASSWORD="$(openssl rand -hex 20)/?#%"
export DB_PASSWORD
for dialect in sqlite postgres; do
    unset WIVRE_SETUP_CODE
    if [[ $dialect == postgres ]]; then
        WIVRE_SETUP_CODE=$(openssl rand -base64 32)
        export WIVRE_SETUP_CODE
    fi
    for step in first reopen; do
        export WIVRE_SERVER_BASE_PATH="" EXPECTED_BASE_PATH=""
        if [[ $dialect == postgres ]]; then export EXPECTED_BASE_PATH=/gateway; fi
        if [[ $step == reopen ]]; then export WIVRE_SERVER_BASE_PATH=/studio EXPECTED_BASE_PATH=/studio; fi
        compose config --quiet
        echo "Checking $dialect $step"
        if ! compose up --wait --wait-timeout 120 --quiet-pull; then
            compose ps -a --format '{{.Service}} {{.State}} {{.Health}}' || :
            compose logs --no-color wivre 2>&1 | grep -Eio 'permission denied|read-only file system|no such file or directory|connection refused|unsupported database|not initialized|unable to open database|address already in use|unknown driver|failed to read config file|failed to start server|panic:' | sort -u || :
            echo "Error: $dialect service readiness failed during $step"
            exit 1
        fi
        endpoint=$(compose port wivre 8090)
        [[ "$endpoint" == 127.0.0.1:"$WIVRE_HOST_PORT" ]]
        id=$(compose ps -q wivre)
        [[ $(docker inspect -f '{{.HostConfig.ReadonlyRootfs}}' "$id") == true ]]
        [[ $(docker exec "$id" id -u) == 65532 ]]
        docker exec "$id" wivre status --json | jq -e '.status=="healthy"' >/dev/null
        if [[ $dialect == sqlite ]]; then
            docker exec "$id" test -s /data/wivre.db
        else
            [[ $(docker exec "$id" wivre config get server.name) == wivre-compose ]]
            [[ $(docker exec "$id" wivre config get db.dialect) == postgres ]]
            docker exec "$id" test ! -e /data/wivre.db
        fi
        python3 - "$endpoint" "$scratch/$dialect" "$step" "$version" <<'PY'
import json, os, secrets, sys, uuid, urllib.request, urllib.parse, urllib.error
from html.parser import HTMLParser
from pathlib import Path

def request(path, body=None, raw=False):
    req = urllib.request.Request("http://" + sys.argv[1] + os.environ["EXPECTED_BASE_PATH"] + path,
         json.dumps(body).encode() if body else None, {"Content-Type": "application/json"} if body else {})
    with urllib.request.urlopen(req, timeout=10) as res:
        assert res.status == 200
        content = res.read(1024 * 1024)
        return content if raw else json.loads(content)

file = Path(sys.argv[2])
first = sys.argv[3] == "first"
data = request("/meta/wivre.json")
assert data["product"] == "wivre" and data["managementProtocolVersion"] == 1
instance = str(uuid.UUID(data["instanceId"]))
assert data["version"] == sys.argv[4] and request("/health")["status"] == "healthy"
page = request("/",raw=True)
assert b"wivre" in page.lower() and b"<script" in page
class Modules(HTMLParser):
    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag=="script" and attrs.get("type")=="module" and attrs.get("src"):
            entries.append(attrs["src"])

entries = []
Modules().feed(page.decode())
assert entries
prefix = os.environ["EXPECTED_BASE_PATH"]
path = urllib.parse.urljoin(prefix + "/", entries[0])
assert path.startswith(prefix + "/assets/"), "module is outside the gateway mount path"
asset = request(path[len(prefix):],raw=True)
assert len(asset) > 1000 and b"<html" not in asset[:300].lower()
status = request("/admin/system/status")
assert bool(status["isInitialized"]) == (not first)
setup = os.environ.get("WIVRE_SETUP_CODE")
assert bool(status.get("setupCodeRequired")) == bool(first and setup)
email="compose@example.org"
if first:
    password = secrets.token_hex(18)
    owner = {"ownerEmail": email, "ownerPassword": password, "ownerFirstName": "Wivre",
             "ownerLastName": "QA", "brandName": "Wivre", "preferLanguage": "en"}
    if setup:
        assert setup not in json.dumps(status)
        try:
            request("/admin/system/initialize", owner)
        except urllib.error.HTTPError as err:
            assert err.code == 403 and setup.encode() not in err.read()
        else:
            raise AssertionError("Expected the configured first-owner guard")
        assert not request("/admin/system/status")["isInitialized"]
        owner["setupCode"] = setup
    result = request("/admin/system/initialize", owner)
    assert result["success"] and not request("/admin/system/status").get("setupCodeRequired")
    file.write_text(json.dumps([password,instance]))
else:
    password,expected = json.loads(file.read_text())
    assert instance == expected
login=request("/admin/auth/signin", {"email": email, "password": password})
assert login.get("token") or login.get("data",{}).get("token")
PY
        docker exec "$id" wivre doctor --json | jq -e '.isInitialized == true' >/dev/null
        if [[ $dialect == sqlite && $step == reopen ]]; then
            # Exercise the documented TLS proxy on the same network as the gateway.
            mkdir -m 700 "$scratch/ssl"
            openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj '/CN=localhost' \
                -addext 'subjectAltName=IP:127.0.0.1' -keyout "$scratch/ssl/key.pem" \
                -out "$scratch/ssl/cert.pem" >/dev/null 2>&1
            proxy=$(docker run --detach --network "$project-${dialect}_default" \
                -v "$PWD/deploy/nginx.conf:/etc/nginx/nginx.conf:ro" -v "$scratch/ssl:/etc/nginx/ssl:ro" \
                -p 127.0.0.1:18093:443 nginx:stable-alpine)
            # A mapped port can accept TCP before nginx has installed the TLS context.
            if ! curl --fail --silent --show-error --retry 10 --retry-delay 1 --retry-all-errors \
                --connect-timeout 2 --max-time 5 --output "$scratch/proxy.json" \
                --cacert "$scratch/ssl/cert.pem" "https://127.0.0.1:18093/studio/meta/wivre.json"; then
                docker logs "$proxy" 2>&1 | grep -E '\[emerg\]|\[crit\]|[Ff]ailed|[Ee]rror' | head -5 || :
                echo 'Error: TLS proxy did not become ready'
                exit 1
            fi
            jq -e '.product=="wivre" and .managementProtocolVersion==1' "$scratch/proxy.json" >/dev/null
            docker rm -f "$proxy" >/dev/null
            proxy=
            echo 'PASS TLS proxy with a prefixed metadata endpoint'
        fi
        compose down --timeout 35
    done
    compose down -v
    echo "PASS $dialect owner and instance identity after a clean recreation"
done
docker image inspect --format '{{.Size}}' "$image" | python3 -c 'import sys,json,os
print(json.dumps(dict(revision=os.environ["GITHUB_SHA"],imageBytes=int(sys.stdin.read()),platform=sys.argv[1],
    dockerCLI=True,composeValid=True,sqlite=True,postgres=True,readOnlyRoot=True,unprivileged=True,metadataVersion=1,embeddedWeb=True,
    health=True,basePath=True,envOverridesFile=True,embeddedScript=True,proxyMetadata=True,ownerLoginAfterRecreation=True,recreatedWithSameIdentity=True),indent=2))' "linux/$arch" > "$out/container.json"
