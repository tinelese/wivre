#!/usr/bin/env bash
# Build the gateway with the same modules used by the desktop and CLI.
set -euo pipefail
: "${ANDROID_HOME:?An Android SDK with NDK r28c is required}"
ndk="${ANDROID_NDK_HOME_OVERRIDE:-$ANDROID_HOME/ndk/28.2.13676358}"
bin="$ndk/toolchains/llvm/prebuilt/linux-x86_64/bin"
root=$PWD/android/app/build/gateway
mkdir -p "$root"
overlay_dir=$(mktemp -d /tmp/wivre-libc-overlay.XXXXXX)
trap 'rm -rf -- "$overlay_dir"' EXIT
export CGO_ENABLED=1 GOOS=android
targets=(arm64:arm64-v8a:aarch64 amd64:x86_64:x86_64 arm:armeabi-v7a:armv7a 386:x86:i686)
case "${WIVRE_DEVICE_ABI:-}" in
    arm64|arm64-v8a) targets=(arm64:arm64-v8a:aarch64) ;;
    x86_64) targets=(amd64:x86_64:x86_64) ;;
    x86) targets=(386:x86:i686) ;;
    legacy) targets=(386:x86:i686 arm:armeabi-v7a:armv7a) ;;
    '') ;;
    *) exit 2 ;;
esac
for target in "${targets[@]}"; do
    IFS=: read -r arch abi tool <<< "$target"
    export GOARCH="$arch" CC="$bin/${tool}-linux-android24-clang"
    if [[ "$arch" == arm ]]; then export CC="$bin/armv7a-linux-androideabi24-clang" GOARM=7; fi
    [[ -x "$CC" ]] || { echo "Missing NDK compiler for $abi" >&2; exit 1; }
    echo "Android $abi"
    mkdir -p "$root/$abi"
    outfile="$root/$abi/libwivre.so"
    flags=()
    if [[ "$arch" == arm || "$arch" == 386 ]]; then
        modfile=$(python3 -B scripts/wivre/android-32-modfile.py)
        flags+=("-modfile=$modfile" "-overlay=$RUNNER_TEMP/wivre-ent32/nodes.json")
    elif [[ "$arch" == amd64 ]]; then
        go mod download modernc.org/libc
        libc_dir=$(go list -m -f '{{.Dir}}' modernc.org/libc)
        test -n "$libc_dir" && test -s "$libc_dir/ccgo_linux_amd64.go"
        patched_libc_dir="$overlay_dir/libc"
        mkdir -p "$patched_libc_dir"
        cp -R "$libc_dir/." "$patched_libc_dir/"
        chmod -R u+w "$patched_libc_dir"
        # Android's x86_64 seccomp denies legacy stat, lstat, unlink, and rmdir syscalls.
        python3 -B scripts/wivre/patch-modernc-android-libc.py \
            "$patched_libc_dir/ccgo_linux_amd64.go"
        amd64_modfile="$overlay_dir/android-amd64.mod"
        cp go.mod "$amd64_modfile"
        cp go.sum "$overlay_dir/android-amd64.sum"
        go mod edit -modfile="$amd64_modfile" \
            "-replace=modernc.org/libc=$patched_libc_dir"
        flags+=("-modfile=$amd64_modfile")
    fi
    strip="-s -w"
    if [[ "${GITHUB_WORKFLOW:-}" == *Android* ]]; then strip=""; fi
    # APS2 packs the dynamic relocations and is supported from Android API 23.
    go build "${flags[@]}" -mod=readonly -tags=nomsgpack -trimpath -buildmode=c-shared -ldflags="$strip -extldflags=-Wl,--pack-dyn-relocs=android -X github.com/tinelese/wivre/internal/build.Commit=${GITHUB_SHA:-$(git rev-parse HEAD)}" -o "$outfile" ./cmd/wivre-android
    rm -f "$root/$abi/libwivre.h"
    "$bin/llvm-readelf" -l "$outfile" | grep 'LOAD '
    "$bin/llvm-readelf" --dyn-syms --wide "$outfile" | grep -F 'Java_io_github_tinelese_wivre_GatewayService_nativeOpen'
    "$bin/llvm-readelf" -l "$outfile" | awk '/LOAD / {if ($NF!="0x4000" && $NF!="0x10000" && ENVIRON["GOARCH"]!="386" && ENVIRON["GOARCH"]!="arm") exit 1; seen=1} END {if(!seen)exit 1}'
    "$bin/llvm-readelf" -d "$outfile" | awk '/\(ANDROID_RELA?\)/ {seen=1; print} END {if (!seen) exit 1}'
    du -h "$outfile"
done
