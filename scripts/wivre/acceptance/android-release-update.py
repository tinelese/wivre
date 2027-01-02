"""Exercise a distribution APK or rehearse a release upgrade on a fresh hosted emulator.

For upgrade rehearsals, only verified unsigned packages are input. The disposable signing identity,
signed APKs and app data are never distribution artifacts. The release app is
observed through its UI and its public local metadata, without private files.
"""
from contextlib import ExitStack
from hashlib import file_digest, sha256
from http.client import HTTPConnection, HTTPException
import json
import os
from pathlib import Path
import re
import secrets
import subprocess
from tempfile import TemporaryDirectory
import time

from android_device import Device
from android_lan import check_lan_badge
from android_regions import LAN_LINK_OFF, LAN_LINK_ON
from wivre_version import ANDROID_PACKAGE


def require(condition, reason):
    if not condition:
        raise RuntimeError(reason)


def read_json(path):
    return json.loads(path.read_text())


def inspect_release(folder):
    provenance = read_json(folder / "candidate.json")
    evidence = read_json(folder / "android-evidence.json")
    abi = os.environ["WIVRE_DEVICE_ABI"]
    version = provenance["version"]
    apk = folder / f"wivre-{version}-{abi}-release-unsigned.apk"
    require(all(provenance[k] == evidence[k] for k in ("version", "run", "source")), "Unrelated release metadata")
    require(evidence["abi"] == abi, "Wrong ABI")
    record = evidence["packages"]["release-unsigned"]
    with apk.open("rb") as stream:
        digest = file_digest(stream, "sha256").hexdigest()
    require(record["sha256"] == provenance["sha256"][apk.name] == digest, "Wrong unsigned release")
    require(apk.stat().st_size == record["apkBytes"], "Unexpected APK size")
    output = subprocess.check_output(["aapt2", "dump", "badging", apk], text=True)
    package = next(line for line in output.splitlines() if line.startswith("package: "))
    attributes = dict(re.findall(r"(\w+)='([^']*)'", package))
    require(all(record[key] == attributes[key] for key in ("name", "versionName", "versionCode")), "Wrong package metadata")
    require(record["name"] == ANDROID_PACKAGE and record["versionName"] == version, "Expected the release identity")
    require("application-debuggable" not in output and "application-testOnly" not in output, "Release flags missing")
    subprocess.run(["zipalign", "-c", "-P", "16", "4", apk], check=True)
    # Never re-sign an existing signed application.
    signed = subprocess.run(["apksigner", "verify", apk], capture_output=True)
    require(signed.returncode != 0 and b"DOES NOT VERIFY" in signed.stderr + signed.stdout,
            "Expected an unsigned candidate")
    return apk, {"run": provenance["run"], "version": version, "versionCode": int(record["versionCode"]),
                 "unsignedSha256": digest}


def sign_pair(scratch, apks):
    # No signing credentials are accepted as workflow inputs. The environment
    # value is scoped to the signing tools and never written to the report.
    key = scratch / "ci-only.p12"
    env = dict(os.environ, WIVRE_ONE_RUN_PASSWORD=secrets.token_hex(32))
    subprocess.run([
        "keytool", "-genkeypair", "-keystore", key, "-storetype", "PKCS12", "-alias", "qa",
        "-storepass:env", "WIVRE_ONE_RUN_PASSWORD", "-keyalg", "RSA", "-keysize", "2048",
        "-validity", "2", "-dname", "CN=Wivre Disposable Emulator Only", "-noprompt",
    ], env=env, check=True)
    public_certificate = subprocess.check_output([
        "keytool", "-exportcert", "-keystore", key, "-alias", "qa",
        "-storepass:env", "WIVRE_ONE_RUN_PASSWORD",
    ], env=env)
    expected = sha256(public_certificate).hexdigest()
    verified = []
    for path in apks:
        out = scratch / path.name.replace("-unsigned", "-qa")
        subprocess.run(["apksigner", "sign", "--ks", key, "--ks-key-alias", "qa", "--ks-pass",
                        "env:WIVRE_ONE_RUN_PASSWORD", "--out", out, path], check=True, env=env)
        text = subprocess.check_output(["apksigner", "verify", "--print-certs", out], text=True)
        # Recent SDKs prefix these lines with the signing scheme and can
        # repeat one signer. Match each reported digest to the generated key.
        fingerprints = [line.rsplit(":", 1)[-1].strip().lower() for line in text.splitlines()
                        if "certificate sha-256 digest:" in line.lower()]
        require(set(fingerprints) == {expected}, f"Unexpected disposable certificate (records={len(fingerprints)})")
        verified.append(out)
    key.unlink()
    return verified


class LocalGateway:
    def __init__(self, device, stack):
        self.port = int(device.run("forward", "tcp:0", "tcp:18090").strip())
        stack.callback(device.run, "forward", "--remove", f"tcp:{self.port}")

    def get(self, path):
        conn = HTTPConnection("127.0.0.1", self.port, timeout=5)
        try:
            conn.request("GET", path)
            response = conn.getresponse()
            require(response.status == 200, "Unexpected gateway response on " + path)
            return json.loads(response.read())
        finally:
            conn.close()

    def stopped(self):
        deadline = time.monotonic() + 25
        consecutive = 0
        while time.monotonic() < deadline:
            try:
                self.get("/admin/system/status")
                consecutive = 0
            except (HTTPException, OSError):
                consecutive += 1
                if consecutive >= 3:
                    return
            time.sleep(.5)
        raise RuntimeError("The local service did not stop")

    def identity(self, version):
        deadline = time.monotonic() + 95
        while time.monotonic() < deadline:
            try:
                status = self.get("/admin/system/status")
                require(status["isInitialized"], "Local instance exposed an uninitialized service")
                meta = self.get("/meta/wivre.json")
                require(meta["product"] == "wivre" and meta["version"].removeprefix("v") == version,
                        "Installed APK and embedded local gateway versions differ")
                require(meta.get("instanceId"), "No persistent instance ID")
                return meta["instanceId"]
            except (HTTPException, OSError):
                time.sleep(.5)
        raise RuntimeError("Local service did not report metadata")


def check_installed(device, build):
    package = device.shell("dumpsys", "package", device.package)
    code = str(build["versionCode"])
    require(re.search(r"\bversionCode=" + code + r"\b", package), "PackageManager reports a different build")
    match = re.search(r"\b(?:userId|appId)=(\d+)", package)
    require(match is not None, "Missing application UID")
    return match[1]


def exercise(device, signed, builds):
    modern = int(device.sdk) >= 35
    start = "启动本机网关" if modern else "Start local gateway"
    stop = "停止网关" if modern else "Stop gateway"
    alias = "UpgradeLab"
    url = "https://127.0.0.1:65429/team/wivre/"
    device.apk = signed[0]
    device.install()
    previous_uid = check_installed(device, builds[0])
    device.wait_for("Add gateway address")
    device.screenshot("initial")
    device.add(alias, url, True)
    device.wait_for("Gateway identity not verified")
    device.pass_check("Previous release installed and saved an offline HTTPS address")
    if modern:
        device.shell("am", "force-stop", device.package)
        device.shell("cmd", "locale", "set-app-locales", device.package, "--locales", "zh-CN")
        device.start()

    with ExitStack() as stack:
        local = LocalGateway(device, stack)
        local.stopped()
        device.click(device.wait_for(start), start)
        identity = local.identity(builds[0]["version"])
        if modern:
            device.click(device.wait_for("选择适合你的 Wivre 模式", attempts=20), "个人版")
            device.click(device.wait_for("用本机身份继续"), "用本机身份继续")
            device.wait_for("127.0.0.1:18090/v1", attempts=20)
        else:
            time.sleep(3)
        device.shell("input", "keyevent", "KEYCODE_BACK")
        device.click(device.wait_for(stop), stop)
        local.stopped()
        device.wait_for(start)
        device.pass_check("Prior native gateway initialized on demand and stopped explicitly")

        # A normal in-place replacement. No uninstall, data clear, downgrade
        # option or test-package flag is used here.
        result = device.run("install", "--no-streaming", "-r", str(signed[1]), timeout=420)
        require(b"Success" in result, "PackageManager rejected the in-place update")
        require(check_installed(device, builds[1]) == previous_uid, "Application UID changed")
        device.start()
        device.wait_for(start)
        data = device.wait_for(alias)
        require(device.matches(data, "127.0.0.1:65429/team/wivre"), "Saved URL did not survive the update")
        device.screenshot("updated")
        local.stopped()
        device.pass_check("In-place update retained application UID, label, URL path and stopped state")
        device.click(device.wait_for(start), start)
        require(local.identity(builds[1]["version"]) == identity, "Database identity changed after the update")
        device.pass_check("Updated local service retained its database identity and reported the newer version")
        if modern:
            data = device.wait_for("127.0.0.1:18090/v1", attempts=20)
            require(device.matches(data, "个人网关") and not device.matches(data, "选择适合你的 Wivre 模式"),
                    "Updated WebView lost the personal workspace")
            time.sleep(1)
            device.screenshot("workspace")
            device.pass_check("The updated browser retained Chinese and the selected personal workspace")
        device.shell("input", "keyevent", "KEYCODE_HOME")
        # A short lifecycle check, never a battery or OEM background survival claim.
        for _ in range(3):
            time.sleep(4)
            meta = local.get("/meta/wivre.json")
            require(meta["instanceId"] == identity, "Background gateway changed")
        device.pass_check("Local gateway responded after Home at 4, 8 and 12 seconds")
        device.shell("am", "force-stop", device.package)
        local.stopped()
        device.start()
        device.wait_for(start)
        device.wait_for(alias)
        local.stopped()
        device.click(device.wait_for(start), start)
        require(local.identity(builds[1]["version"]) == identity, "Restart changed local identity")
        if modern:
            device.wait_for("个人网关", attempts=20)
        else:
            time.sleep(3)
        device.shell("input", "keyevent", "KEYCODE_BACK")
        device.click(device.wait_for(stop), stop)
        local.stopped()
        device.wait_for(start)
        device.pass_check("Force-stop, manual restart and explicit stop preserved the same instance")


def check_distribution():
    from android_signing import verify_apk
    from wivre_version import VERSION, VERSION_CODE
    device = Device("release")
    require(device.sdk == "35" and os.environ.get("GITHUB_ACTIONS") == "true", "Hosted API 35 device required")
    verify_apk(device.apk, "x86_64")
    device.install()
    check_installed(device, {"versionCode": VERSION_CODE})
    device.wait_for("Start local gateway")
    device.screenshot("installed")
    device.pass_check("Signed release installed without a test flag")
    device.shell("am", "force-stop", device.package)
    device.shell("cmd", "locale", "set-app-locales", device.package, "--locales", "zh-CN")
    device.start()
    with ExitStack() as stack:
        local = LocalGateway(device, stack)
        device.click(device.wait_for("启动本机网关"), "启动本机网关")
        local.identity(VERSION)
        device.click(device.wait_for("选择适合你的 Wivre 模式", attempts=20), "个人版")
        device.click(device.wait_for("用本机身份继续"), "用本机身份继续")
        device.wait_for("个人网关", attempts=20)
        device.wait_for(LAN_LINK_OFF)
        device.screenshot("workspace")
        device.pass_check("Release gateway version and Chinese personal workspace")
        device.click(device.wait_for(LAN_LINK_OFF), LAN_LINK_OFF)
        confirm = device.wait_for("开启局域网访问")
        check_lan_badge(device, confirm, False)
        device.click(confirm, "开启局域网访问")
        active = device.wait_for("复制 · http://", attempts=15)
        check_lan_badge(device, active, True)
        device.screenshot("sharing")
        # Dismissing an active panel keeps the listener running. Stopping
        # sharing instead closes it automatically and returns to Home.
        device.shell("input", "keyevent", "KEYCODE_BACK")
        device.wait_for(LAN_LINK_ON)
        device.screenshot("sharing-home")
        device.click(device.wait_for(LAN_LINK_ON), LAN_LINK_ON)
        device.click(device.wait_for("关闭局域网访问"), "关闭局域网访问")
        home = device.wait_for(LAN_LINK_OFF)
        require(device.matches(home, "个人网关") and not device.matches(home, "复制 · http://"),
                "Sharing did not return to the local workspace")
        device.pass_check("Native sharing enabled and stopped from the installed release")
        device.shell("input", "keyevent", "KEYCODE_BACK")
        device.click(device.wait_for("停止网关"), "停止网关")
        local.stopped()
        device.pass_check("Release service stopped explicitly")


def main():
    if os.environ.get("WIVRE_SIGNED_RELEASE") == "true":
        check_distribution()
        return
    require(os.environ.get("GITHUB_ACTIONS") == "true" and os.environ.get("WIVRE_RELEASE_UPDATE") == "true",
            "Disposable CI emulator required")
    device = Device("release")
    root = Path(os.environ["RUNNER_TEMP"]).resolve()
    prior, first = inspect_release(root / "wivre-previous")
    current, second = inspect_release(root / "wivre-packages")
    require(prior == device.apk and first["versionCode"] < second["versionCode"], "Expected an older clean release")
    with TemporaryDirectory(prefix="wivre-update-", dir=root) as directory:
        signed = sign_pair(Path(directory), (prior, current))
        exercise(device, signed, (first, second))
    report = {"previous": first, "candidate": second, "package": ANDROID_PACKAGE,
              "abi": os.environ["WIVRE_DEVICE_ABI"], "sdk": device.sdk, "inPlace": True,
              "disposableSigner": True, "distributionSignature": False,
              "checks": len(device.passed)}
    (device.out / "upgrade.json").write_text(json.dumps(report, indent=2) + "\n")


if __name__ == "__main__":
    main()
