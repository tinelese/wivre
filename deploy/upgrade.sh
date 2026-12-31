#!/usr/bin/env bash
set -euo pipefail
# Keep the original data directory intact. Stop and snapshot the old installation first.
exec bash "$(dirname "$0")/install.sh" --upgrade "$@"
