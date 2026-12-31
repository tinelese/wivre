#!/usr/bin/env bash
set -euo pipefail
release=${1:-wivre}
namespace=${2:-default}
if [[ $# -ge 2 ]]; then shift 2; else shift "$#"; fi
chart=$(cd "$(dirname "$0")" && pwd)
helm install "$release" "$chart" --namespace "$namespace" --create-namespace --wait --timeout 10m "$@"
