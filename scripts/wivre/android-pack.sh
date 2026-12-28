# Shared by CI and the locked development checkout. Caller provides check, tools and OUT.
android() {
    local executable=./gradlew archive checksum
    archive=$(sed -n 's|^distributionUrl=.*/\(gradle-[0-9.]*-bin.zip\)$|\1|p' android/gradle/wrapper/gradle-wrapper.properties)
    checksum=$(sed -n 's/^distributionSha256Sum=//p' android/gradle/wrapper/gradle-wrapper.properties)
    if [[ -n "$archive" && -f "$tools/$archive" && "$checksum" =~ ^[0-9a-f]{64}$ ]]; then
        printf '%s  %s\n' "$checksum" "$tools/$archive" | sha256sum -c - || return 1
        unzip -q "$tools/$archive" -d "$OUT/gradle" || return 1
        executable="$OUT/gradle/${archive%-bin.zip}/bin/gradle"
    fi
    local gradle=("$executable" --no-daemon --console=plain)
    pushd android >/dev/null
    check android-build "${gradle[@]}" --continue :app:testDebugUnitTest :app:assembleDebug :app:assembleRelease || :
    check android-deps "${gradle[@]}" :app:dependencies --configuration releaseRuntimeClasspath || :
    mkdir -p "$OUT/android"
    local abi label apk device_abi="${WIVRE_DEVICE_ABI:-}"
    local -a abis=(arm64-v8a x86_64 armeabi-v7a x86)
    if [[ -n "$device_abi" ]]; then
        if [[ "$device_abi" == legacy ]]; then
            abis=(x86 armeabi-v7a)
        elif [[ "$device_abi" == arm64 ]]; then
            abis=(arm64-v8a)
        else
            abis=("$device_abi")
        fi
    fi
    for abi in "${abis[@]}"; do
        apk="app-$abi-debug.apk"
        if [[ -s "app/build/outputs/apk/debug/$apk" ]]; then cp "app/build/outputs/apk/debug/$apk" "$OUT/android/wivre-$abi-debug.apk"; check "apk-signature-$abi" apksigner verify --verbose "$OUT/android/wivre-$abi-debug.apk" || :; fi
        apk="app-$abi-release-unsigned.apk"
        if [[ -s "app/build/outputs/apk/release/$apk" ]]; then cp "app/build/outputs/apk/release/$apk" "$OUT/android/wivre-$abi-release-unsigned.apk"; check "apk-layout-$abi" zipalign -c -P 16 4 "$OUT/android/wivre-$abi-release-unsigned.apk" || :; fi
    done
    if [[ -d app/build/test-results/testDebugUnitTest ]]; then cp -R app/build/test-results/testDebugUnitTest "$OUT/android/tests"; fi
    popd >/dev/null
    check android-tests python3 -B scripts/wivre/acceptance/verify-android.py "$OUT/android" || :
}
