#!/usr/bin/env bash
# Export only the tested native image. Re-import it with no registry or host services.
set -euo pipefail
[[ "$RUNNER_ENVIRONMENT" == github-hosted && "$GITHUB_ACTIONS" == true && $EUID != 0 ]]
[[ "$GITHUB_REPOSITORY_ID" == 1512096884 && "$GITHUB_RUN_ID" =~ ^[0-9]+$ ]]
[[ "$REGISTRY_IMAGE" == ghcr.io/tinelese/wivre ]]
version=$(python3 -B scripts/wivre/acceptance/wivre_version.py)
[[ "$version" =~ ^1\.0\.0-beta[1-9][0-9]{0,2}$ ]]
arch=$(docker version -f '{{.Server.Arch}}')
[[ "$arch" == amd64 || "$arch" == arm64 ]]
source="wivre-check:$GITHUB_RUN_ID-$GITHUB_RUN_ATTEMPT"
if [[ -n "${DIGEST:-}" ]]; then
    [[ "$DIGEST" =~ ^sha256:[a-f0-9]{64}$ ]]
    source="$REGISTRY_IMAGE@$DIGEST"
fi
target="$REGISTRY_IMAGE:$version"
dir="$RUNNER_TEMP/portable"
mkdir -p "$dir"
file="wivre-container-$version-linux-$arch.tar.gz"
identity=$(docker image inspect -f '{{.Id}}' "$source")
[[ $(docker image inspect -f '{{index .Config.Labels "org.opencontainers.image.revision"}}' "$source") == "$GITHUB_SHA" ]]
docker image tag "$source" "$target"
docker image save --platform "linux/$arch" "$target" | gzip -n -2 > "$dir/$file"
docker image rm "$target"
if docker image inspect "$target" >/dev/null 2>&1; then exit 1; fi
docker image load -i "$dir/$file"
[[ $(docker image inspect -f '{{.Id}}' "$target") == "$identity" ]]
docker run --pull never --rm --read-only --network none "$target" build-info --json |
    jq -e --arg sha "$GITHUB_SHA" --arg v "v$version" --arg p "linux/$arch" \
      '.version==$v and .commit==$sha and .platform==$p' >/dev/null
(cd "$dir" && sha256sum "$file" > SHA256SUMS && sha256sum -c SHA256SUMS)
