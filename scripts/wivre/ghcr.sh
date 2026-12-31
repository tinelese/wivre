#!/usr/bin/env bash
# Only signed-in owner dispatches in the official repository have a publishing job.
set -euo pipefail
[[ $GITHUB_REPOSITORY == tinelese/wivre && $GITHUB_REPOSITORY_ID == 1512096884 ]]
[[ $GITHUB_ACTOR_ID == 345235920 && $GITHUB_TRIGGERING_ACTOR == tinelese ]]
[[ $GITHUB_EVENT_NAME == workflow_dispatch && $GITHUB_REF == refs/heads/main ]]
[[ $RUNNER_ENVIRONMENT == github-hosted && $REGISTRY_IMAGE == ghcr.io/tinelese/wivre ]]
[[ $EXPECTED_VISIBILITY == private || $EXPECTED_VISIBILITY == public ]]
root="$RUNNER_TEMP/wivre-ghcr"
mkdir -p "$root"
target="$REGISTRY_IMAGE:$VERSION"
candidate="$REGISTRY_IMAGE:review-$GITHUB_RUN_ID-$GITHUB_RUN_ATTEMPT"
package() {
    local path="$root/package.json"
    if ! gh api users/tinelese/packages/container/wivre > "$path" 2>"$root/error"; then
        if [[ $1 == before ]] && grep -q 'HTTP 404' "$root/error" && [[ $EXPECTED_VISIBILITY == private ]]; then
            echo 'First upload must create a private package.'
            return
        fi
        echo '::error::Cannot verify the package owner and visibility.'
        return 1
    fi
    # Some API versions omit fields from a package response. Keep the
    # diagnostic small and never dump the API payload or runner configuration.
    jq -c '{id,name,package_type,visibility,owner_id:.owner.id,repository_id:.repository.id,
            version_count,owner_type:(.owner|type),repository_type:(.repository|type)}' "$path"
    jq -e --arg visibility "$EXPECTED_VISIBILITY" '
        .owner.id == 345235920 and .name == "wivre" and .package_type == "container" and
        .visibility == $visibility and .repository.id == 1512096884' "$path" >/dev/null ||
        {
            gh api 'users/tinelese/packages?package_type=container&per_page=100' --jq '
                .[] | select(.name=="wivre") |
                {id,name,package_type,visibility,owner_id:.owner.id,repository_id:.repository.id,version_count}' || :
            echo '::error::Unexpected package identity, repository or visibility.'
            return 1
        }
    echo "Confirmed $EXPECTED_VISIBILITY GHCR package linked to tinelese/wivre."
}

login() {
    export DOCKER_CONFIG="$root/docker"
    mkdir -m 700 "$DOCKER_CONFIG"
    trap 'docker logout ghcr.io >/dev/null 2>&1 || true' EXIT
    printf '%s' "$GH_TOKEN" | docker login ghcr.io -u "$GITHUB_ACTOR" --password-stdin
}
inspect_digest() {
    docker buildx imagetools inspect "$1" | awk '/^Digest:/ {print $2}'
}
check_digest() { [[ $1 =~ ^sha256:[a-f0-9]{64}$ ]]; }

case "$1" in
  check)
    package before
    ;;
  stage)
    [[ $ARCH == amd64 || $ARCH == arm64 ]]
    package before
    login
    verified="wivre-check:$GITHUB_RUN_ID-$GITHUB_RUN_ATTEMPT"
    ref="$REGISTRY_IMAGE:build-$GITHUB_RUN_ID-$GITHUB_RUN_ATTEMPT-$ARCH"
    docker tag "$verified" "$ref"
    docker push --platform "linux/$ARCH" "$ref"
    digest=$(inspect_digest "$ref")
    check_digest "$digest"
    docker buildx imagetools inspect --raw "$REGISTRY_IMAGE@$digest" |
        jq -e 'has("config") and has("layers")' >/dev/null
    package after
    printf '%s\n' "$digest" > "$RUNNER_TEMP/report/$ARCH.digest"
    ;;
  index)
    package after
    login
    amd=$(cat "$RUNNER_TEMP/manifests/amd64.digest")
    arm=$(cat "$RUNNER_TEMP/manifests/arm64.digest")
    check_digest "$amd"
    check_digest "$arm"
    [[ "$amd" != "$arm" ]]
    docker buildx imagetools create -t "$candidate" --metadata-file "$root/metadata.json" \
        "$REGISTRY_IMAGE@$amd" "$REGISTRY_IMAGE@$arm"
    digest=$(jq -er '."containerimage.descriptor".digest' "$root/metadata.json")
    check_digest "$digest"
    [[ $(inspect_digest "$candidate") == "$digest" ]]
    docker buildx imagetools inspect --raw "$REGISTRY_IMAGE@$digest" > "$root/manifest.json"
    jq -e --arg amd "$amd" --arg arm "$arm" '
        (.manifests|length) == 2 and
        ([.manifests[]|select(.platform.os=="linux")|{key:.platform.architecture,value:.digest}]|from_entries)
          == {"amd64":$amd,"arm64":$arm}' "$root/manifest.json" >/dev/null
    echo "digest=$digest" >> "$GITHUB_OUTPUT"
    ;;
  pull)
    check_digest "$DIGEST"
    login
    docker pull "$REGISTRY_IMAGE@$DIGEST"
    ;;
  promote)
    check_digest "$DIGEST"
    package after
    login
    if found=$(inspect_digest "$target" 2>"$root/lookup"); then
        [[ "$found" == "$DIGEST" ]] || { echo '::error::Refusing to replace a different release.'; exit 1; }
    else
        grep -Eiq 'not found|manifest unknown|name unknown' "$root/lookup" ||
            { echo '::error::Unable to verify the version tag.'; exit 1; }
        docker buildx imagetools create -t "$target" "$REGISTRY_IMAGE@$DIGEST"
    fi
    [[ $(inspect_digest "$target") == "$DIGEST" ]]
    package after
    jq -n --arg image "$target" --arg digest "$DIGEST" --arg sha "$GITHUB_SHA" \
      --arg visibility "$EXPECTED_VISIBILITY" \
      '{image:$image,digest:$digest,commit:$sha,visibility:$visibility}' > "$root/release.json"
    printf '### %s\n\n`%s@%s`\n' "$target" "$REGISTRY_IMAGE" "$DIGEST" >> "$GITHUB_STEP_SUMMARY"
    ;;
  *) exit 2 ;;
esac
