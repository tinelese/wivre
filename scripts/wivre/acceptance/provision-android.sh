#!/usr/bin/env bash
set -euo pipefail
test -c /dev/kvm || { echo "::error::A hosted runner with KVM is required"; exit 1; }
if ! [[ -w /dev/kvm && -r /dev/kvm ]]; then
  sudo chgrp "$(id -gn)" /dev/kvm
  sudo chmod g+rw /dev/kvm
fi
if [[ "$ANDROID_FORM" == tablet && "$API" != 35 ]]; then
  echo '::error::Tablet verification requires the API 35 image.'
  exit 2
fi
tools="$ANDROID_HOME/cmdline-tools/latest/bin"
model=pixel_6
case "$API" in
  24) image="system-images;android-24;google_apis;x86"; model=pixel_2_xl ;;
  30|35|36) image="system-images;android-$API;google_apis;x86_64" ;;
  # The google_apis 37.0 compositor aborts during host readback.
  # ATD can deliver a black frame after a successful interaction.
  37.0|37.2) image="system-images;android-$API;default;x86_64" ;;
  *) exit 2 ;;
esac
"$tools/sdkmanager" "cmdline-tools;24.0"
tools="$ANDROID_HOME/cmdline-tools/24.0/bin"
"$tools/sdkmanager" "platforms;android-37.0" "build-tools;37.0.0" "emulator" "platform-tools" "$image"
echo "WIVRE_ANDROID_IMAGE=$image" >> "$GITHUB_ENV"
export ANDROID_AVD_HOME="$RUNNER_TEMP/wivre-avd"
mkdir -p "$ANDROID_AVD_HOME"
profile="$ANDROID_AVD_HOME/wivre-test.avd"
"$tools/avdmanager" create avd -n wivre-test -k "$image" -d "$model" -p "$profile" <<< no
test -s "$profile/config.ini"
if [[ "$ANDROID_FORM" == tablet ]]; then
  # Start with a native 800×1280 dp display. Keep the physical panel
  # and its density constant for the entire emulator session.
  sed -i '/^hw\.lcd\.\(width\|height\|density\)[[:space:]]*=/d' "$profile/config.ini"
  printf '\nhw.lcd.width=1200\nhw.lcd.height=1920\nhw.lcd.density=240\n' >> "$profile/config.ini"
fi
sed -i '/^disk\.dataPartition\.size[[:space:]]*=/d' "$profile/config.ini"
if [[ "$API" != 24 ]]; then
  printf '\ndisk.dataPartition.size=8G\n' >> "$profile/config.ini"
fi
if [[ ! -e "$ANDROID_AVD_HOME/wivre-test.ini" ]]; then
  printf 'avd.ini.encoding=UTF-8\npath=%s\ntarget=android-%s\n' "$profile" "$API" > "$ANDROID_AVD_HOME/wivre-test.ini"
fi
grep '^target=' "$ANDROID_AVD_HOME/wivre-test.ini"
echo "ANDROID_AVD_HOME=$ANDROID_AVD_HOME" >> "$GITHUB_ENV"
test -x "$ANDROID_HOME/emulator/emulator"
"$ANDROID_HOME/emulator/emulator" -list-avds | grep -Fx wivre-test
"$ANDROID_HOME/emulator/emulator" -accel-check
echo "$ANDROID_HOME/platform-tools" >> "$GITHUB_PATH"
df -h .
