#!/usr/bin/env bash
set -euo pipefail
umask 077
if [[ ${1:-} == --help || ${1:-} == -h ]]; then
    printf 'Usage  start.sh\nStart one CLI gateway in WIVRE_HOME.\n'
    exit 0
fi
base=${WIVRE_HOME:-"$HOME/.config/wivre"}
bin=${WIVRE_BIN_DIR:-"$HOME/.local/bin"}
if [[ -z ${WIVRE_BIN_DIR:-} && -x /usr/local/bin/wivre ]]; then bin=/usr/local/bin; fi
exe="$bin/wivre"
[[ -x $exe && -d $base ]] || { echo 'Install the CLI first.' >&2; exit 1; }
cd "$base"
if [[ -s wivre.pid ]]; then
    pid=$(cat wivre.pid)
    if [[ "$pid" =~ ^[1-9][0-9]*$ ]] && kill -0 "$pid" 2>/dev/null; then
        echo 'This profile already has a running process.' >&2
        exit 1
    fi
fi
"$exe" config validate
unset WIVRE_URL
export WIVRE_SERVER_PID_FILE="$PWD/wivre.pid"
nohup "$exe" serve >> wivre.log 2>&1 </dev/null &
pid=$!
for ((i=0; i<100; i++)); do
    if ! kill -0 "$pid" 2>/dev/null; then break; fi
    if [[ -s wivre.pid && $(cat wivre.pid) == "$pid" ]] && "$exe" status --timeout 1s 2>/dev/null; then exit 0; fi
    sleep 0.3
done
echo 'Could not confirm startup. Check wivre.log and the configured listener.' >&2
exit 1
