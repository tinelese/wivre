"""Locate the actual app tile on the disposable Pixel launcher, not a resource preview."""

import json
import re
import time

from wivre_version import DEBUG_PACKAGE


def capture_launcher(device):
    # This verification runs only on the specified fresh API 35 emulator.
    assert device.device.startswith("emulator-") and device.sdk == "35"
    assert device.package == DEBUG_PACKAGE
    width, height = map(int, re.findall(r"(\d+)x(\d+)", device.shell("wm", "size"))[-1])
    device.shell("input", "keyevent", "KEYCODE_HOME")
    time.sleep(2)
    for attempt in range(6):
        nodes = device.ui()
        for node in nodes:
            package = node.get("package", "")
            if "launcher" not in package and package != "com.google.android.apps.nexuslauncher":
                continue
            label = (node.get("text", "") + " " + node.get("content-desc", "")).casefold()
            if "wivre" not in label:
                continue
            left, top, right, bottom = map(int, re.findall(r"-?\d+", node.get("bounds")))
            if right - left < 48 or bottom - top < 48 or left < 0 or top < 0 or bottom > height:
                continue
            device.screenshot("launcher-grid")
            (device.out / "launcher-bounds.json").write_text(json.dumps({
                "package": package,
                "bounds": [left, top, right, bottom],
            }) + "\n")
            device.pass_check("Wivre tile appears in the system launcher")
            device.tap(node)
            return
        # Dismiss first-use help in Launcher3 if present. Avoid search and the network.
        hint = next((n for n in nodes if "launcher" in n.get("package", "") and
                     n.get("text", "").casefold() in {"got it", "no thanks", "ok"}), None)
        if hint is not None:
            device.tap(hint)
        else:
            x = str(width // 2)
            device.shell("input", "swipe", x, str(int(height * 0.77)), x, str(int(height * 0.18)), "440")
        time.sleep(1.4)
    raise RuntimeError("Could not locate the Wivre launcher tile")
