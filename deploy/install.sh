#!/usr/bin/env bash
# Install the official command-line tools. Never start or terminate a gateway here.
set -euo pipefail
umask 077
home=${WIVRE_HOME:-"$HOME/.config/wivre"}
bin=${WIVRE_BIN_DIR:-"$HOME/.local/bin"}
if [[ -z ${WIVRE_BIN_DIR:-} && ( -e /usr/local/bin/wivre || $EUID == 0 ) ]]; then bin=/usr/local/bin; fi
tag=${WIVRE_VERSION:-}
repo=https://github.com/tinelese/wivre
upgrade=false
beta=false
fail() { printf 'wivre  ·  %s\n' "$1" >&2; exit 1; }
for opt in "$@"; do
    case $opt in
        --upgrade) upgrade=true ;;
        --beta|-b) beta=true ;;
        --yes|-y|--verbose|-v|--force|-f) ;; # Historical unattended upgrade switches.
        -h|--help)
            printf '%s\n' 'Usage  install.sh [vX.Y.Z[-betaN] | --beta]' \
                'Installs wivre and wivre-plugin. The default is the latest stable release.' \
                'WIVRE_BIN_DIR and WIVRE_HOME select the binary and data directories.'
            exit 0 ;;
        [0-9]*|v[0-9]*) tag=$opt ;;
        *) fail "Unsupported option. Use --help for usage." ;;
    esac
done
if [[ -n ${SUDO_USER:-} && $SUDO_USER != root ]]; then
    fail 'Run as the intended user. Set WIVRE_BIN_DIR to a writable directory if needed.'
fi
case $(uname -s) in Linux) os=linux ;; Darwin) os=darwin ;; *) fail 'Use Linux or macOS.' ;; esac
case $(uname -m) in x86_64|amd64) arch=amd64 ;; arm64|aarch64) arch=arm64 ;; *) fail 'Unsupported architecture.' ;; esac
if [[ -z $tag ]]; then
    api=https://api.github.com/repos/tinelese/wivre/releases
    if [[ $beta == true ]]; then
        command -v jq >/dev/null || fail 'Use a specific version or install jq for --beta.'
        tag=$(curl -fsSL --proto '=https' --retry 2 "$api?per_page=100" |
            jq -r '[.[]|select(.draft==false and (.tag_name|test("^v[0-9]+\\.[0-9]+\\.[0-9]+(-beta[0-9]+)?$")))][0].tag_name // empty')
    else
        resolved=$(curl -fsSL --proto '=https' --retry 2 -o /dev/null -w '%{url_effective}' "$repo/releases/latest")
        tag=${resolved##*/}
    fi
fi
tag=v${tag#v}
[[ "$tag" =~ ^v[0-9]+\.[0-9]+\.[0-9]+(-beta[0-9]+)?$ ]] || fail 'No release found. Try --beta or choose an exact version.'
archive=wivre-cli-${tag#v}-$os-$arch.tar.gz
scratch=$(mktemp -d)
trap 'rm -rf -- "$scratch"' EXIT
for name in "$archive" SHA256SUMS; do
    if [[ -n ${WIVRE_ARTIFACT_DIR:-} ]]; then
        cp "$WIVRE_ARTIFACT_DIR/$name" "$scratch/$name"
    else
        curl -fsSL --proto '=https' --retry 2 --output "$scratch/$name" "$repo/releases/download/$tag/$name"
    fi
done
expected=$(awk -v file="$archive" '$2==file {print $1}' "$scratch/SHA256SUMS")
[[ $expected =~ ^[0-9a-f]{64}$ ]] || fail 'Missing or ambiguous SHA-256 entry.'
if command -v sha256sum >/dev/null; then hash=(sha256sum); else hash=(shasum -a 256); fi
actual=$("${hash[@]}" "$scratch/$archive" | awk '{print $1}')
[[ "$actual" == "$expected" ]] || fail 'Archive checksum mismatch.'
tar -xzf "$scratch/$archive" -C "$scratch" wivre wivre-plugin
for tool in wivre wivre-plugin; do
    [[ -x $scratch/$tool && -f $scratch/$tool && ! -L $scratch/$tool ]] || fail "Missing executable $tool."
    [[ ! -L $bin/$tool && ! -d $bin/$tool ]] || fail "Use a regular file path for $tool."
done
[[ $("$scratch/wivre" version) == "$tag" ]] || fail 'Unexpected version in archive.'
if [[ $upgrade == true ]]; then
    [[ -x "$bin/wivre" ]] || fail 'No installation to upgrade. Use install.sh.'
    [[ ! -s "$home/wivre.pid" ]] || fail 'Stop the running gateway first.'
else
    [[ ! -e $bin/wivre && ! -e $bin/wivre-plugin ]] || fail 'An installation already exists. Back up your data and use upgrade.sh.'
fi
mkdir -p "$bin" "$home"
[[ -w $bin ]] || fail 'Use a writable WIVRE_BIN_DIR.'
if [[ $upgrade == false ]]; then
    if ! compgen -G "$home/config.*" >/dev/null; then (cd "$home" && "$scratch/wivre" init); fi
fi
(cd "$home" && "$scratch/wivre" config validate)
stage=$(mktemp -d "$bin/.wivre-XXXXXXXX")
trap 'rm -rf -- "$scratch" "$stage"' EXIT
for tool in wivre wivre-plugin; do install -m 755 "$scratch/$tool" "$stage/$tool"; done
for tool in wivre wivre-plugin; do
    if [[ -f "$bin/$tool" ]]; then cp -p "$bin/$tool" "$stage/$tool.previous"; fi
done
for tool in wivre wivre-plugin; do
    if [[ -f "$stage/$tool.previous" ]]; then mv -f "$stage/$tool.previous" "$bin/$tool.previous"; fi
    mv -f "$stage/$tool" "$bin/$tool"
done
printf '\nWivre  %s   ·   %s / %s\n\n  cd %q\n  %q serve\n' "$tag" "$os" "$arch" "$home" "$bin/wivre"
