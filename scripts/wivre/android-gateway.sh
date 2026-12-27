#!/usr/bin/env bash
# Build the gateway with the same modules used by the desktop and CLI.
set -euo pipefail
: "${ANDROID_HOME:?An Android SDK with NDK r28c is required}"
ndk="${ANDROID_NDK_HOME_OVERRIDE:-$ANDROID_HOME/ndk/28.2.13676358}"
bin="$ndk/toolchains/llvm/prebuilt/linux-x86_64/bin"
export CGO_ENABLED=1 GOOS=android
for target in arm64:arm64-v8a:aarch64 amd64:x86_64:x86_64; do
    IFS=: read -r arch abi tool <<< "$target"
    export GOARCH="$arch" CC="$bin/${tool}-linux-android24-clang"
    [[ -x "$CC" ]] || { echo "Missing NDK compiler for $abi" >&2; exit 1; }
    echo "Android $abi"
    go build -mod=readonly -tags=nomsgpack ./internal/server
done
