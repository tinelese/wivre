#!/usr/bin/env bash
# Build reproducible public files, never a publisher key. The actual signature is made offline.
set -euo pipefail
tool="$RUNNER_TEMP/wivre-plugin"
work=$(mktemp -d "$RUNNER_TEMP/extension-build.XXXXXXXX")
trap 'rm -rf -- "$work"' EXIT
dest="$RUNNER_TEMP/extension-delivery"
mkdir -p "$dest"
for folder in plugins/catalog/*/; do
    name=$(jq -er '.id+"-"+.version+".wivplug"' "$folder/manifest.json")
    "$tool" pack "$folder" "$work/$name"
    "$tool" verify "$work/$name" "$(sha256sum "$work/$name" | cut -d' ' -f1)"
done
"$tool" keygen "$work/disposable"
"$tool" publish "$work/preview" https://raw.githubusercontent.com/tinelese/wivre-plugins/main/packages \
    "$work/disposable/registry.key" "$work"/*.wivplug
cp "$work/preview/"*.wivplug "$work/preview/registry.json" "$dest/"
(cd "$dest" && sha256sum registry.json *.wivplug > SHA256SUMS)
