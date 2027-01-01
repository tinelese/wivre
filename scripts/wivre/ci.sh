#!/usr/bin/env bash
# Manual Actions jobs on a hosted or dedicated runner. Keep output outside the checkout.
set -euo pipefail
[[ $EUID != 0 && "$GITHUB_ACTIONS" == true && "$GITHUB_REPOSITORY" == tinelese/wivre ]]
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
            server-build|mobile-library-compile|main-unit|desktop-build|desktop-unit)
                grep -E '^[[:alnum:]_./-]+[.]go:[[:digit:]]+:[[:digit:]]+:' "$OUT/logs/$label.log" | head -35 | cut -c1-240 || :
                ;;&
            desktop-unit)
                grep -oE 'panic: test timed out after [0-9hms]+|^[[:space:]]*Test[A-Za-z0-9_]+ \([0-9hms]+\)' "$OUT/logs/$label.log" | head -10 || : ;;
            mobile-library|android-build|android-tests|apk-layout|web-build|report-preview)
                tail -35 "$OUT/logs/$label.log" | cut -c1-240 ;;
            codex-editor)
                grep -E '(Timeout|waiting for|[Ee]rror|\.spec\.ts:[0-9]+:|Locator:|Expected:|Received:)' "$OUT/logs/$label.log" | head -50 | cut -c1-206 || : ;;
            browser|accessibility|workspace)
                report="$OUT/$label/checks.json"
                [[ $label != browser ]] || report="$OUT/screen/checks.json"
                if [[ -s "$report" ]]; then
                    python3 -B scripts/wivre/acceptance/summarize-browser-failures.py \
                        "$label" "$report" "$OUT/evidence/browser-failure-$label.json" || :
                fi ;;
        esac
        if [[ ${RUNNER_ENVIRONMENT:-} == github-hosted ]]; then
            # Summarize all failed test names, even for verbose benchmark fixtures.
            if [[ "$label" == boundary ]]; then
                # Extract known failure classes only, never response bodies.
                grep -oE 'could not restore native continuation from completed wire history|restored lost native continuation from completed wire history|could not retain unified conversation history|predecessor (model|chain)[a-z ]+|authenticated predecessor lookup is unavailable|a completed predecessor is missing|resolved source exceeds the source size limit|failed to restore persisted Responses session|history [a-z]+ (is|exceeds) [a-z0-9. ]+|invalid archived history item|context deadline exceeded' "$OUT/logs/$label.log" | head -32 || :
            fi
            if [[ "$label" == main-unit || "$label" == storage-* || "$label" == append-tests ]]; then
                grep -E '^(--- FAIL: Test[A-Za-z0-9_]+ \(|FAIL[[:space:]]+github.com/)' "$OUT/logs/$label.log" | cut -c1-170 || :
                grep -E '^[[:space:]]*(Error Trace:|Error:|Messages:|Test:)' "$OUT/logs/$label.log" | head -50 | cut -c1-172 || :
            fi
            # Detect temp-directory cleanup failures separately from a
            # failed assertion without printing runtime data or user paths.
            if [[ "$label" == main-unit || "$label" == device-reopen-* ]]; then
                grep -oE 'TempDir RemoveAll cleanup:|directory not empty|panic: runtime error|fatal error: concurrent map|testing.go:[0-9]+:|gateway_test.go:[0-9]+:|data race detected' "$OUT/logs/$label.log" | sort | uniq -c | head -12 || :
            fi
            # Keep full logs and runtime data out of public workflow artifacts.
            grep -v '^go: downloading ' "$OUT/logs/$label.log" | grep -E '^(ERROR: |.*failed to solve:|^.*: failed to resolve|bwrap:|mount:|unshare:|setpriv:|Failed to |Cannot |.*[Aa]ssertionError|[[:space:]]*> Received status code |.*Error: |.*[.]go:[0-9]+:|FAIL[[:space:]]|--- FAIL:|# |[[:alnum:]_./-]+[.]go:[[:digit:]]+|.*error TS[0-9]+:|[A-Za-z]+Error:|[A-Za-z]+Exception:|[[:space:]]*File ".*", line [0-9]+|.*: error: |.*: fatal error: |go: |Error:|make:|No such file|Not found|Traceback|E: )' | head -45 | cut -c1-320 || :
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
    if [[ $phase == workspace || $phase == integration || $phase == review || $phase == clients || $phase == web || $phase == candidate ]]; then
        web_deps || return 1
    fi
    if [[ $phase != web && $phase != clients && $phase != candidate && -s "$folder/packed.sha256" ]]; then
        check web-restore restore_web "$folder" || return 1
    else
        if [[ $phase != workspace && $phase != integration && $phase != review && $phase != clients && $phase != web && $phase != candidate ]]; then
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
source scripts/wivre/android-pack.sh
source_snapshot() {
    local name archive
    name=$(basename "$PWD")
    archive="$OUT/$name-$GITHUB_SHA.tar.gz"
    check source-archive git archive --format=tar.gz --prefix="$name/" -o "$archive" HEAD || return 1
    check source-check python3 -B scripts/wivre/acceptance/verify-archive.py "$PWD" "$archive"
}
migration() {
    local ref="$RUNNER_TEMP/source-baseline"
    check baseline-sources python3 -B scripts/wivre/acceptance/verify-reference.py "$ref" || return 1
    check baseline-build go -C "$ref" build -buildvcs=false -mod=readonly -tags=nomsgpack -ldflags='-s -w' \
        -o "$OUT/reference" ./cmd/wivre || return 1
    if [[ "$phase" == serial ]]; then
        local n
        mkdir -p "$OUT/evidence"
        for n in 1 2 3 4 5; do
            check "serial-$n" node scripts/wivre/compare-gateway.mjs "$OUT/wivre" "$OUT/reference" \
                --serial-trial="$n" --output="$OUT/perf-$n.json" || return 1
        done
        check serial-report python3 -B scripts/wivre/acceptance/verify-serial.py "$OUT"
        return
    fi
    local flags=(--replay)
    if [[ "$phase" == history-10g ]]; then flags+=(--large-copy); fi
    if [[ "$phase" == migration ]]; then
        check migration node scripts/wivre/compare-gateway.mjs "$OUT/wivre" "$OUT/reference" --quick \
            --output="$OUT/migration.json" || :
        flags+=(--quick)
    fi
    check readback node scripts/wivre/compare-gateway.mjs "$OUT/wivre" "$OUT/reference" "${flags[@]}" \
        --output="$OUT/readback.json" || return 1
    if [[ "$phase" == history ]]; then
        local trial
        mkdir -p "$OUT/evidence"
        for trial in 1 2 3 4 5; do
            check "observation-$trial" node scripts/wivre/compare-gateway.mjs "$OUT/wivre" "$OUT/reference" \
                --output="$OUT/perf-$trial.json" || return 1
        done
        check observations python3 -B scripts/wivre/acceptance/verify-metrics.py \
            "$OUT/reference" "$OUT/wivre" "$OUT" "$OUT/readback.json" "$OUT/evidence" || return 1
    fi
}
storage_lab() {
    local ref="$RUNNER_TEMP/source-baseline" label tree
    check baseline-sources python3 -B scripts/wivre/acceptance/verify-reference.py "$ref" || return 1
    mkdir -p "$OUT/evidence"
    # Add only the identical synthetic replay test to the frozen tree.
    cp internal/server/biz/wivre_replay_matrix_test.go "$ref/internal/server/biz/"
    # Compile once per tree. ABBA balances out warmup and runner drift.
    for label in beta23 current; do
        tree="$ref"
        if [[ $label == current ]]; then tree="$PWD"; fi
        check "prepare-$label" go -C "$tree" test -mod=readonly -c -o "$OUT/$label.test" ./internal/server/biz || return 1
    done
    check sqlite-read-plan env WIVRE_STORAGE_EXPLAIN="$OUT/evidence/read-plan.json" "$OUT/current.test" \
        -test.v -test.timeout=1m -test.run '^TestWivreSQLiteReadPlan$' || return 1
    for label in beta23-1 current-1 current-2 beta23-2; do
        check "storage-$label" env GOMAXPROCS=2 WIVRE_STORAGE_MATRIX=1 "$OUT/${label%-*}.test" \
            -test.v -test.timeout=10m -test.run '^TestWivre(StorageMatrix|ResponseMatrix|ReplayMatrix)$' || return 1
        check "report-$label" python3 -B scripts/wivre/acceptance/storage-report.py \
            "$OUT/logs/storage-$label.log" "$OUT/evidence/$label.json" || return 1
    done
    check storage-compare python3 -B scripts/wivre/acceptance/compare-storage.py "$OUT/evidence"
}
# Compare client protocols with a single gateway build. Keep every field
# and every output in the transcript check. Only counts and digests leave CI.
matched_client() {
    local scale label mode db runner suite="$1" ref="$RUNNER_TEMP/source-baseline"
    local sequence=(complete-1 continued-1 continued-2 complete-2)
    mkdir -p "$OUT/evidence"
    if [[ $suite == archive ]]; then
        sequence=(before-1 after-1 after-2 before-2)
        check append-tests go test -mod=readonly -count=1 -v -timeout 4m ./internal/server/orchestrator -run '^TestWivreHistory(Append|Page)' || return 1
        check baseline-sources python3 -B scripts/wivre/acceptance/verify-reference.py "$ref" beta26 || return 1
        cp internal/server/api/wivre_media_replay_test.go "$ref/internal/server/api/"
        cp internal/server/orchestrator/wivre_history_restore_test.go "$ref/internal/server/orchestrator/"
        check prior-client go -C "$ref" test -mod=readonly -c -o "$OUT/prior.test" ./internal/server/api || return 1
        check prior-restore go -C "$ref" test -mod=readonly -c -o "$OUT/prior-read.test" ./internal/server/orchestrator || return 1
    fi
    getconf CLK_TCK >"$OUT/evidence/ticks.txt" || return 1
    check client-build go test -mod=readonly -c -o "$OUT/client.test" ./internal/server/api || return 1
    check client-restore go test -mod=readonly -c -o "$OUT/client-read.test" ./internal/server/orchestrator || return 1
    for scale in probe screen; do
        for label in "${sequence[@]}"; do
            if [[ "$scale" == probe && $label == *-2 ]]; then continue; fi
            mode="${label%-*}"
            runner=client
            if [[ $suite == archive ]]; then
                if [[ $mode == before ]]; then runner=prior; fi
                mode=continued
            fi
            db="$OUT/archive-$scale-$label.db"
            check "$scale-$label" env GOMAXPROCS=2 GOMEMLIMIT=512MiB WIVRE_LOOP_SCALE="$scale" WIVRE_LOOP_CLIENT="$mode" \
                WIVRE_RESTORE_DB="$db" WIVRE_LOOP_REPORT="$OUT/evidence/$scale-$label.json" "$OUT/$runner.test" \
                -test.v -test.timeout=60m -test.run '^TestWivreMediaLoop$' || return 1
            check "cold-$scale-$label" env GOMAXPROCS=2 GOMEMLIMIT=512MiB WIVRE_LOOP_SCALE="$scale" \
                WIVRE_LOOP_CLIENT="$mode" WIVRE_RESTORE_DB="$db" WIVRE_RESTORE_REPORT="$OUT/evidence/cold-$scale-$label.json" "$OUT/$runner-read.test" \
                -test.v -test.timeout=20m -test.run '^TestWivreArchiveColdRead$' || return 1
            rm -- "$db"
        done
        check "compare-$scale" python3 -B scripts/wivre/acceptance/compare-clients.py "$OUT/evidence" "$scale" "$suite" || return 1
    done
}

# A single job owns both binaries. The same inputs, test harness, CPU and
# memory limits are used in both orders. No client data or hosted provider.
matched_replay() {
    local ref="$RUNNER_TEMP/source-baseline" label tree version scale="" time_limit=15m cold_limit=10m
    if [[ ${1:-} == volume ]]; then
        scale=screen
        mkdir -p "$OUT/evidence"
        getconf CLK_TCK >"$OUT/evidence/ticks.txt" || return 1
        time_limit=65m
        cold_limit=25m
    fi
    check baseline-sources python3 -B scripts/wivre/acceptance/verify-reference.py "$ref" beta25 || return 1
    mkdir -p "$OUT/evidence"
    cp internal/server/api/wivre_media_replay_test.go "$ref/internal/server/api/"
    cp internal/server/orchestrator/wivre_history_restore_test.go "$ref/internal/server/orchestrator/"
    cp internal/server/biz/wivre_{owner,affinity}_replay_test.go "$ref/internal/server/biz/"
    # The request-scoped hint did not exist in Beta25. Leave the old context
    # unchanged, preserving the original calls to both persistence services.
    cat > "$ref/internal/server/biz/wivre_replay_context_test.go" <<'GO'
package biz
import (
    "context"
    "github.com/tinelese/wivre/llm/httpclient"
)
func WithRequestBodyIndex(ctx context.Context, _ *httpclient.Request) context.Context { return ctx }
GO
    for version in current beta25; do
        tree="$ref"
        if [[ $version == current ]]; then tree="$PWD"; fi
        check "prepare-$version" go -C "$tree" test -mod=readonly -c -o "$OUT/$version.test" ./internal/server/api || return 1
        check "restore-$version" go -C "$tree" test -mod=readonly -c -o "$OUT/$version-restore.test" ./internal/server/orchestrator || return 1
        if [[ -n $scale ]]; then
            check "probe-$version" env GOMAXPROCS=2 GOMEMLIMIT=512MiB WIVRE_REPLAY_BASELINE="$version" \
                WIVRE_LOOP_SCALE=probe WIVRE_LOOP_REPORT="$OUT/evidence/probe-$version.json" "$OUT/$version.test" \
                -test.v -test.timeout=5m -test.run '^TestWivreMediaLoop$' || return 1
            continue
        fi
        check "owners-$version" go -C "$tree" test -mod=readonly -c -o "$OUT/$version-owners.test" ./internal/server/biz || return 1
    done
    check media-loop-short env GOMAXPROCS=2 GOMEMLIMIT=512MiB "$OUT/current.test" \
        -test.v -test.timeout=2m -test.run '^TestWivreMediaLoop$' || return 1
    check implicit-recovery env GOMAXPROCS=2 GOMEMLIMIT=512MiB "$OUT/current.test" \
        -test.v -test.timeout=2m -test.run '^TestWivreImplicitImagePrefixRecovery$' || return 1
    for label in beta25-1 current-1 current-2 beta25-2; do
        version="${label%-*}"
        if [[ -z $scale ]]; then
            check "affinity-$label" env GOMAXPROCS=2 GOMEMLIMIT=512MiB WIVRE_REPLAY_BASELINE="$version" \
                WIVRE_AFFINITY_REPORT="$OUT/evidence/affinity-$label.json" "$OUT/$version-owners.test" \
                -test.v -test.timeout=2m -test.run '^TestWivreKeyAffinityReplay$' || return 1
            check "storage-owners-$label" env GOMAXPROCS=2 GOMEMLIMIT=512MiB \
                WIVRE_OWNER_REPORT="$OUT/evidence/owners-$label.json" "$OUT/$version-owners.test" \
                -test.v -test.timeout=8m -test.run '^TestWivreOwnerReplay$' || return 1
        fi
        check "loop-$label" env GOMAXPROCS=2 GOMEMLIMIT=512MiB WIVRE_LOOP_SCALE="$scale" WIVRE_REPLAY_BASELINE="$version" \
            WIVRE_RESTORE_DB="$OUT/archive-$label.db" WIVRE_LOOP_REPORT="$OUT/evidence/loop-$label.json" "$OUT/$version.test" \
            -test.v -test.timeout="$time_limit" -test.run '^TestWivreMediaLoop$' || return 1
        # The database stays on the disposable runner. Restore in a
        # separate process and export timings, counts and a digest only.
        check "cold-$label" env GOMAXPROCS=2 GOMEMLIMIT=512MiB WIVRE_RESTORE_DB="$OUT/archive-$label.db" \
            WIVRE_RESTORE_REPORT="$OUT/evidence/cold-$label.json" "$OUT/$version-restore.test" \
            -test.v -test.timeout="$cold_limit" -test.run '^TestWivreArchiveColdRead$' || return 1
        if [[ $label == beta25-1 ]]; then
            check cold-upgrade env GOMAXPROCS=2 GOMEMLIMIT=512MiB WIVRE_RESTORE_DB="$OUT/archive-$label.db" \
                WIVRE_RESTORE_REPORT="$OUT/evidence/cold-upgrade.json" "$OUT/current-restore.test" \
                -test.v -test.timeout="$cold_limit" -test.run '^TestWivreArchiveColdRead$' || return 1
            if [[ -z $scale ]]; then
                check history-pages env GOMAXPROCS=2 GOMEMLIMIT=512MiB WIVRE_RESTORE_DB="$OUT/archive-$label.db" \
                    WIVRE_INDEX_REPORT="$OUT/evidence/history-pages.json" "$OUT/current-restore.test" \
                    -test.v -test.timeout=5m -test.run '^TestWivreHistoryIndexSweep$' || return 1
            fi
        fi
        rm -- "$OUT/archive-$label.db"
        if [[ -n $scale ]]; then continue; fi
        check "media-$label" env GOMAXPROCS=2 GOMEMLIMIT=512MiB WIVRE_REPLAY_BASELINE="$version" \
            WIVRE_MEDIA_REPORT="$OUT/evidence/media-$label.json" "$OUT/$version.test" \
            -test.v -test.timeout=8m -test.run '^TestWivreMediaReplay$' || return 1
    done
    if [[ -n $scale ]]; then
        check volume-results python3 -B scripts/wivre/acceptance/compare-media.py "$OUT/evidence" --volume
        return $?
    fi
    check media-comparison python3 -B scripts/wivre/acceptance/compare-media.py "$OUT/evidence" || return 1
    check block-sweep env GOMAXPROCS=2 GOMEMLIMIT=512MiB WIVRE_BLOCK_REPORT="$OUT/evidence/block-sweep.json" \
        "$OUT/current-owners.test" -test.v -test.timeout=8m -test.run '^TestWivreMediaBlockSweep$' || return 1
    # Profile separately so the profiler never affects the paired timings.
    # Export aggregate symbol/cost tables only; keep profiles in job scratch.
    for label in native codex explicit; do
        check "profile-$label" env GOMAXPROCS=2 GOMEMLIMIT=512MiB WIVRE_MEDIA_REPORT="$OUT/$label-report.json" \
            "$OUT/current.test" -test.timeout=8m -test.run "^TestWivreMediaReplay$/^$label$" \
            -test.cpuprofile="$OUT/$label-cpu.pprof" -test.memprofile="$OUT/$label-mem.pprof" || return 1
        for profile in cpu mem; do
            local options=()
            if [[ "$profile" == mem ]]; then options+=(-alloc_space); fi
            check "top-$label-$profile" go tool pprof "${options[@]}" -top -cum -nodecount=180 -nodefraction=.005 \
                "$OUT/current.test" "$OUT/$label-$profile.pprof" || return 1
            cp "$OUT/logs/top-$label-$profile.log" "$OUT/evidence/top-$label-$profile.txt"
        done
    done
}
offline_go() {
    check main-unit go test -mod=readonly -count=1 -timeout 30m ./... || :
    # A closed WebSocket and the delayed exit of its remote handler
    # are independent events. Keep the single-lease handoff under load.
    check realtime-handoff go test -mod=readonly -count=24 -timeout 4m ./internal/server/api \
        -run '^TestRealtime(ReconnectDetectsOverlappingSockets|HTTPImmediateReconnectWhileDisconnectDetectionIsPending|HTTPReconnectWhileAuditStillDraining)$' || :
    # Isolate each cold start in a fresh process, as on a phone.
    if check device-reopen-build go test -mod=readonly -c -o "$OUT/device-reopen.test" ./internal/mobile; then
        local trial
        for trial in {1..8}; do
            check "device-reopen-$trial" "$OUT/device-reopen.test" -test.timeout=2m -test.run '^TestDeviceGateway$' || :
        done
    fi
    if check storage-matrix env WIVRE_STORAGE_MATRIX=1 go test -mod=readonly -count=1 -v -timeout 10m \
        ./internal/server/biz -run '^TestWivre(StorageMatrix|ResponseMatrix)$'; then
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
    if [[ ${RUNNER_ENVIRONMENT:-} == github-hosted ]]; then
        check desktop-remote bash scripts/wivre/acceptance/hosted-desktop-remote.sh "$native" "$OUT/remote" "$OUT/wivre" || :
    else
        check desktop-remote "${xvfb[@]}" python3 -B scripts/wivre/desktop-smoke.py "$native" "$OUT/remote" --remote "$OUT/wivre" || :
    fi
}
integration() {
    check cli python3 -B scripts/wivre/acceptance/cli.py "$OUT/wivre" || :
    catalog_checks || failed=1
    check sdk-bridge node --test internal/server/plugin/uisdk/bridge.test.mjs || :
    check sdk-browser env PLAYWRIGHT_CHANNEL=chrome node --test frontend/tests/plugin-actions/browser.test.mjs || :
    check export-unit node --test plugins/migration/axonhub-channels/export.test.mjs || :
    check export-pack "$OUT/wivre-plugin" pack-legacy plugins/migration/axonhub-channels "$OUT/wivre.axonhub-channels-1.0.0.axplugin" || :
    check export-browser node plugins/migration/axonhub-channels/browser.mjs "$OUT/wivre.axonhub-channels-1.0.0.axplugin" || :
    mkdir -p "$OUT/evidence"
    check mock-provider node scripts/wivre/provider-e2e.mjs "$OUT/wivre" --minimal-fields --verify-ui="$OUT/evidence" || :
    check sample node scripts/wivre/compare-gateway.mjs "$OUT/wivre" --quick || :
    # The extended run covers the full interactive suite as well as both locales.
    # Keep API initialization in the audit and workspace runs, and UI setup here.
    check browser node scripts/wivre/browser-smoke.mjs "$OUT/wivre" "$OUT/screen" --extended || :
    # Synthetic, pre-consent screenshots only. Never publish login state or full page logs.
    mkdir -p "$OUT/evidence"
    for image in "$OUT"/screen/{channel-import,channel-routing-*,price-automatic,price-picker-*,channel-oauth-*,channel-quota,manual-*-en-*}.png; do
        if [[ -s "$image" ]]; then cp "$image" "$OUT/evidence/"; fi
    done
    check accessibility node scripts/wivre/browser-smoke.mjs "$OUT/wivre" "$OUT/accessibility" --audit --separate-workspace || :
    check workspace node scripts/wivre/browser-smoke.mjs "$OUT/wivre" "$OUT/workspace" --workspace --desktop-label || :
    mkdir -p "$OUT/evidence"
    check route-proof python3 -B scripts/wivre/acceptance/routes.py scripts/wivre/acceptance/reference-routes.tsv \
        "$OUT/screen/checks.json" "$OUT/logs/browser.log" "$OUT/evidence/routes.tsv" || :
    check browser-proof python3 -B scripts/wivre/acceptance/verify-browser.py "$OUT/screen" "$OUT/accessibility" \
        "$OUT/logs/browser.log" "$OUT/evidence" || :
    local -a gallery=()
    if [[ "$phase" == review || "$phase" == candidate ]]; then gallery=(--native); fi
    check gallery python3 -B scripts/wivre/acceptance/gallery.py "$OUT" "${gallery[@]}" || :
}
portable() {
    local target platform
    local -a options
    for target in windows/amd64 darwin/universal; do
        if check "build-${target%/*}" env PATH="$PWD/scripts/wivre/windows:$PATH" go -C cmd/wivre-desktop tool mygo build -skip-build-command -platform "$target"; then
            platform=${target%/*}
            options=()
            if [[ "$platform" == darwin ]]; then
                platform=macos
                options=(--save-slices "$OUT/slices")
            fi
            check "verify-$platform" python3 -B scripts/wivre/acceptance/verify-desktop.py "$platform" "build/${target/\//-}" "${options[@]}" || :
            cp -a "build/${target/\//-}" "$OUT/"
        fi
    done
}

catalog_digests() (
    cd internal/server/plugin/catalog || return 1
    sha256sum -c "$GITHUB_WORKSPACE/scripts/wivre/acceptance/catalog-files.sha256"
)
catalog_checks() {
    local revision ref
    revision=$(cat scripts/wivre/acceptance/catalog-revision.txt) || return 1
    [[ "$revision" =~ ^[a-f0-9]{40}$ ]] || return 1
    ref="$tools/registry-$revision"
    check catalog-digests catalog_digests || return 1
    if [[ ${RUNNER_ENVIRONMENT:-} == github-hosted ]]; then
        check registry node scripts/wivre/catalog-smoke.mjs "$OUT/wivre-plugin" || return 1
    else
        check registry node scripts/wivre/catalog-smoke.mjs "$OUT/wivre-plugin" "$ref" || return 1
    fi
}
kit() {
    mkdir -p "$OUT/evidence"
    if [[ ${WIVRE_PART:-} == join ]]; then
        check inventory python3 -B scripts/wivre/inventory.py --output "$OUT/inventory" \
            --web "$OUT/wivre-notices.json" --records "$OUT/records" || return 1
    else
        check inventory python3 -B scripts/wivre/inventory.py --output "$OUT/inventory" \
            --web "$OUT/wivre-notices.json" --android "$OUT/logs/android-deps.log" \
            "$OUT/wivre" "$OUT/wivre-plugin" "$OUT/linux-amd64/wivre-desktop" "$OUT/windows-amd64/Wivre.exe" \
            "$OUT/slices/Wivre-darwin-amd64" "$OUT/slices/Wivre-darwin-arm64" || return 1
    fi
    check notice-index python3 -B scripts/wivre/acceptance/verify-inventory.py "$OUT/inventory" \
        "$PWD" "$OUT/evidence" || return 1
    check assemble python3 -B scripts/wivre/acceptance/bundle-review.py "$OUT" || return 1
    check checksums sha256sum_in_kit || return 1
}
sha256sum_in_kit() (
    cd "$OUT/kit" && sha256sum -c SHA256SUMS
)
candidate_web() {
    source_snapshot || return 1
    pack_web || return 1
    check web-types pnpm --dir frontend exec tsc -b --pretty false || return 1
    check web-current "$tools/js/node_modules/.bin/tsc" -b frontend --force --pretty false || return 1
}

candidate_part() {
    local part=$1 transfer="$RUNNER_TEMP/wivre-transfer" inputs="$RUNNER_TEMP/wivre-input"
    [[ "$RUNNER_ENVIRONMENT" == github-hosted ]] || return 1
    mkdir -p "$transfer"
    if [[ "$part" == join ]]; then
        python3 -B scripts/wivre/candidate_parts.py join all "$OUT" "$inputs" || return 1
        kit
        return
    fi
    if [[ "$part" == web ]]; then
        candidate_web || return 1
        snapshot_web "$OUT/web-assets" || return 1
    else
        python3 -B scripts/wivre/candidate_parts.py restore web "$OUT" "$inputs" || return 1
        restore_web "$OUT/web-assets" || return 1
        case "$part" in
            linux)
                check browser-deps pnpm --dir frontend install --frozen-lockfile || return 1
                # Reuse the browser job's dependencies for the UI unit suite.
                # This keeps the shared asset build off the critical path of another web run.
                check web-unit env TZ=America/New_York pnpm --dir frontend exec node --test 'src/**/*.test.mjs' || return 1
                plugin_tools || return 1
                server || return 1
                desktop || return 1
                native_tests
                integration ;;
            mobile)
                check mobile-library bash scripts/wivre/android-gateway.sh || return 1
                android || return 1 ;;
            portable) portable || return 1 ;;
            *) return 2 ;;
        esac
    fi
    ((failed == 0)) || return 1
    if ! git diff --quiet || ! git diff --cached --quiet; then
        echo "::error::The $part build changed tracked source files. Refresh the generated files before packaging."
        git diff --stat HEAD
        return 1
    fi
    python3 -B scripts/wivre/candidate_parts.py pack "$part" "$OUT" "$transfer"
}

candidate() {
    if [[ -n ${WIVRE_PART:-} ]]; then
        candidate_part "$WIVRE_PART"
        return
    fi
    candidate_web || return 1
    plugin_tools || return 1
    server || return 1
    desktop || return 1
    native_tests
    integration
    ((failed == 0)) || return 1
    check mobile-library bash scripts/wivre/android-gateway.sh || return 1
    android || return 1
    ((failed == 0)) || return 1
    portable || return 1
    ((failed == 0)) || return 1
    kit
}

case "$phase" in
    mobile)
        pack_web || exit 1
        check mobile-library bash scripts/wivre/android-gateway.sh || exit 1
        android || exit 1
        ;;
    interface)
        pack_web || exit 1
        check codex-editor pnpm --dir frontend exec playwright test --config=playwright.interactions.config.ts \
            codex-channel.spec.ts --reporter=list --output="$OUT/codex-panel" || :
        check mobile-lifecycle go test -mod=readonly -count=1 -timeout 3m ./internal/mobile || :
        server || exit 1
        check accessibility node scripts/wivre/browser-smoke.mjs "$OUT/wivre" "$OUT/accessibility" --audit || :
        ;;
    candidate) candidate ;;
    bindings) bindings ;;
    prepare) bindings || exit 1; plugin_tools ;;
    tools) plugin_tools || exit 1; check catalog-preview catalog_candidate ;;
    clients) source_snapshot || failed=1; web || failed=1; android || failed=1 ;;
    web) web ;;
    android) android ;;
    backend) offline_go ;;
    storage-lab) storage_lab || exit 1 ;;
    replay) matched_replay || exit 1 ;;
    replay-volume) matched_replay volume || exit 1 ;;
    replay-client) matched_client client || exit 1 ;;
    replay-archive) matched_client archive || exit 1 ;;
    replay-boundary)
        mkdir -p "$OUT/evidence"
        check decode-large env GOMAXPROCS=2 GOMEMLIMIT=512MiB WIVRE_DECODE_REPORT="$OUT/evidence/frames.json" \
            go -C llm test -mod=readonly -count=1 -timeout 3m ./transformer/openai/responses -run '^TestWivreLargeCreate' || exit 1
        boundary_env=(GOMAXPROCS=2 GOMEMLIMIT=512MiB WIVRE_BOUNDARY_REPORT="$OUT/evidence/limits.json" WIVRE_RESTORE_DB="$OUT/limits.db")
        check boundary env "${boundary_env[@]}" \
            go test -mod=readonly -count=1 -v -timeout 5m ./internal/server/api -run '^TestWivre(IngressBoundary|TransformedContinuation)$' || test -s "$OUT/evidence/limits.json" || exit 1
        check cold-boundary env "${boundary_env[@]}" \
            go test -mod=readonly -count=1 -v -timeout 5m ./internal/server/orchestrator -run '^TestWivreArchiveBoundary$' || exit 1
        ;;
    storage-engines)
        mkdir -p "$OUT/evidence"
        check storage-engines bash scripts/wivre/acceptance/storage-engines.sh "$OUT/evidence" || exit 1
        ;;
    linux) pack_web || exit 1; server || exit 1; desktop || exit 1; native_tests ;;
    desktop) pack_web || exit 1; desktop ;;
    review)
        pack_web || exit 1
        server || exit 1
        plugin_tools || exit 1
        desktop || exit 1
        native_tests
        integration
        ;;
    integration) pack_web || exit 1; server || exit 1; plugin_tools || exit 1; integration ;;
    showcase)
        pack_web || exit 1
        server || exit 1
        check showcase node scripts/wivre/browser-smoke.mjs "$OUT/wivre" "$OUT/showcase" --showcase || exit 1
        ;;
    workspace|readability)
        [[ "$RUNNER_ENVIRONMENT" == github-hosted ]] || exit 1
        mkdir -p "$OUT/evidence"
        if [[ -f "$RUNNER_TEMP/wivre-packages/candidate.json" ]]; then
            web_deps || exit 1
            cp "$RUNNER_TEMP/wivre-packages/candidate.json" "$OUT/evidence/candidate.json"
            install -m 700 "$RUNNER_TEMP/wivre-packages/wivre" "$OUT/wivre"
        else
            pack_web || exit 1
            server || exit 1
        fi
        if [[ "$phase" == workspace ]]; then
            check workspace node scripts/wivre/browser-smoke.mjs "$OUT/wivre" "$OUT/workspace" --workspace --desktop-label || :
            if [[ -f docs/beta26/index.html ]]; then
                check report-preview node scripts/wivre/acceptance/preview.mjs "$OUT/evidence" || :
            fi
        else
            check readability node scripts/wivre/browser-smoke.mjs "$OUT/wivre" "$OUT/reading" --reading || :
            if [[ -s "$OUT/reading/reading.json" ]]; then cp "$OUT/reading/reading.json" "$OUT/evidence/reading.json"; fi
        fi
        ;;
    migration|history|history-10g|serial)
        if [[ "$RUNNER_ENVIRONMENT" == github-hosted && -f "$RUNNER_TEMP/wivre-packages/candidate.json" ]]; then
            mkdir -p "$OUT/evidence"
            cp "$RUNNER_TEMP/wivre-packages/candidate.json" "$OUT/evidence/candidate.json"
            install -m 700 "$RUNNER_TEMP/wivre-packages/wivre" "$OUT/wivre"
        elif [[ "$phase" == history-10g ]]; then
            echo "::error::The 10 GiB rehearsal requires a verified hosted candidate"
            exit 1
        else
            pack_web || exit 1
            server || exit 1
        fi
        migration
        ;;
    container) check image bash scripts/wivre/acceptance/container.sh "$OUT/evidence" ;;
    storage-copy)
        [[ ${RUNNER_ENVIRONMENT:-} == github-hosted ]] || exit 1
        check sqlite-copy-tests python3 -B scripts/wivre/test_storage_copy.py -v || exit 1
        check ten-gib python3 -B scripts/wivre/acceptance/storage-volume.py \
            "$OUT/evidence/storage-volume.json" --gib 10 || exit 1
        ;;
    snapshot)
        source_snapshot || exit 1
        if [[ "$RUNNER_ENVIRONMENT" == github-hosted ]]; then
            check source-register python3 -B scripts/wivre/source-changes.py --baseline "$RUNNER_TEMP/source-baseline"
        fi
        ;;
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
