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
# Check the services used by the driver. Some images restart the framework
# after first boot while sys.boot_completed still reports one.
device_ready() {
    local shell=("${adb_device[@]}" shell)
    "${shell[@]}" getprop sys.boot_completed | tr -d '\r' | grep -qx 1 || return 1
    "${shell[@]}" pm path android | grep -q '^package:' || return 1
    "${shell[@]}" input keyevent KEYCODE_WAKEUP || return 1
    "${shell[@]}" wm dismiss-keyguard || return 1
    # Prefer the active user's lifecycle reported by ActivityManager. The
    # "cmd user" interface varies across platform releases.
    local user
    user=$("${shell[@]}" am get-current-user | tr -d '\r') || return 1
    [[ "$user" =~ ^[0-9]+$ ]] || return 1
    if ! "${shell[@]}" am get-started-user-state "$user" | grep -q RUNNING_UNLOCKED &&
       ! "${shell[@]}" getprop "sys.user.$user.ce_available" | tr -d '\r' | grep -Eq '^(true|1)
    "${shell[@]}" settings get system screen_off_timeout >/dev/null || return 1
}
deadline=$((SECONDS+480))
until device_ready 2>"$RUNNER_TEMP/boot-check.log"; do
    if ! kill -0 "$emulator_pid" 2>/dev/null || ((SECONDS > deadline)); then
        tail -12 "$RUNNER_TEMP/boot-check.log" | cut -c1-155
        tail -24 "$RUNNER_TEMP/emulator.log" | cut -c1-155
        "${adb_device[@]}" shell am get-started-user-state 0 || :
        "${adb_device[@]}" shell getprop sys.boot_completed || :
        "${adb_device[@]}" shell dumpsys activity users | grep -E "RUNNING_|[Ss]tarted users" | head -12 || :
        "${adb_device[@]}" shell df -k /data || :
        exit 1
    fi
    sleep 4
done
"${adb_device[@]}" shell df -k /data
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
; then
        "${shell[@]}" dumpsys activity users | grep -Eq "#?$user:.*RUNNING_UNLOCKED" || return 1
    fi
    "${shell[@]}" settings get system screen_off_timeout >/dev/null || return 1
}
deadline=$((SECONDS+480))
until device_ready 2>"$RUNNER_TEMP/boot-check.log"; do
    if ! kill -0 "$emulator_pid" 2>/dev/null || ((SECONDS > deadline)); then
        tail -12 "$RUNNER_TEMP/boot-check.log" | cut -c1-155
        tail -24 "$RUNNER_TEMP/emulator.log" | cut -c1-155
        "${adb_device[@]}" shell df -k /data || :
        exit 1
    fi
    sleep 4
done
"${adb_device[@]}" shell df -k /data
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
