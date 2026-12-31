#!/usr/bin/env bash
# Reproduce a signed-out installation on disposable Linux hosts. Read-only GitHub access.
set -euo pipefail
[[ $RUNNER_ENVIRONMENT == github-hosted && $GITHUB_REPOSITORY_ID == 1512096884 && $EUID != 0 ]]
[[ $MODE == downloads || $MODE == registry ]]
[[ -z "${GITHUB_TOKEN:-}${GH_TOKEN:-}" ]]
root=$PWD
version=$(python3 -B scripts/wivre/acceptance/wivre_version.py)
tag=v$version
image=ghcr.io/tinelese/wivre
scratch=$(mktemp -d "$RUNNER_TEMP/consumer.XXXXXXXX")
cd "$scratch"
export DOCKER_CONFIG="$scratch/docker" COMPOSE_PROJECT_NAME="delivery-$GITHUB_RUN_ID"
mkdir -m 700 "$DOCKER_CONFIG"
arch=$(docker version -f '{{.Server.Arch}}')
[[ $arch == amd64 || $arch == arm64 ]]
url="https://github.com/tinelese/wivre/releases/download/$tag"
api=https://api.github.com/repos/tinelese/wivre
fetch() {
    curl -qfsSL --proto '=https' --proto-redir '=https' --max-time 300 --retry 3 --output "$2" "$1"
}
fetch "$api/releases/tags/$tag" metadata.json
fetch "$url/SHA256SUMS" SHA256SUMS
fetch "$url/provenance.json" provenance.json
python3 -B "$root/scripts/wivre/acceptance/public-files.py" "$arch" "$MODE"
while IFS= read -r name; do
    echo "Downloading $name"
    fetch "$url/$name" "$name"
done < selected.txt
sha256sum --check --strict expected.txt
cmp compose.yaml "$root/deploy/compose.yaml"
pin=$(jq -er .index provenance.json)
if [[ $MODE == downloads ]]; then
    docker image load -i "wivre-container-$version-linux-$arch.tar.gz"
    export WIVRE_HOME="$scratch/profile" WIVRE_BIN_DIR="$scratch/bin" WIVRE_ARTIFACT_DIR="$scratch"
    bash "$root/deploy/install.sh" --beta
    "$WIVRE_BIN_DIR/wivre" build-info --json |
        jq -e --arg sha "$GITHUB_SHA" --arg v "$tag" --arg platform "linux/$arch" \
        '.version==$v and .commit==$sha and .platform==$platform'
    "$WIVRE_BIN_DIR/wivre" version --check --json |
        jq -e --arg v "$tag" '.current_version==$v and .latest_version==$v and .has_update==false and
            .release_url==("https://github.com/tinelese/wivre/releases/tag/"+$v)'
    "$WIVRE_BIN_DIR/wivre" version --check --stable --json |
        jq -e --arg v "$tag" '.current_version==$v and .latest_version!=$v and (.latest_version | contains("beta") | not)'
else
    docker pull "$image:$version"
    docker pull "$image@$pin"
    [[ $(docker buildx imagetools inspect "$image:$version" | awk '/^Digest:/ {print $2}') == "$pin" ]]
    [[ $(docker image inspect -f '{{.Id}}' "$image:$version") == "$(docker image inspect -f '{{.Id}}' "$image@$pin")" ]]
    export WIVRE_IMAGE="$image@$pin"
fi
docker run --rm --pull never --read-only --network none "$image:$version" build-info --json |
    jq -e --arg sha "$GITHUB_SHA" --arg v "$tag" --arg platform "linux/$arch" \
      '.version==$v and .commit==$sha and .platform==$platform'
trap 'docker compose down -v --remove-orphans' EXIT
docker compose up -d --pull never --wait --wait-timeout 120
[[ $(docker compose port wivre 8090) == 127.0.0.1:8090 ]]
docker compose exec -T wivre wivre doctor --json | jq -e '.isInitialized==false'
if [[ $MODE == downloads ]]; then
    python3 -B - "$tag" <<'PY'
import json, secrets, sys, urllib.request


def post(route, data, user=None):
    headers = {"Content-Type": "application/json"}
    if user:
        headers["Authorization"] = "Bearer " + user
    req = urllib.request.Request("http://127.0.0.1:8090/admin/" + route, json.dumps(data).encode(), headers)
    with urllib.request.urlopen(req, timeout=15) as response:
        return json.load(response)


email, password = "test@example.org", secrets.token_hex(18)
post("system/initialize", {"ownerEmail": email, "ownerPassword": password, "brandName": "Wivre",
                           "ownerFirstName": "Install", "ownerLastName": "Check", "preferLanguage": "en"})
owner = post("auth/signin", {"email": email, "password": password})["token"]
query = "query {checkForUpdate(includeBeta:true) {currentVersion latestVersion hasUpdate releaseUrl}}"
result = post("graphql", {"query": query}, owner)["data"]["checkForUpdate"]
tag = sys.argv[1]
assert result == dict(currentVersion=tag, latestVersion=tag, hasUpdate=False,
                      releaseUrl="https://github.com/tinelese/wivre/releases/tag/" + tag)
print("Settings update check", result)
PY
    docker compose exec -T wivre wivre doctor --json | jq -e '.isInitialized==true'
fi
echo "PASS $MODE $arch $tag $pin" | tee -a "$GITHUB_STEP_SUMMARY"
