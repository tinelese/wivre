#!/usr/bin/env python3
"""Exercise the debug APK using a new Android emulator profile."""

import os

from android_device import Device
from android_local import exercise

device = Device()
device.install()
data = device.wait_for("Add gateway address")
if os.environ.get("ANDROID_FORM") != "tablet":
    device.screenshot("android-start")
device.pass_check("debug installation and first launch")
if os.environ.get("ANDROID_FORM") == "tablet":
    from android_layout import launcher
    launcher(device)
exercise(device)
data = device.wait_for("Add gateway address")
# The standard Google APIs images include an input method. Keep this exercise
# isolated to the test application and a throwaway emulator, never a user phone.
if device.sdk in ("35", "36"):
    import re
    import time

    device.night(False)
    device.shell("am", "force-stop", device.package)
    font = device.shell("settings", "get", "system", "font_scale")
    keyboard = device.shell("settings", "get", "secure", "show_ime_with_hard_keyboard")
    try:
        device.shell("cmd", "locale", "set-app-locales", device.package, "--locales", "zh-CN")
        device.shell("settings", "put", "system", "font_scale", "2.0")
        device.shell("settings", "put", "secure", "show_ime_with_hard_keyboard", "1")
        time.sleep(2)
        assert float(device.shell("settings", "get", "system", "font_scale")) == 2
        device.start()
        data = device.wait_for("添加网关地址")
        assert device.matches(data, "AI 网关") and device.matches(data, "本机网关")
        device.screenshot("zh-large-start")
        device.pass_check("Chinese instance list at double system font setting")
        device.click(data, "添加网关地址")
        # A numeric label is independent of which phonetic composition is
        # active in the Chinese name editor. The URL must remain exact.
        device.submit_address("2026", "http://127.0.0.1", confirm="添加", check_focus=True)
        invalid = "请输入有效的 HTTPS 网关地址，不要附带凭据、查询参数或片段。"
        data = device.wait_for(invalid)
        for title in ("添加", "取消"):
            control = device.matches(data, title)[0]
            x, y, right, bottom = map(int, re.findall(r"\d+", control.get("bounds")))
            assert right > x and bottom > y and control.get("enabled") == "true"
        # Assert the keyboard is really up. A connected hardware keyboard can
        # otherwise make this case look successful with a full-height dialog.
        ime = device.shell("dumpsys", "input_method")
        assert "mInputShown=true" in ime or "mIsInputViewShown=true" in ime, "Expected the input method on screen"
        device.screenshot("zh-large-validation")
        device.click(data, "取消")
        device.wait_for("添加网关地址")
        device.pass_check("Chinese inline error and cancellation with the keyboard at double system font setting")
    except Exception:
        # Collect the app, not the launcher displayed after the cleanup below.
        device.screenshot("zh-failure")
        raise
    finally:
        device.shell("am", "force-stop", device.package)
        device.shell("cmd", "locale", "set-app-locales", device.package)
        for group, key, value in (
            ("system", "font_scale", font),
            ("secure", "show_ime_with_hard_keyboard", keyboard),
        ):
            if value in ("null", ""):
                device.shell("settings", "delete", group, key)
            else:
                device.shell("settings", "put", group, key, value)
        time.sleep(1)

    device.start()
    data = device.wait_for("Add gateway address")

device.click(data, "Add gateway address")
form = device.wait_for("Add a gateway")
edits = [e for e in form if e.get("class") == "android.widget.EditText"]
assert len(edits) == 2
device.screenshot("android-editor")
device.click(form, "Add")
device.wait_for("Enter a name.")
device.pass_check("missing name leaves the inline form available")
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
device.click(device.wait_for("Add another gateway"), "Add another gateway")
device.submit_address("Duplicate", "https://127.0.0.1:65429/team/wivre")
form = device.wait_for("This gateway address is already saved.")
device.click(form, "Cancel")
data = device.wait_for("Lab")
assert len(device.matches(data, "Open management")) == 1
device.pass_check("normalized duplicate blocked without adding a second gateway")
device.click(data, "Gateway actions")
form = device.wait_for("Edit gateway")
fields = [e.get("text") for e in form if e.get("class") == "android.widget.EditText"]
assert fields == ["Lab", "https://127.0.0.1:65429/team/wivre/"]
device.click(form, "Cancel")
device.wait_for("Lab")
device.pass_check("edit form preserved the full normalized HTTPS path")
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
if int(device.sdk) >= 29:
    device.screenshot("android-dark")
device.click(data, "Remove")
confirmation = device.wait_for("Remove Lab?")
if int(device.sdk) < 29:
    # There is no system dark mode on Android 7. Capture the confirmation,
    # otherwise a second frame of the offline list repeats android-offline.
    device.screenshot("android-removal")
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
