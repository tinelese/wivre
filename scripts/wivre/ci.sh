#!/usr/bin/env bash
# Single-use private runner. All outputs stay outside the checkout.
set -euo pipefail
[[ $EUID != 0 && "$GITHUB_ACTIONS" == true && "$GITHUB_REPOSITORY" == tinelese/wivre-recovery ]]
[[ "$GITHUB_REF" == refs/heads/main && "$GITHUB_RUN_ID" =~ ^[0-9]+$ ]]
umask 077
tools=/usr/local/share/wivre-ci
export JAVA_HOME="$tools/java27" ANDROID_HOME="$tools/android-sdk"
export PATH="$tools/go/bin:$tools/node/bin:$tools/js/node_modules/.bin:$tools:$JAVA_HOME/bin:$ANDROID_HOME/build-tools/37.0.0:$PATH"
export WIVRE_AXE_SOURCE="$tools/js/node_modules/axe-core/axe.min.js"
export TMPDIR="$HOME/tmp" GOTMPDIR="$HOME/tmp" GRADLE_USER_HOME="$HOME/.gradle"
export JAVA_TOOL_OPTIONS="-XX:ActiveProcessorCount=1 -Dfile.encoding=UTF-8"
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
        echo "::error::$label failed. Consult the private runner log."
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
    check plugin-unit go test -mod=readonly -count=1 ./cmd/wivre-plugin || return 1
    check plugin-cli go build -mod=readonly -ldflags='-s -w' -o "$OUT/wivre-plugin" ./cmd/wivre-plugin || return 1
    (cd "$OUT" && sha256sum wivre-plugin > wivre-plugin.sha256)
}
web_deps() {
    check web-deps pnpm --dir frontend install --frozen-lockfile --network-concurrency=3
}
pack_web() {
    web_deps || return 1
    check web-build make build-frontend || return 1
    cp frontend/dist/assets/wivre-notices.json "$OUT/"
    check web-notices python3 -B scripts/wivre/acceptance/verify-web-notices.py "$OUT/wivre-notices.json" || :
    git diff --binary -- frontend > "$OUT/web.patch"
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
    check web-unit env TZ=America/New_York pnpm --dir frontend exec node --test --test-concurrency=1 'src/**/*.test.mjs' || :
}
android() {
    local gradle=(./gradlew --no-daemon --max-workers=1 --no-parallel --console=plain
        '-Dorg.gradle.jvmargs=-Xmx1900m -XX:ActiveProcessorCount=1 -Dfile.encoding=UTF-8')
    pushd android >/dev/null
    check android-tests "${gradle[@]}" :app:testDebugUnitTest || :
    check android-debug "${gradle[@]}" :app:assembleDebug || :
    check android-release "${gradle[@]}" :app:assembleRelease || :
    check android-deps "${gradle[@]}" :app:dependencies --configuration releaseRuntimeClasspath || :
    mkdir -p "$OUT/android"
    if [[ -e app/build/outputs/apk/debug/app-debug.apk ]]; then
        cp app/build/outputs/apk/debug/app-debug.apk "$OUT/android/wivre-debug.apk"
        check apk-signature apksigner verify --verbose "$OUT/android/wivre-debug.apk" || :
    fi
    if [[ -e app/build/outputs/apk/release/app-release-unsigned.apk ]]; then
        cp app/build/outputs/apk/release/app-release-unsigned.apk "$OUT/android/wivre-release-unsigned.apk"
        check apk-layout zipalign -c -P 16 4 "$OUT/android/wivre-release-unsigned.apk" || :
    fi
    if [[ -d app/build/test-results/testDebugUnitTest ]]; then
        cp -R app/build/test-results/testDebugUnitTest "$OUT/android/tests"
    fi
    popd >/dev/null
}
offline_go() {
    check main-unit go test -mod=readonly -count=1 -timeout 30m ./... || :
    if check storage-matrix env WIVRE_STORAGE_MATRIX=1 go test -mod=readonly -count=1 -v -timeout 10m \
        ./internal/server/biz -run '^TestWivre(StorageMatrix|ResponseMatrix) go -C llm test -mod=readonly -count=1 -timeout 20m ./... || :
    check pack-unit go -C cmd/pack-plugin test -mod=readonly -count=1 ./... || :
    check desktop-unit go -C cmd/wivre-desktop test -mod=readonly -count=1 ./... || :
    for module in cmd/schema examples/openapi integration_test/anthropic integration_test/gemini integration_test/openai; do
        check "compile-${module##*/}" go -C "$module" test -mod=readonly -run '^$' ./... || :
    done
    check offline-go go -C integration_test/openai test -mod=readonly -count=1 -run '^TestOffline' \
        ./responses/conversation ./responses/thinking_signature ./video || :
}
server() {
    local flags="-s -w -X github.com/tinelese/wivre/internal/build.Commit=$GITHUB_SHA"
    flags+=" -X github.com/tinelese/wivre/internal/build.BuildTime=$(git log -1 --format=%cI)"
    check server-build go build -mod=readonly -buildvcs=true -tags=nomsgpack -ldflags "$flags" -o "$OUT/wivre" ./cmd/wivre || return 1
    check sse-check bash scripts/verify-go-sse-dependency.sh "$OUT/wivre" || :
}
desktop() {
    check desktop-build env SKIP_FRONTEND_BUILD=1 make build-desktop || return 1
    local build=build/linux-amd64
    check desktop-install bash scripts/wivre/check-linux-package.sh "$build" || :
    check verify-linux python3 -B scripts/wivre/acceptance/verify-desktop.py linux "$build" || :
    cp -a "$build" "$OUT/linux-amd64"
}
native_tests() {
    local xvfb=(env -u XDG_RUNTIME_DIR dbus-run-session -- xvfb-run -a -s '-screen 0 1500x1000x24')
    local native="$OUT/linux-amd64/wivre-desktop"
    check desktop-local "${xvfb[@]}" python3 -B scripts/wivre/desktop-smoke.py "$native" "$OUT/native" || :
    check desktop-remote "${xvfb[@]}" python3 -B scripts/wivre/desktop-smoke.py "$native" "$OUT/remote" --remote "$OUT/wivre" || :
}
integration() {
    check registry node scripts/wivre/catalog-smoke.mjs "$OUT/wivre-plugin" || :
    check mock-provider node scripts/wivre/provider-e2e.mjs "$OUT/wivre" --minimal-fields || :
    check sample node scripts/wivre/compare-gateway.mjs "$OUT/wivre" --quick || :
    check flows node scripts/wivre/browser-smoke.mjs "$OUT/wivre" "$OUT/flows" --flows || :
    check browser node scripts/wivre/browser-smoke.mjs "$OUT/wivre" "$OUT/screen" --extended || :
    check accessibility node scripts/wivre/browser-smoke.mjs "$OUT/wivre" "$OUT/accessibility" --audit || :
    mkdir -p "$OUT/evidence"
    check route-proof python3 -B scripts/wivre/acceptance/routes.py scripts/wivre/acceptance/reference-routes.tsv \
        "$OUT/screen/checks.json" "$OUT/logs/browser.log" "$OUT/evidence/routes.tsv" || :
    check browser-proof python3 -B scripts/wivre/acceptance/verify-browser.py "$OUT/screen" "$OUT/accessibility" \
        "$OUT/logs/browser.log" "$OUT/evidence" || :
}
portable() {
    local target platform
    for target in windows/amd64 darwin/universal; do
        if check "build-${target%/*}" go -C cmd/wivre-desktop tool mygo build -skip-build-command -platform "$target"; then
            platform=${target%/*}
            if [[ "$platform" == darwin ]]; then platform=macos; fi
            check "verify-$platform" python3 -B scripts/wivre/acceptance/verify-desktop.py "$platform" "build/${target/\//-}" || :
            cp -a "build/${target/\//-}" "$OUT/"
        fi
    done
}

case "$phase" in
    bindings) bindings ;;
    prepare) bindings || exit 1; plugin_tools ;;
    tools) plugin_tools ;;
    clients) web || failed=1; android || failed=1 ;;
    web) web ;;
    android) android ;;
    backend) offline_go ;;
    linux) pack_web || exit 1; server || exit 1; desktop || exit 1; native_tests ;;
    desktop) pack_web || exit 1; desktop ;;
    integration) pack_web || exit 1; server || exit 1; plugin_tools || exit 1; integration ;;
    portable) pack_web || exit 1; portable ;;
    *) echo "Unknown phase"; exit 2 ;;
esac
if git diff --quiet && git diff --cached --quiet; then
    echo "Clean source tree"
else
    git diff HEAD --stat | tail -30
fi
if [[ $phase != bindings && $phase != prepare && -e "$OUT/web.patch" && -s "$OUT/web.patch" ]]; then
    echo '::warning::Check generated web inputs against the committed snapshot.'
fi
exit "$failed"
; then
        check storage-report python3 -B scripts/wivre/acceptance/storage-report.py \
            "$OUT/logs/storage-matrix.log" "$OUT/storage-matrix.json" || :
    fi
    check llm-unit go -C llm test -mod=readonly -count=1 -timeout 20m ./... || :
    check pack-unit go -C cmd/pack-plugin test -mod=readonly -count=1 ./... || :
    check desktop-unit go -C cmd/wivre-desktop test -mod=readonly -count=1 ./... || :
    for module in cmd/schema examples/openapi integration_test/anthropic integration_test/gemini integration_test/openai; do
        check "compile-${module##*/}" go -C "$module" test -mod=readonly -run '^$' ./... || :
    done
    check offline-go go -C integration_test/openai test -mod=readonly -count=1 -run '^TestOffline' \
        ./responses/conversation ./responses/thinking_signature ./video || :
}
server() {
    local flags="-s -w -X github.com/tinelese/wivre/internal/build.Commit=$GITHUB_SHA"
    flags+=" -X github.com/tinelese/wivre/internal/build.BuildTime=$(git log -1 --format=%cI)"
    check server-build go build -mod=readonly -buildvcs=true -tags=nomsgpack -ldflags "$flags" -o "$OUT/wivre" ./cmd/wivre || return 1
    check sse-check bash scripts/verify-go-sse-dependency.sh "$OUT/wivre" || :
}
desktop() {
    check desktop-build env SKIP_FRONTEND_BUILD=1 make build-desktop || return 1
    local build=build/linux-amd64
    check desktop-install bash scripts/wivre/check-linux-package.sh "$build" || :
    check verify-linux python3 -B scripts/wivre/acceptance/verify-desktop.py linux "$build" || :
    cp -a "$build" "$OUT/linux-amd64"
}
native_tests() {
    local xvfb=(env -u XDG_RUNTIME_DIR dbus-run-session -- xvfb-run -a -s '-screen 0 1500x1000x24')
    local native="$OUT/linux-amd64/wivre-desktop"
    check desktop-local "${xvfb[@]}" python3 -B scripts/wivre/desktop-smoke.py "$native" "$OUT/native" || :
    check desktop-remote "${xvfb[@]}" python3 -B scripts/wivre/desktop-smoke.py "$native" "$OUT/remote" --remote "$OUT/wivre" || :
}
integration() {
    check registry node scripts/wivre/catalog-smoke.mjs "$OUT/wivre-plugin" || :
    check mock-provider node scripts/wivre/provider-e2e.mjs "$OUT/wivre" --minimal-fields || :
    check sample node scripts/wivre/compare-gateway.mjs "$OUT/wivre" --quick || :
    check flows node scripts/wivre/browser-smoke.mjs "$OUT/wivre" "$OUT/flows" --flows || :
    check browser node scripts/wivre/browser-smoke.mjs "$OUT/wivre" "$OUT/screen" --extended || :
    check accessibility node scripts/wivre/browser-smoke.mjs "$OUT/wivre" "$OUT/accessibility" --audit || :
    mkdir -p "$OUT/evidence"
    check route-proof python3 -B scripts/wivre/acceptance/routes.py scripts/wivre/acceptance/reference-routes.tsv \
        "$OUT/screen/checks.json" "$OUT/logs/browser.log" "$OUT/evidence/routes.tsv" || :
    check browser-proof python3 -B scripts/wivre/acceptance/verify-browser.py "$OUT/screen" "$OUT/accessibility" \
        "$OUT/logs/browser.log" "$OUT/evidence" || :
}
portable() {
    local target platform
    for target in windows/amd64 darwin/universal; do
        if check "build-${target%/*}" go -C cmd/wivre-desktop tool mygo build -skip-build-command -platform "$target"; then
            platform=${target%/*}
            if [[ "$platform" == darwin ]]; then platform=macos; fi
            check "verify-$platform" python3 -B scripts/wivre/acceptance/verify-desktop.py "$platform" "build/${target/\//-}" || :
            cp -a "build/${target/\//-}" "$OUT/"
        fi
    done
}

case "$phase" in
    bindings) bindings ;;
    prepare) bindings || exit 1; plugin_tools ;;
    tools) plugin_tools ;;
    clients) web || failed=1; android || failed=1 ;;
    web) web ;;
    android) android ;;
    backend) offline_go ;;
    linux) pack_web || exit 1; server || exit 1; desktop || exit 1; native_tests ;;
    desktop) pack_web || exit 1; desktop ;;
    integration) pack_web || exit 1; server || exit 1; plugin_tools || exit 1; integration ;;
    portable) pack_web || exit 1; portable ;;
    *) echo "Unknown phase"; exit 2 ;;
esac
if git diff --quiet && git diff --cached --quiet; then
    echo "Clean source tree"
else
    git diff HEAD --stat | tail -30
fi
if [[ $phase != bindings && $phase != prepare && -e "$OUT/web.patch" && -s "$OUT/web.patch" ]]; then
    echo '::warning::Check generated web inputs against the committed snapshot.'
fi
exit "$failed"
