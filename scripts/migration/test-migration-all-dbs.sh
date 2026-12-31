#!/usr/bin/env bash
set -euo pipefail
export WIVRE_CHECK_GROUP=engines
exec bash "$(dirname "$0")/migration-test.sh" "$@"
