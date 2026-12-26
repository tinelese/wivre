#!/usr/bin/env bash
# A runner-local profile, never a user phone or a pre-existing virtual device.
set -euo pipefail
umask 077
[[ "$GITHUB_ACTIONS" == true && "$RUNNER_ENVIRONMENT" == github-hosted && $EUID != 0 ]]
export WIVRE_ANDROID_TEST_DIR="$RUNNER_TEMP/disposable-device-fixture"
export WIVRE_TEST_GATEWAY="$RUNNER_TEMP/wivre"
evidence="$RUNNER_TEMP/device-evidence"
serial=emulator-5586
adb_device=(adb -s "$serial")
emulator_pid=
cleanup() {
    if [[ -n "$emulator_pid" ]]; then
        "${adb_device[@]}" emu kill >/dev/null 2>&1 || kill "$emulator_pid" 2>/dev/null || true
        wait "$emulator_pid" || :
    fi
    rm -rf -- "$WIVRE_ANDROID_TEST_DIR"
}
trap cleanup EXIT
mkdir -m700 "$evidence"
out="$HOME/output/$GITHUB_RUN_ID"
cp "$out/logs/android-tests.log" "$evidence/unit.json"
git rev-parse HEAD > "$evidence/revision.txt"
bash scripts/wivre/acceptance/prepare-android-fixture.sh
adb start-server
if adb devices | grep -q '^emulator-5586[[:space:]]'; then
    echo "The emulator serial is in use."
    exit 1
fi
"$ANDROID_HOME/emulator/emulator" -avd wivre-test -port 5586 -partition-size 8192 -no-window -no-snapshot -no-audio \
    -gpu swiftshader_indirect -no-boot-anim -accel on -camera-back none -camera-front none \
    -prop persist.sys.locale=en-US >"$RUNNER_TEMP/emulator.log" 2>&1 &
emulator_pid=$!
deadline=$((SECONDS+480))
while [[ "$("${adb_device[@]}" shell getprop sys.boot_completed 2>/dev/null | tr -d '\r' || :)" != 1 ]]; do
    if ! kill -0 "$emulator_pid" 2>/dev/null || ((SECONDS > deadline)); then
        tail -32 "$RUNNER_TEMP/emulator.log" | cut -c1-155
        exit 1
    fi
    sleep 4
done
"${adb_device[@]}" shell input keyevent KEYCODE_WAKEUP
"${adb_device[@]}" shell wm dismiss-keyguard
# The boot property can be set while the package manager is still mounting user storage.
deadline=$((SECONDS+120))
until "${adb_device[@]}" shell cmd user is-user-unlocked 0 2>/dev/null | tr -d '\r' | grep -qx true; do
    if ((SECONDS > deadline)); then echo "User storage was not unlocked"; exit 1; fi
    sleep 3
done
"${adb_device[@]}" shell df -k /data
"${adb_device[@]}" shell pm path android
"${adb_device[@]}" shell settings put system screen_off_timeout 3600000
for anim in window_animation_scale transition_animation_scale animator_duration_scale; do
    "${adb_device[@]}" shell settings put global "$anim" 0
done
"${adb_device[@]}" shell getprop ro.build.version.release
"${adb_device[@]}" shell getprop ro.build.version.sdk
options=(--serial "$serial" --port 5037)
if ! python3 -B scripts/wivre/acceptance/android-smoke.py "$out/android/wivre-debug.apk" \
    "$evidence/debug" "${options[@]}"; then
    "${adb_device[@]}" exec-out screencap -p >"$evidence/failure.png" || :
    exit 1
fi
python3 -B scripts/wivre/acceptance/android-https.py "$WIVRE_ANDROID_TEST_DIR/fixture.apk" \
    "$evidence/https" "${options[@]}"
test -s "$evidence/debug/android.json" && test -s "$evidence/https/android.json"
test -s "$evidence/https/android-workspace.png"
