#!/usr/bin/env bash
# Render every supported storage profile on a hosted runner without a live cluster.
set -euo pipefail
[[ "$GITHUB_ACTIONS" == true && "$RUNNER_ENVIRONMENT" == github-hosted ]]
chart=deploy/helm
out="$RUNNER_TEMP/helm"
mkdir -p "$out"
helm version --short
for variant in bundled production sqlite; do
    options=()
    if [[ $variant != bundled ]]; then options=(-f "$chart/values-$variant.yaml"); fi
    helm lint --strict "$chart" "${options[@]}"
    helm template example "$chart" "${options[@]}" > "$out/$variant.yaml"
    grep -Fq "ghcr.io/tinelese/wivre:$(python3 -B scripts/wivre/acceptance/deployment_version.py)" "$out/$variant.yaml"
    grep -Fq 'readOnlyRootFilesystem: true' "$out/$variant.yaml"
    grep -Fq 'mountPath: /data' "$out/$variant.yaml"
    if grep -Eq 'CHANGE_ME|your_db_password|wivre_password|:latest|image: "?tinelese/' "$out/$variant.yaml"; then exit 1; fi
done
grep -Fq 'example-wivre-postgresql:5432' "$out/bundled.yaml"
grep -Fq 'key: password' "$out/bundled.yaml"
grep -Fq 'key: dsn' "$out/production.yaml"
grep -Fq 'strategy:' "$out/sqlite.yaml"
grep -Fq 'type: Recreate' "$out/sqlite.yaml"
grep -Fq 'kind: PersistentVolumeClaim' "$out/sqlite.yaml"
digest="sha256:$(printf '%064d' 0)"
helm template example "$chart" -f "$chart/values-production.yaml" --set-string wivre.image.digest="$digest" > "$out/pinned.yaml"
grep -Fq "ghcr.io/tinelese/wivre@$digest" "$out/pinned.yaml"
if helm template example "$chart" -f "$chart/values-sqlite.yaml" --set wivre.replicaCount=2 >/dev/null 2>&1; then
    echo "::error::SQLite should reject multiple writer pods"
    exit 1
fi
echo 'PASS Helm bundled PostgreSQL, external DSN Secret, pinned digest, single SQLite writer'
