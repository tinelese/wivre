#!/usr/bin/env bash
set -euo pipefail
export WIVRE_CHECK_GROUP=all
exec bash "$(dirname "$0")/migration-test.sh" "$@"
