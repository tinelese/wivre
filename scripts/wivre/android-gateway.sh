#!/usr/bin/env bash
# Build the gateway with the same modules used by the desktop and CLI.
set -euo pipefail
: "${ANDROID_HOME:?An Android SDK with NDK r28c is required}"
ndk="${ANDROID_NDK_HOME_OVERRIDE:-$ANDROID_HOME/ndk/28.2.13676358}"
bin="$ndk/toolchains/llvm/prebuilt/linux-x86_64/bin"
root=$PWD/android/app/build/gateway
mkdir -p "$root"
export CGO_ENABLED=1 GOOS=android
for target in arm64:arm64-v8a:aarch64 amd64:x86_64:x86_64; do
    IFS=: read -r arch abi tool <<< "$target"
    export GOARCH="$arch" CC="$bin/${tool}-linux-android24-clang"
    [[ -x "$CC" ]] || { echo "Missing NDK compiler for $abi" >&2; exit 1; }
    echo "Android $abi"
    mkdir -p "$root/$abi"
    outfile="$root/$abi/libwivre.so"
    go build -mod=readonly -tags=nomsgpack -trimpath -buildmode=c-shared -ldflags="-s -w -X github.com/tinelese/wivre/internal/build.Commit=$GITHUB_SHA" -o "$outfile" ./cmd/wivre-android
    rm -f "$root/$abi/libwivre.h"
    "$bin/llvm-readelf" --dyn-syms --wide "$outfile" | grep -F 'Java_io_github_tinelese_wivre_GatewayService_nativeOpen'
    "$bin/llvm-readelf" -l "$outfile" | awk '/LOAD / {if ($NF!="0x4000" && $NF!="0x10000") exit 1; seen=1} END {if(!seen)exit 1}'
    du -h "$outfile"
done
