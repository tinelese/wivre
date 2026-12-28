#!/usr/bin/env bash
# Manual, unprivileged developer loop. No runner, workflow identity, signing or production data.
set -euo pipefail
umask 077
[[ $(id -un) == wivre-ci && $HOME == /var/lib/wivre-ci && -z ${GITHUB_ACTIONS:-} ]] || exit 2
cd "$HOME/rapid"
exec 9>"$HOME/quick-log/lock"
flock -n 9 || { echo "Another check is using this checkout." >&2; exit 3; }
sha=$(git rev-parse HEAD)
[[ $(git branch --show-current) == main && $sha == "$(git rev-parse origin/main)" ]]
[[ -z $(git status --porcelain --untracked-files=normal) ]] || { echo "Use a clean test checkout." >&2; exit 2; }
tools=/usr/local/share/wivre-ci
export PATH="$tools/go/bin:$tools/node/bin:$tools/js/node_modules/.bin:$tools:/usr/bin:/bin"
export TMPDIR="$HOME/tmp" GOTMPDIR="$HOME/tmp" NODE_COMPILE_CACHE="$HOME/.cache/wivre-node"
export WIVRE_AXE_SOURCE="$tools/js/node_modules/axe-core/axe.min.js" WIVRE_TEST_DISPLAY=isolated
export GOTOOLCHAIN=local GOMAXPROCS=3 GOMEMLIMIT=2900MiB CI=true HUSKY=0
phase=${1:-web}
case "$phase" in
    android|browser|unit|web|touch|interact|read-ui|gateway|login|interface|flows|routes|reading|desktop|backend|mobile|design|entry) ;;
    *) echo "Choose android, browser, design, touch, entry, unit, web, interact, read-ui, gateway, login, interface, flows, routes, reading, desktop, backend or mobile." >&2; exit 2 ;;
esac
out=$(mktemp -d "$HOME/quick-log/${sha:0:10}-$phase-XXXXXX")
echo "$sha" > "$out/head"
printf '%s\n' "$out"
step() {
    local label=$1 rc=0 start=$SECONDS
    shift
    "$@" > "$out/$label.log" 2>&1 || rc=$?
    printf '%s\t%s\t%ss\n' "$label" "$rc" "$((SECONDS-start))" | tee -a "$out/results.tsv"
    return "$rc"
}
deps() {
    local key
    key=$(sha256sum frontend/{package.json,pnpm-lock.yaml,pnpm-workspace.yaml} | sha256sum)
    if [[ ! -x frontend/node_modules/.bin/tsc || $(cat "$HOME/quick-log/deps" 2>/dev/null || :) != "$key" ]]; then
        step deps pnpm --dir frontend install --prefer-offline --frozen-lockfile
        echo "$key" > "$HOME/quick-log/deps"
    fi
}
unit() {
    step unit env TZ=America/New_York pnpm --dir frontend exec node --test 'src/**/*.test.mjs'
    step types "$tools/js/node_modules/.bin/tsc" -b frontend --pretty false
}
web() {
    # Keep the tree hash with the packed assets. Always rebuild for a new UI or build recipe.
    local key
    key=$( { git rev-parse HEAD:frontend HEAD:scripts/pack-frontend.mjs HEAD:Makefile; node -v; pnpm -v; } | sha256sum)
    if [[ ! -s frontend/dist/index.html || ! -s internal/server/static/dist/index.html.gz && ! -s internal/server/static/dist/index.html ||
          $(cat "$HOME/quick-log/web" 2>/dev/null || :) != "$key" ]]; then
        rm -f "$HOME/quick-log/web"
        step build make build-frontend
        step notices python3 -B scripts/wivre/acceptance/verify-web-notices.py frontend/dist/assets/wivre-notices.json
        git diff --exit-code -- frontend
        echo "$key" > "$HOME/quick-log/web"
    fi
}
gateway() {
    local binary="$HOME/quick-log/wivre-$sha" key manifest="$HOME/quick-log/last-backend"
    key=$( { git ls-tree HEAD -- go.mod go.sum cmd/wivre conf internal llm; go version; } | sha256sum)
    # Design-only runs use the current Vite files in Playwright. They must not
    # reuse the previous server across changes to backend inputs.
    if [[ $phase == design || $phase == touch || $phase == entry || $phase == interact || $phase == read-ui ]]; then
        if [[ -s "$manifest" && $(head -1 "$manifest") == "$key" ]]; then
            local previous
            previous=$(tail -1 "$manifest")
            if [[ $previous =~ ^[a-f0-9]{40}$ && -x "$HOME/quick-log/wivre-$previous" ]]; then
                binary="$HOME/quick-log/wivre-$previous"
            fi
        fi
    fi
    if [[ ! -x "$binary" ]]; then
        step gateway go build -mod=readonly -buildvcs=true -tags=nomsgpack \
            -ldflags "-s -w -X github.com/tinelese/wivre/internal/build.Commit=$sha" -o "$binary" ./cmd/wivre
    fi
    step sse bash scripts/verify-go-sse-dependency.sh "$binary"
    printf '%s\n%s\n' "$key" "${binary##*-}" > "$manifest"
    printf '%s\n' "${binary##*-}" > "$out/server-head"
    gateway_bin=$binary
}
case "$phase" in
    android)
        deps; web
        export JAVA_HOME="$tools/java27" ANDROID_HOME="$tools/android-sdk" WIVRE_DEVICE_ABI=arm64-v8a
        export PATH="$JAVA_HOME/bin:$ANDROID_HOME/build-tools/37.0.0:$PATH"
        export JAVA_TOOL_OPTIONS="-Dfile.encoding=UTF-8"
        OUT=$out
        source scripts/wivre/android-pack.sh
        check() { step "$@"; }
        step mobile-library bash scripts/wivre/android-gateway.sh
        android
        # The shared packager collects failures so CI can report all of them.
        awk '$2 != 0 {exit 1}' "$out/results.tsv"
        grep -q '^android-tests[[:space:]]' "$out/results.tsv" ;;
    unit) deps; unit ;;
    web) deps; web; unit; step project-types pnpm --dir frontend exec tsc -b --pretty false ;;
    browser)
        deps; web
        step browser env WIVRE_BROWSER_ACCEPTANCE="$out/evidence" go -C cmd/wivre-desktop test -mod=readonly -count=1 -timeout 6m -run '^TestDesktopBrowserAcceptance$' -v .
        grep -q 'PASS browser sign-in from a real isolated desktop gateway' "$out/browser.log" ;;
    backend)
        test_tmp=$(mktemp -d /tmp/wivre-api-XXXXXXXX)
        trap 'rm -rf -- "$test_tmp"' EXIT
        step backend env TMPDIR="$test_tmp" go test -p 1 -mod=readonly -tags=nomsgpack -timeout 30m -count=1 ./internal/server ./internal/server/api ./internal/mobile ;;
    desktop) deps; web; step desktop go -C cmd/wivre-desktop test -mod=readonly -count=1 ./... ;;
    mobile) deps; web; step mobile go test -mod=readonly -count=1 ./internal/mobile ;;
    *)
        deps; web; gateway
        if [[ $phase != gateway ]]; then
            case "$phase" in
                interact) flags=(--flows --quick --local-dist) ;;
                entry) flags=(--public --local-dist) ;;
                design) flags=(--workspace --local-dist) ;;
                touch) flags=(--touch --local-dist) ;;
                login) flags=(--public) ;;
                interface) flags=(--audit) ;;
                flows) flags=(--flows) ;;
                routes) flags=(--extended) ;;
                read-ui) flags=(--reading --local-dist) ;;
                reading) flags=(--reading) ;;
            esac
            step "$phase" node scripts/wivre/browser-smoke.mjs "$gateway_bin" "$out/screen" "${flags[@]}"
        fi ;;
esac
git diff --exit-code
[[ $(git rev-parse HEAD) == "$sha" ]]
