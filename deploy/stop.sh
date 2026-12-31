#!/usr/bin/env bash
set -euo pipefail
if [[ ${1:-} == --help || ${1:-} == -h ]]; then
    printf 'Usage  stop.sh [--force]\nStop only the CLI gateway recorded in WIVRE_HOME.\n'
    exit 0
fi
base=${WIVRE_HOME:-"$HOME/.config/wivre"}
bin=${WIVRE_BIN_DIR:-"$HOME/.local/bin"}
if [[ -z ${WIVRE_BIN_DIR:-} && -x /usr/local/bin/wivre ]]; then bin=/usr/local/bin; fi
pidfile="$base/wivre.pid"
if [[ ! -s "$pidfile" ]]; then echo 'No managed CLI gateway.'; exit 0; fi
pid=$(cat "$pidfile")
[[ "$pid" =~ ^[1-9][0-9]*$ && $pid -gt 1 ]] || { echo 'Invalid gateway PID.' >&2; exit 1; }
if ! kill -0 "$pid" 2>/dev/null; then echo 'Gateway is already stopped.'; exit 0; fi
verify_target() {
    if [[ -e /proc/$pid/exe ]]; then
        [[ /proc/$pid/exe -ef $bin/wivre && /proc/$pid/cwd -ef $base ]]
    else
        local command
        command=$(ps -p "$pid" -o command=)
        [[ "$command" == "$bin/wivre serve" || "$command" == "$bin/wivre" ]]
    fi
}
verify_target || { echo 'PID does not identify this CLI gateway.' >&2; exit 1; }
kill -TERM "$pid"
for ((i=0; i<140; i++)); do
    if ! kill -0 "$pid" 2>/dev/null || [[ ! -s "$pidfile" ]]; then echo 'Gateway stopped.'; exit 0; fi
    sleep 0.25
done
if [[ ${1:-} == --force && -s "$pidfile" && $(cat "$pidfile") == "$pid" ]] && verify_target; then
    kill -KILL "$pid"
    echo 'Forced the managed process to stop. Check the database before restarting.' >&2
    exit 0
fi
echo 'Gateway is still shutting down. Check wivre.log.' >&2
exit 1
