#!/usr/bin/env bash
# A runner-local profile, never a user phone or a pre-existing virtual device.
set -euo pipefail
umask 077
export WIVRE_SIGNED_RELEASE="${WIVRE_SIGNED_RELEASE:-false}"
export WIVRE_RELEASE_UPDATE="${WIVRE_RELEASE_UPDATE:-false}"
[[ "$GITHUB_ACTIONS" == true && "$RUNNER_ENVIRONMENT" == github-hosted && $EUID != 0 ]]
export WIVRE_ANDROID_TEST_DIR="$RUNNER_TEMP/disposable-device-fixture"
export WIVRE_TEST_GATEWAY="$RUNNER_TEMP/wivre"
evidence="$RUNNER_TEMP/device-evidence"
serial=emulator-5554
adb_device=(timeout -k 5s 30s adb -s "$serial")
emulator_pid=
cleanup() {
    if [[ -n "$emulator_pid" ]]; then
        if [[ "$WIVRE_SIGNED_RELEASE" != true && "$WIVRE_RELEASE_UPDATE" != true && ! -s "$evidence/https/android-workspace.png" && ! -s "$evidence/https/android-legacy-browser.png" ]]; then
            tail -15 "$RUNNER_TEMP/emulator.log" | cut -c1-160 || :
            "${adb_device[@]}" shell getprop sys.boot_completed || :
            crash="$RUNNER_TEMP/device-frames.txt"
            timeout 12 "${adb_device[@]}" logcat -b crash -d -v threadtime -t 500 > "$crash" || :
            grep -E 'signal [0-9]|SYS_SECCOMP|syscall|Bad system call|^.*#[0-9]+ pc .*lib(wivre|c[.])' "$crash" | cut -c1-220 | head -32 || :
            cp "$crash" "$evidence/native-crash-logcat.txt" || :
            timeout 15 adb -s "$serial" shell dumpsys dropbox --print data_app_native_crash > "$evidence/native-crash-dropbox.txt" 2>/dev/null || :
            timeout 8 adb -s "$serial" shell ls -l /data/tombstones > "$RUNNER_TEMP/tombstone-access.txt" 2>&1 || :
            if grep -Eq 'Permission denied|not found' "$RUNNER_TEMP/tombstone-access.txt"; then sed -n '1,3p' "$RUNNER_TEMP/tombstone-access.txt"; fi
            symbols="$ANDROID_HOME/ndk/28.2.13676358/toolchains/llvm/prebuilt/linux-x86_64/bin/llvm-addr2line"
            lib="android/app/build/gateway/${WIVRE_DEVICE_ABI:-x86_64}/libwivre.so"
            if [[ "$API" == 24 ]]; then lib=android/app/build/gateway/x86/libwivre.so; fi
            if [[ -x "$symbols" && -s "$lib" ]]; then
                awk '/#[0-9]+ pc / && /(libwivre|base[.]apk)/ {for(i=1;i<NF;i++)if($i=="pc") print "0x" $(i+1)}' "$crash" |
                  head -16 | "$symbols" -f -C -e "$lib" | cut -c1-220 || :
            fi
            timeout 12 "${adb_device[@]}" logcat -b crash -d -v brief -t 180 \
              | grep -E 'FATAL|Process: |system_server|Exception|Caused by|Abort message|backtrace:' \
              | cut -c1-205 | tail -28 || :
            timeout 12 "${adb_device[@]}" logcat -b events -d -v brief -t 900 \
              | grep -E '(boot_progress_(start|ams_ready)|am_crash|watchdog|am_anr)' \
              | cut -c1-150 | tail -15 || :
        fi
        "${adb_device[@]}" emu kill >/dev/null 2>&1 || kill "$emulator_pid" 2>/dev/null || true
        timeout 20s tail --pid="$emulator_pid" -f /dev/null || kill -KILL "$emulator_pid" 2>/dev/null || :
        wait "$emulator_pid" || :
    fi
    rm -rf -- "$WIVRE_ANDROID_TEST_DIR"
}
trap cleanup EXIT
mkdir -m700 "$evidence"
out="$HOME/output/$GITHUB_RUN_ID"
abi="${WIVRE_DEVICE_ABI:-x86_64}"
debug_apk="$out/android/wivre-$abi-debug.apk"
if [[ "$WIVRE_SIGNED_RELEASE" == true ]]; then
    [[ "$API" == 35 && "$abi" == x86_64 && "$WIVRE_RELEASE_UPDATE" != true ]]
    signed_apk="$RUNNER_TEMP/signed/wivre-$(python3 -B scripts/wivre/acceptance/wivre_version.py)-$abi-release.apk"
    test -s "$signed_apk"
    sha256sum "$signed_apk" | cut -c1-64 > "$evidence/signed-sha256.txt"
elif [[ "$WIVRE_RELEASE_UPDATE" == true ]]; then
    cp "$RUNNER_TEMP/wivre-packages/candidate.json" "$evidence/"
    cp "$RUNNER_TEMP/wivre-previous/candidate.json" "$evidence/previous.json"
elif [[ -n "${CANDIDATE_RUN:-}" ]]; then
    cp "$RUNNER_TEMP/wivre-packages/candidate.json" "$evidence/"
    export WIVRE_TEST_GATEWAY="$RUNNER_TEMP/wivre-packages/wivre"
    test -x "$WIVRE_TEST_GATEWAY"
    version=$(python3 -B scripts/wivre/acceptance/wivre_version.py)
    debug_apk="$RUNNER_TEMP/wivre-packages/wivre-$version-$abi-debug.apk"
    cp "$RUNNER_TEMP/wivre-packages/android-evidence.json" "$evidence/unit.json"
else
    cp "$out/logs/android-tests.log" "$evidence/unit.json"
fi
git rev-parse HEAD > "$evidence/revision.txt"
if [[ "$WIVRE_SIGNED_RELEASE" != true && "$WIVRE_RELEASE_UPDATE" != true ]]; then
    test -s "$debug_apk"
    sha256sum "$debug_apk" | cut -c1-64 > "$evidence/debug-sha256.txt"
    bash scripts/wivre/acceptance/prepare-android-fixture.sh
fi
adb start-server
if adb devices | grep -q '^emulator-5554[[:space:]]'; then
    echo "The emulator serial is in use."
    exit 1
fi
# Keep the Android 7 image within its native address and userdata sizes.
hardware=(-partition-size 8192 -memory 4096)
graphics=(-gpu swiftshader_indirect)
case "$API" in
    24) hardware=(-memory 2048 -cores 2) ;;
    35|36|37.*) graphics=(-gpu software) ;;
esac
{
    echo "image=$WIVRE_ANDROID_IMAGE"
    echo "form=${ANDROID_FORM:-phone}"
    echo "options=${hardware[*]} ${graphics[*]}"
    image_path=$(tr ";" "/" <<< "$WIVRE_ANDROID_IMAGE")
    for item in emulator "$image_path"; do
        info="$ANDROID_HOME/$item/source.properties"
        if [[ -f "$info" ]]; then
            printf '%s ' "$item"
            grep -E '^Pkg.Revision' "$info" || :
        fi
    done
} | tee "$evidence/emulator.txt"
"$ANDROID_HOME/emulator/emulator" -avd wivre-test -port 5554 "${hardware[@]}" -no-window -no-snapshot -no-audio \
    "${graphics[@]}" -no-boot-anim -accel on -camera-back none -camera-front none \
    -prop persist.sys.locale=en-US >"$RUNNER_TEMP/emulator.log" 2>&1 &
emulator_pid=$!
# Check the services used by the driver. Some images restart the framework
# after first boot while sys.boot_completed still reports one.
device_ready() {
    local shell=("${adb_device[@]}" shell)
    "${shell[@]}" getprop sys.boot_completed | tr -d '\r' | grep -qx 1 || return 1
    "${shell[@]}" pm path android | grep -q '^package:' || return 1
    "${shell[@]}" input keyevent KEYCODE_WAKEUP || return 1
    if [[ "$API" == 24 ]]; then
        "${shell[@]}" input keyevent KEYCODE_MENU || return 1
        "${shell[@]}" settings get system screen_off_timeout >/dev/null || return 1
        return 0
    fi
    "${shell[@]}" wm dismiss-keyguard || return 1
    # Prefer the active user's lifecycle reported by ActivityManager. The
    # "cmd user" interface varies across platform releases.
    local user
    user=$("${shell[@]}" am get-current-user | tr -d '\r') || return 1
    [[ "$user" =~ ^[0-9]+$ ]] || return 1
    if ! "${shell[@]}" am get-started-user-state "$user" | grep -q RUNNING_UNLOCKED &&
       ! "${shell[@]}" getprop "sys.user.$user.ce_available" | tr -d '\r' | grep -Exq '(true|1)'; then
        "${shell[@]}" dumpsys activity users | grep -Eq "#?$user:.*RUNNING_UNLOCKED" || return 1
    fi
    "${shell[@]}" settings get system screen_off_timeout >/dev/null || return 1
    "${shell[@]}" cmd uimode night no >/dev/null || return 1
    "${shell[@]}" am get-config | grep -E '^config:' >/dev/null || return 1
}
deadline=$((SECONDS+480))
required=3
if [[ "$API" == 37.* ]]; then required=13; fi
stable=0
previous=
while ((stable < required)); do
    if device_ready 2>"$RUNNER_TEMP/boot-check.log"; then
        server=$("${adb_device[@]}" shell pidof system_server | tr -d '\r') || server=
        if [[ "$API" == 24 && -z "$server" ]]; then
            server=$("${adb_device[@]}" shell ps | tr -d '\r' | awk '$NF=="system_server"{print $2}') || server=
        fi
        if [[ -n "$server" && "$server" == "$previous" ]]; then
            stable=$((stable+1))
        else
            stable=0
            previous=$server
            echo "Waiting for a stable Android framework process ($server)"
            if ((SECONDS > 105)) && "${adb_device[@]}" logcat -b crash -d -v brief \
                | grep -F 'Abort message:' | grep -F 'hasReadColorBufferDma' >/dev/null; then
                echo "Emulator graphics failed before the app was installed."
                exit 1
            fi
        fi
    else
        stable=0
    fi
    if ! kill -0 "$emulator_pid" 2>/dev/null || ((SECONDS > deadline)); then
        tail -12 "$RUNNER_TEMP/boot-check.log" | cut -c1-155
        "${adb_device[@]}" shell getprop init.svc.bootanim || :
        "${adb_device[@]}" shell getprop init.svc.zygote || :
        "${adb_device[@]}" shell getprop sys.boot_completed || :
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
sdk=$("${adb_device[@]}" shell getprop ro.build.version.sdk | tr -d '\r')
[[ "$sdk" == "${API%%.*}" ]]
{
    echo "sdk=$sdk"
    "${adb_device[@]}" shell wm size
    "${adb_device[@]}" shell wm density
    "${adb_device[@]}" shell dumpsys webviewupdate | grep -F 'Current WebView package' || :
} >> "$evidence/emulator.txt"
options=(--serial "$serial" --port 5037)
if [[ "$WIVRE_SIGNED_RELEASE" == true ]]; then
    export PATH="$ANDROID_HOME/build-tools/37.0.0:$PATH"
    python3 -B scripts/wivre/acceptance/android-release-update.py "$signed_apk" "$evidence/signed" "${options[@]}"
elif [[ "$WIVRE_RELEASE_UPDATE" == true ]]; then
    export PATH="$ANDROID_HOME/build-tools/37.0.0:$PATH"
    python3 -B scripts/wivre/acceptance/android-release-update.py \
        "$RUNNER_TEMP/wivre-previous/"*"-release-unsigned.apk" "$evidence/release" "${options[@]}"
else
    if ! python3 -B scripts/wivre/acceptance/android-smoke.py "$debug_apk" \
        "$evidence/debug" "${options[@]}"; then
        "${adb_device[@]}" exec-out screencap -p >"$evidence/failure.png" || :
        exit 1
    fi
    python3 -B scripts/wivre/acceptance/android-https.py "$WIVRE_ANDROID_TEST_DIR/fixture.apk" \
        "$evidence/https" "${options[@]}"
    test -s "$evidence/debug/android.json" && test -s "$evidence/https/android.json"
    if [[ "$API" == 24 || "$API" == 30 ]]; then
        test -s "$evidence/https/android-legacy-browser.png"
    else
        test -s "$evidence/https/android-workspace.png"
    fi
fi

# Fail on a crash even if a restarted framework briefly let the UI test finish.
if [[ "$API" == 37.* ]]; then
    "${adb_device[@]}" logcat -b crash -d -v brief > "$RUNNER_TEMP/device-crashes.txt"
    if grep -q 'hasReadColorBufferDma' "$RUNNER_TEMP/device-crashes.txt"; then
        echo "::error::The guest renderer aborted during the device checks"
        exit 1
    fi
fi
