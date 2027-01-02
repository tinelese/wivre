#!/usr/bin/env bash
# Install only into an isolated, disposable home under a non-root account.
set -euo pipefail

if [[ $EUID = 0 || $# != 1 ]]; then
  echo "Run as an unprivileged test user with the Linux build directory as the only argument." >&2
  exit 2
fi

build_dir=$(realpath "$1")
archives=("$build_dir"/wivre-desktop-*-linux-amd64.tar.gz)
[[ ${#archives[@]} == 1 && -f "${archives[0]}" ]]
[[ -f "$build_dir/install.sh" && -x "$build_dir/wivre-desktop" ]]
test_root=$(mktemp -d -t wivre-install-XXXXXXXX)
trap 'rm -rf -- "$test_root"' EXIT

export HOME="$test_root/home"
export XDG_DATA_HOME="$HOME/.local/share"
export XDG_CONFIG_HOME="$HOME/.config"
export XDG_CACHE_HOME="$HOME/.cache"
export XDG_STATE_HOME="$HOME/.local/state"
export XDG_RUNTIME_DIR="$test_root/run"
unset DBUS_SESSION_BUS_ADDRESS DISPLAY WAYLAND_DISPLAY
mkdir -m 700 -p "$HOME" "$XDG_RUNTIME_DIR" "$XDG_CONFIG_HOME/wivre-desktop"
profile="$XDG_CONFIG_HOME/wivre-desktop/retained.txt"
printf '%s\n' 'fixture' > "$profile"

app="$HOME/.local/wivre-desktop.app"
shortcut="$XDG_DATA_HOME/applications/wivre-desktop.desktop"
for attempt in install reinstall; do
  sh "$build_dir/install.sh" "${archives[0]}"
  cmp "$build_dir/wivre-desktop" "$app/wivre-desktop"
  test -x "$app/wivre-desktop"
  test -s "$app/wivre-desktop.png"
  grep -Fxq "Exec=\"$app/wivre-desktop\" %U" "$shortcut"
  grep -Fxq 'MimeType=x-scheme-handler/wivre;' "$shortcut"
  grep -Fq "Icon=$app/wivre-desktop.png" "$shortcut"
  test "$(cat "$profile")" = fixture
  echo "PASS $attempt executable, desktop entry, icon and retained preferences"
done

sh "$build_dir/install.sh" --uninstall
test ! -e "$app"
test ! -e "$shortcut"
test "$(cat "$profile")" = fixture
echo 'PASS uninstall with retained profile'
