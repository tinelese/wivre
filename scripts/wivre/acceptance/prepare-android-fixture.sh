#!/usr/bin/env bash
# Disposable Android HTTPS test variant. No edits to the original app or system trust.
set -euo pipefail
umask 077
if [ "$(id -u)" -eq 0 ] || [ ! -f android/app/build.gradle ];then
  echo 'Run as an ordinary user from the Wivre source root.' >&2
  exit 2
fi
: "${WIVRE_ANDROID_TEST_DIR:?Use a new private directory outside the source checkout}"
case "$WIVRE_ANDROID_TEST_DIR" in
  /*) ;;
  *) echo 'Use an absolute path.' >&2;exit 2 ;;
esac
qa=$WIVRE_ANDROID_TEST_DIR
mkdir -m 700 -- "$qa"
root=$PWD
work=$(mktemp -d "$qa/build-XXXXXXXX")
trap 'rm -rf -- "$work"' EXIT
mkdir -p "$work/android/app" "$work/internal/build"
cp -Rp android/{gradle,gradle.properties,build.gradle,settings.gradle,gradlew} "$work/android/"
cp -Rp android/app/{build.gradle,proguard-rules.pro,src} "$work/android/app/"
cp "$root/internal/build/VERSION" "$work/internal/build/VERSION"
cd "$qa"
openssl req -new -newkey rsa:2048 -x509 -noenc -days 2 -subj "/CN=Local Wivre QA" -addext "subjectAltName=IP:127.0.0.1" -addext "basicConstraints=critical,CA:TRUE" -addext "extendedKeyUsage=serverAuth" -keyout test-only.key -out localhost.crt
cd "$work/android"
sed -i "s/applicationIdSuffix .*/applicationIdSuffix '.deviceqa'/" app/build.gradle
sed -i 's|@xml/network_security_config|@xml/wivre_device_qa|' app/src/main/AndroidManifest.xml
mkdir -p app/src/main/res/raw
cp "$qa/localhost.crt" app/src/main/res/raw/wivre_device_qa.crt
cat > app/src/main/res/xml/wivre_device_qa.xml <<'EOF'
<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
    <base-config cleartextTrafficPermitted="false">
        <trust-anchors><certificates src="system" /></trust-anchors>
    </base-config>
    <domain-config cleartextTrafficPermitted="false">
        <domain includeSubdomains="false">127.0.0.1</domain>
        <trust-anchors><certificates src="@raw/wivre_device_qa" /></trust-anchors>
    </domain-config>
</network-security-config>
EOF

grep -Fq "applicationIdSuffix '.deviceqa'" app/build.gradle
grep -Fq 'android:networkSecurityConfig="@xml/wivre_device_qa"' app/src/main/AndroidManifest.xml
diff -qr app/src/main/java "$root/android/app/src/main/java"
bash ./gradlew --no-daemon :app:assembleDebug
diff -qr app/src/main/java "$root/android/app/src/main/java"
abi="${WIVRE_DEVICE_ABI:-x86_64}"
cp "app/build/outputs/apk/debug/app-$abi-debug.apk" "$qa/fixture.apk"
echo 'Use the deviceqa APK only with the disposable emulator. Discard the entire test directory afterwards.'
