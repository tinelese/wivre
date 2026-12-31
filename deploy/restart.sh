#!/usr/bin/env bash
set -euo pipefail
scripts=$(cd "$(dirname "$0")" && pwd)
case "${1:-}" in
    --help|-h) echo 'Usage  restart.sh [--force]'; exit 0 ;;
    --force|'') ;;
    *) exit 2 ;;
esac
bash "$scripts/stop.sh" "$@"
exec bash "$scripts/start.sh"
