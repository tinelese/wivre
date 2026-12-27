#!/usr/bin/env bash
# Manual Actions jobs on a hosted or dedicated runner. Keep output outside the checkout.
set -euo pipefail
[[ $EUID != 0 && "$GITHUB_ACTIONS" == true && "$GITHUB_REPOSITORY" == tinelese/wivre-recovery ]]
[[ "$GITHUB_REF" == refs/heads/main && "$GITHUB_RUN_ID" =~ ^[0-9]+$ ]]
umask 077
[[ "$GITHUB_EVENT_NAME" == workflow_dispatch && "$GITHUB_ACTOR" == tinelese ]]
if [[ "${RUNNER_ENVIRONMENT:-}" == github-hosted ]]; then
    tools="$RUNNER_TEMP/wivre-tools"
else
    tools=/usr/local/share/wivre-ci
    export JAVA_HOME="$tools/java27" ANDROID_HOME="$tools/android-sdk"
fi
export PATH="$tools/go/bin:$tools/node/bin:$tools/js/node_modules/.bin:$tools:${JAVA_HOME:-}/bin:${ANDROID_HOME:-}/build-tools/37.0.0:$PATH"
export WIVRE_AXE_SOURCE="$tools/js/node_modules/axe-core/axe.min.js"
export TMPDIR="$HOME/tmp" GOTMPDIR="$HOME/tmp" GRADLE_USER_HOME="$HOME/.gradle"
export JAVA_TOOL_OPTIONS="-Dfile.encoding=UTF-8"
export WIVRE_TEST_DISPLAY=isolated
export NODE_COMPILE_CACHE="$HOME/.cache/wivre-node"
export CI=true
OUT="$HOME/output/$GITHUB_RUN_ID"
mkdir -p "$OUT/logs" "$TMPDIR"
git rev-parse HEAD > "$OUT/head"
[[ $(cat "$OUT/head") == "$GITHUB_SHA" ]]
: > "$OUT/results.tsv"
phase=$1
echo "Checking $phase at $GITHUB_SHA"
failed=0
check() {
    local label=$1 rc=0 start=$SECONDS
    shift
    echo "::group::$label"
    "$@" > "$OUT/logs/$label.log" 2>&1 || rc=$?
    printf '%s\t%s\t%ss\n' "$label" "$rc" "$((SECONDS-start))" | tee -a "$OUT/results.tsv"
    if ((rc)); then
        failed=1
        case "$label" in
            mobile-library|android-build|android-tests|apk-layout)
                tail -35 "$OUT/logs/$label.log" | cut -c1-240 ;;
        esac
        if [[ ${RUNNER_ENVIRONMENT:-} == github-hosted ]]; then
            # Keep full logs and runtime data out of public workflow artifacts.
            grep -E '^(ERROR: |.*failed to solve:|^.*: failed to resolve|bwrap:|mount:|unshare:|setpriv:|Failed to |Cannot |.*[Aa]ssertionError|[[:space:]]*> Received status code |.*Error: |.*[.]go:[0-9]+:|FAIL[[:space:]]|--- FAIL:|# |[[:alnum:]_./-]+[.]go:[[:digit:]]+|.*error TS[0-9]+:|[A-Za-z]+Error:|[A-Za-z]+Exception:|[[:space:]]*File ".*", line [0-9]+|.*: error: |.*: fatal error: |go: |Error:|make:|No such file|Not found|Traceback|E: )' "$OUT/logs/$label.log" | head -45 | cut -c1-320 || :
        fi
        echo "::error::$label failed. Consult the job summary."
    else
        echo "Passed $label"
    fi
    echo "::endgroup::"
    return "$rc"
}
bindings() {
    go version
    mkdir -p internal/server/plugin/catalog
    if [[ ! -e internal/server/plugin/catalog/registry.json ]]; then
        touch internal/server/plugin/catalog/BUILDING
    fi
    check generate make generate || return 1
    git add -A -- internal/ent internal/server/gql go.mod go.sum
    git diff --binary --cached > "$OUT/bindings.patch"
    git diff --stat --cached | tail -20
}
plugin_tools() {
    if [[ ! -e internal/server/plugin/catalog/registry.json ]]; then
        mkdir -p internal/server/plugin/catalog
        touch internal/server/plugin/catalog/BUILDING
    fi
    check plugin-unit go test -mod=readonly -count=1 ./cmd/wivre-plugin || return 1
    check plugin-cli go build -mod=readonly -ldflags='-s -w' -o "$OUT/wivre-plugin" ./cmd/wivre-plugin || return 1
    (cd "$OUT" && sha256sum wivre-plugin > wivre-plugin.sha256)
    check pack-beta9 python3 -B scripts/wivre/acceptance/pack-beta9.py "$OUT/wivre-plugin" "$OUT/packages" || return 1
}
web_deps() {
    check web-deps pnpm --dir frontend install --frozen-lockfile
}
# The test publisher is disposable. Only the unsigned payload leaves this step.
catalog_candidate() (
    set -eu
    local scratch cli
    cli="$OUT/wivre-plugin"
    scratch=$(mktemp -d) || return 1
    trap 'rm -rf -- "$scratch"' EXIT
    "$cli" keygen "$scratch/test-publisher" || return 1
    "$cli" publish "$scratch/preview" https://raw.githubusercontent.com/tinelese/wivre-plugins/main \
        "$scratch/test-publisher/registry.key" "$OUT/packages/"*.axplugin || return 1
    (cd "$scratch/preview" && sha256sum -c "$GITHUB_WORKSPACE/scripts/wivre/acceptance/beta9-packages.sha256") || return 1
    cp "$scratch/preview/registry.json" "$OUT/unsigned.json"
)
# Reuse only the bundled static files, never node_modules or a signing key.
# Release and client verification always perform a fresh build.
web_cache_key() {
    {
        git rev-parse HEAD:frontend HEAD:scripts/pack-frontend.mjs HEAD:Makefile HEAD:scripts/wivre/ci.sh
        node --version
        pnpm --version
        uname -sm
        env | LC_ALL=C grep '^VITE_' | LC_ALL=C sort || :
    } | sha256sum | cut -d ' ' -f1
}
snapshot_web() {
    local folder=$1
    mkdir -m700 "$folder" || return 1
    tar -cf "$folder/packed.tar" frontend/dist/assets/wivre-notices.json internal/server/static/dist || return 1
    (cd "$folder" && sha256sum packed.tar > packed.sha256)
}
restore_web() {
    local folder=$1
    (cd "$folder" && sha256sum --status -c packed.sha256) || return 1
    tar -xf "$folder/packed.tar" --no-same-owner --no-same-permissions \
        frontend/dist/assets/wivre-notices.json internal/server/static/dist || return 1
    test -s internal/server/static/dist/index.html.gz || test -s internal/server/static/dist/index.html
}
pack_web() {
    local cache="$HOME/.cache/wivre-web"
    local folder
    folder="$cache/$(web_cache_key)"
    mkdir -p "$cache" || return 1
    if [[ $phase == integration || $phase == review || $phase == clients || $phase == web || $phase == candidate ]]; then
        web_deps || return 1
    fi
    if [[ $phase != web && $phase != clients && $phase != candidate && -s "$folder/packed.sha256" ]]; then
        check web-restore restore_web "$folder" || return 1
    else
        if [[ $phase != integration && $phase != review && $phase != clients && $phase != web && $phase != candidate ]]; then
            web_deps || return 1
        fi
        check web-build make build-frontend || return 1
        git diff --binary -- frontend > "$OUT/web.patch"
        if [[ ! -s "$OUT/web.patch" && ! -e "$folder" ]]; then
            check web-save snapshot_web "$folder" || return 1
        fi
    fi
    cp frontend/dist/assets/wivre-notices.json "$OUT/" || return 1
    check web-notices python3 -B scripts/wivre/acceptance/verify-web-notices.py "$OUT/wivre-notices.json" || :
}
web() {
    node -v
    pnpm -v
    check storage python3 -B -m unittest discover -s scripts/wivre -p 'test_*.py' -v || :
    check embed-tests node --test scripts/pack-frontend.test.mjs || :
    for script in scripts/wivre/*.mjs; do
        check "syntax-$(basename "$script")" node --check "$script" || :
    done
    pack_web || return 1
    check web-types pnpm --dir frontend exec tsc -b --pretty false || :
    check web-current "$tools/js/node_modules/.bin/tsc" -b frontend --force --pretty false || :
    check web-unit env TZ=America/New_York pnpm --dir frontend exec node --test 'src/**/*.test.mjs' || :
}
android() {
    local executable=./gradlew archive checksum
    archive=$(sed -n 's|^distributionUrl=.*/\(gradle-[0-9.]*-bin.zip\)$|\1|p' android/gradle/wrapper/gradle-wrapper.properties)
    checksum=$(sed -n 's/^distributionSha256Sum=//p' android/gradle/wrapper/gradle-wrapper.properties)
    if [[ -n "$archive" && -f "$tools/$archive" && "$checksum" =~ ^[0-9a-f]{64}$ ]]; then
        if ! printf '%s  %s\n' "$checksum" "$tools/$archive" | sha256sum -c -; then
            echo "::error::The supplied Gradle distribution does not match the wrapper"
            return 1
        fi
        unzip -q "$tools/$archive" -d "$OUT/gradle" || return 1
        executable="$OUT/gradle/${archive%-bin.zip}/bin/gradle"
    fi
    local gradle=("$executable" --no-daemon --console=plain)
    pushd android >/dev/null
    # Share one single-use daemon and SDK scan across the three Android targets.
    check android-build "${gradle[@]}" --continue :app:testDebugUnitTest :app:assembleDebug :app:assembleRelease || :
    check android-deps "${gradle[@]}" :app:dependencies --configuration releaseRuntimeClasspath || :
    mkdir -p "$OUT/android"
    local abi label apk device_abi=${WIVRE_DEVICE_ABI:-}
    local -a abis=(arm64-v8a x86_64 armeabi-v7a x86)
    if [[ -n "$device_abi" ]]; then
        if [[ "$device_abi" == legacy ]]; then
            abis=(x86 armeabi-v7a)
        else
            abis=("$device_abi")
        fi
    fi
    for abi in "${abis[@]}"; do
        apk="app-$abi-debug.apk"
        if [[ -s "app/build/outputs/apk/debug/$apk" ]]; then
            cp "app/build/outputs/apk/debug/$apk" "$OUT/android/wivre-$abi-debug.apk"
            label="apk-signature-$abi"
            check "$label" apksigner verify --verbose "$OUT/android/wivre-$abi-debug.apk" || :
        fi
        apk="app-$abi-release-unsigned.apk"
        if [[ -s "app/build/outputs/apk/release/$apk" ]]; then
            cp "app/build/outputs/apk/release/$apk" "$OUT/android/wivre-$abi-release-unsigned.apk"
            label="apk-layout-$abi"
            check "$label" zipalign -c -P 16 4 "$OUT/android/wivre-$abi-release-unsigned.apk" || :
        fi
    done
    if [[ -d app/build/test-results/testDebugUnitTest ]]; then
        cp -R app/build/test-results/testDebugUnitTest "$OUT/android/tests"
    fi
    popd >/dev/null
    check android-tests python3 -B scripts/wivre/acceptance/verify-android.py "$OUT/android" || :

}
