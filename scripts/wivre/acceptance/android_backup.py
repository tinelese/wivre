"""Use the Android document picker with an empty, disposable local workspace."""

import json
import re
import time

from wivre_version import DEBUG_PACKAGE


def exercise_backup(device):
    assert device.package == DEBUG_PACKAGE and device.device.startswith("emulator-")
    assert device.sdk == "35"
    folder = "/sdcard/Download"

    def exported():
        return [entry for entry in device.shell("ls", "-1", folder).splitlines()
                if re.fullmatch(r"wivre-backup-[0-9]+\.json", entry)]

    def back():
        device.shell("input", "keyevent", "KEYCODE_BACK")
        time.sleep(1)

    def scroll(label):
        for _ in range(5):
            nodes = device.ui()
            for node in device.matches(nodes, label):
                left, top, right, bottom = map(int, re.findall(r"\d+", node.get("bounds")))
                if right > left and bottom > top and 400 < (top + bottom) / 2 < 2070:
                    device.click(nodes, label)
                    return
            # Log only positions of synthetic public menu labels on this empty profile.
            print("settings scroll", label, [(key, n.get("bounds")) for key in ("账号与登录", "导航与工作区", "供应商配额", "备份与恢复", "创建备份")
                                            for n in device.matches(nodes, key)], flush=True)
            device.shell("input", "touchscreen", "swipe", "540", "1810", "540", "520", "370")
            time.sleep(1)
        raise RuntimeError("Could not scroll to " + label)

    assert not exported(), "Expected empty test download directory"
    device.click(device.wait_for("更多"), "更多")
    device.click(device.wait_for("设置"), "设置")
    # Android accessibility reports hint text separately from an empty input.
    device.wait_for("导航与工作区")
    scroll("备份与恢复")
    device.wait_for("自动备份")
    scroll("创建备份")
    device.wait_for_system_text("wivre-backup-")
    back()
    if not device.matches(device.ui(), "创建备份"):
        back()  # Some images dismiss the keyboard first.
    device.wait_for("创建备份")
    assert not exported(), "Cancelling the picker created a backup"
    scroll("创建备份")
    nodes = device.wait_for_system_text("wivre-backup-")
    save = next(n for n in nodes if n.get("resource-id", "").endswith(":id/button1")
                or n.get("text", "").lower() in ("save", "保存"))
    device.tap(save)
    # Verification status is below the submit button on a narrow screen.
    device.shell("input", "swipe", "540", "1800", "540", "1200", "350")
    device.wait_for("备份已保存并通过回读校验")
    files = exported()
    assert len(files) == 1, "Expected one saved backup"
    # This test runs before any provider or user key is created. Never print,
    # capture as a CI artifact or copy the JSON into the evidence directory.
    backup = json.loads(device.shell("cat", folder + "/" + files[0]))
    assert backup.get("version") and backup.get("timestamp")
    assert not backup.get("channels") and not backup.get("api_keys")
    device.shell("input", "swipe", "540", "680", "540", "1900", "460")
    device.click(device.wait_for("恢复"), "恢复")
    device.click(device.wait_for("选择备份文件"), "选择备份文件")
    # DocumentsUI exposes a separate preview action that also includes the
    # filename. Tap the exact title once, then wait for the app tree to return.
    nodes = device.wait_for_system_text(files[0])
    title = next(n for n in nodes if n.get("text") == files[0] and n.get("enabled") == "true"
                 and n.get("resource-id", "").endswith(":id/title"))
    device.tap(title)
    device.wait_for(files[0])
    device.screenshot("device-restore-file")
    scroll("恢复备份")
    device.shell("input", "swipe", "540", "1800", "540", "1200", "350")
    device.wait_for("备份恢复成功")
    device.screenshot("device-restore-complete")
    device.pass_check("cancelled export, saved and verified JSON outside the app, restored the same file")
    for _ in range(4):
        back()
        if device.matches(device.ui(), "个人网关"):
            return
    raise RuntimeError("Back did not return to the same local gateway")
