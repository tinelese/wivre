#!/usr/bin/env python3
"""Exercise the debug APK using a new Android emulator profile."""

import time
from android_device import Device

device = Device()
device.install()
data = device.wait_for("Add gateway address")
device.screenshot("android-start")
device.pass_check("debug installation and first launch")
device.click(data, "Add gateway address")
form = device.wait_for("Add a gateway")
edits = [e for e in form if e.get("class") == "android.widget.EditText"]
assert len(edits) == 2
device.screenshot("android-editor")
device.submit_address("Lab", "http://127.0.0.1")
form = device.wait_for(
    "Enter a valid HTTPS gateway address without credentials, query parameters, or fragments."
)
assert len([e for e in form if e.get("class") == "android.widget.EditText"]) == 2
assert device.matches(form, "http://127.0.0.1") and device.matches(form, "Add")
device.screenshot("android-validation")
device.pass_check("cleartext URL refused with inline guidance and both actions available")
device.click(form, "Cancel")
device.add("Lab", "https://127.0.0.1:65429/team/wivre/", True)
data = device.wait_for("Gateway identity not verified")
assert device.matches(data, "Lab")
device.screenshot("android-offline")
device.pass_check("saved HTTPS address with custom port and subpath, offline state")
device.click(data, "Open management")
confirm = device.wait_for("Gateway identity could not be verified")
assert any("127.0.0.1:65429/team/wivre" in e.get("text", "") for e in confirm)
device.screenshot("android-unverified")
device.click(confirm, "Cancel")
device.wait_for("Lab")
device.pass_check("unverified server prompt, intact subpath and safe cancellation")
device.shell("am", "force-stop", device.package)
device.start()
device.wait_for("Lab")
device.pass_check("saved instance after process restart")
assert b"Success" in device.run("install", "--no-streaming", "-r", "-t", str(device.apk), timeout=420)
device.start()
device.wait_for("Lab")
device.pass_check("debug reinstall retains saved profile")
if int(device.sdk) >= 29:
    device.night(True)
data = device.wait_for("Lab")
device.screenshot("android-dark" if int(device.sdk) >= 29 else "android-removal")
device.click(data, "Remove")
confirmation = device.wait_for("Remove Lab?")
device.click(confirmation, "Cancel")
data = device.wait_for("Lab")
device.click(data, "Remove")
confirmation = device.wait_for("Remove Lab?")
device.click(confirmation, "Remove")
device.wait_for("Add gateway address")
device.pass_check(("dark mode launch, " if int(device.sdk) >= 29 else "") + "cancel removal, confirm removal")
device.shell("am", "force-stop", device.package)
device.start()
device.wait_for("Add gateway address")
device.pass_check("removal persisted after restart")
