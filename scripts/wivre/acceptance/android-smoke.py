#!/usr/bin/env python3
"""Exercise a fresh, isolated ephemeral AOSP emulator. Never select a physical device."""

from pathlib import Path
import argparse
import json
import os
import re
import subprocess
import time
import xml.etree.ElementTree as ET

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("apk", type=Path)
parser.add_argument("output", type=Path)
parser.add_argument("--serial", default="emulator-5586")
parser.add_argument("--adb", default="adb")
parser.add_argument("--port", default="5055")
args = parser.parse_args()
device = args.serial
package = "io.github.tinelese.wivre.debug"
if not re.fullmatch(r"emulator-\d+", device) or os.getuid() == 0:
    raise SystemExit("Use a disposable Android emulator as an unprivileged test user.")
out = args.output.resolve()
out.mkdir(parents=True, exist_ok=True, mode=0o700)
adb = [args.adb, "-P", args.port, "-s", device]


def run(*cmd, timeout=190):
    return subprocess.check_output([*adb, *cmd], timeout=timeout)


def shell(*cmd, timeout=190):
    return run("shell", *cmd, timeout=timeout).decode(errors="replace").strip()


def screenshot(name):
    data = run("exec-out", "screencap", "-p")
    if not data.startswith(b"\x89PNG"):
        raise RuntimeError("screen capture failed")
    (out / (name + ".png")).write_bytes(data)


def ui():
    raw = run(
        "exec-out",
        "sh",
        "-c",
        "'uiautomator dump /data/local/tmp/wivre-view.xml >/dev/null && cat /data/local/tmp/wivre-view.xml'",
    )
    start = raw.find(b"<hierarchy")
    end = raw.rfind(b"</hierarchy>")
    if start < 0 or end < 0:
        raise RuntimeError("no view hierarchy")
    return list(ET.fromstring(raw[start : end + 12]).iter("node"))


def matches(data, label):
    return [
        e
        for e in data
        if e.get("package") == package
        and label.casefold() in (e.get("text", "").casefold(), e.get("content-desc", "").casefold())
    ]


def wait_for(label):
    for _ in range(6):
        time.sleep(1)
        try:
            data = ui()
        except (RuntimeError, subprocess.CalledProcessError, ET.ParseError):
            continue
        if matches(data, label):
            return data
    raise RuntimeError("Not visible: " + label)


def tap(el):
    x, y, r, b = map(int, re.findall(r"\d+", el.get("bounds")))
    assert r > x and b > y
    shell("input", "tap", str((x + r) // 2), str((y + b) // 2))


def click(data, label):
    tap(matches(data, label)[0])


def start():
    status = shell("am", "start", "-W", "-n", package + "/io.github.tinelese.wivre.MainActivity")
    assert "Error:" not in status, status[:120]


def pass_check(label):
    passed.append(label)
    print("PASS", label, flush=True)
    (out / "android.json").write_text(
        json.dumps({"sdk": sdk, "hardware": device, "passed": passed}, indent=2) + "\n"
    )


passed = []
assert shell("getprop", "ro.kernel.qemu") == "1" or shell("getprop", "ro.boot.qemu") == "1"
sdk = shell("getprop", "ro.build.version.sdk")
assert "package:" + package not in shell("pm", "list", "packages", package).splitlines(), (
    "Use a clean virtual profile"
)
result = run("install", "-t", str(args.apk.resolve()), timeout=420)
assert b"Success" in result
shell("wm", "dismiss-keyguard")
start()
data = wait_for("Add gateway address")
screenshot("android-start")
pass_check("debug installation and first launch")
click(data, "Add gateway address")
form = wait_for("Add a gateway")
edits = [e for e in form if e.get("class") == "android.widget.EditText"]
assert len(edits) == 2
screenshot("android-editor")
tap(edits[0])
shell("input", "text", "Lab")
tap(edits[1])
shell("input", "text", "http://127.0.0.1")
click(wait_for("Add"), "Add")
assert len([e for e in wait_for("Add a gateway") if e.get("class") == "android.widget.EditText"]) == 2
pass_check("cleartext URL refused and editor retained")
shell("input", "keyevent", "KEYCODE_BACK")
time.sleep(1)
data = ui()
if matches(data, "Cancel"):
    click(data, "Cancel")
data = wait_for("Add gateway address")
click(data, "Add gateway address")
form = wait_for("Add a gateway")
edits = [e for e in form if e.get("class") == "android.widget.EditText"]
tap(edits[0])
shell("input", "text", "Lab")
tap(edits[1])
shell("input", "text", "https://127.0.0.1:65429/team/wivre/")
click(wait_for("Add"), "Add")
data = wait_for("Gateway identity not verified")
assert matches(data, "Lab")
screenshot("android-offline")
pass_check("saved HTTPS address with custom port and subpath, offline state")
click(data, "Open management")
confirm = wait_for("Gateway identity could not be verified")
assert any("127.0.0.1:65429/team/wivre" in e.get("text", "") for e in confirm)
screenshot("android-unverified")
click(confirm, "Cancel")
wait_for("Lab")
pass_check("unverified server prompt, intact subpath and safe cancellation")
shell("am", "force-stop", package)
start()
wait_for("Lab")
pass_check("saved instance after process restart")
assert b"Success" in run("install", "-r", "-t", str(args.apk.resolve()), timeout=420)
start()
wait_for("Lab")
pass_check("debug reinstall retains saved profile")
shell("cmd", "uimode", "night", "yes")
data = wait_for("Lab")
screenshot("android-dark")
click(data, "Remove")
confirmation = wait_for("Remove Lab?")
click(confirmation, "Cancel")
data = wait_for("Lab")
click(data, "Remove")
confirmation = wait_for("Remove Lab?")
click(confirmation, "Remove")
wait_for("Add gateway address")
pass_check("dark mode launch, cancel removal, confirm removal")
shell("am", "force-stop", package)
start()
wait_for("Add gateway address")
pass_check("removal persisted after restart")
