"""Resize only a clean API 35 emulator. Keep tests independent of the AVD's physical DPI."""
from contextlib import contextmanager
import re
import time

from android_regions import capture_regions, CLIENT_TABS


def bounds(device, nodes, title):
    element = device.matches(nodes, title)[0]
    return tuple(map(int, re.findall(r"-?\d+", element.get("bounds"))))


@contextmanager
def tablet(device, *, running):
    assert device.device.startswith("emulator-") and device.sdk == "35"
    assert device.package.endswith(".debug.beta20")
    restore = {}
    for key in ["size", "density"]:
        match = re.search(r"Override [^:]+:\s*(\S+)", device.shell("wm", key))
        restore[key] = match[1] if match else "reset"
    rotation = {key: device.shell("settings", "get", "system", key)
                for key in ["accelerometer_rotation", "user_rotation"]}
    try:
        device.shell("settings", "put", "system", "accelerometer_rotation", "0")
        device.shell("settings", "put", "system", "user_rotation", "0")
        # A density change can restart the process. Never do it mid-session.
        if not running:
            device.shell("am", "force-stop", device.package)
            device.shell("wm", "density", "240")
        density = int(re.findall(r"density:\s*(\d+)", device.shell("wm", "density"))[-1])
        w, h = [round(dp * density / 160) for dp in (820, 1180)]
        device.shell("wm", "size", f"{w}x{h}")
        time.sleep(2)
        if not running:
            device.start()
        yield density
    finally:
        if not running:
            device.shell("am", "force-stop", device.package)
        device.shell("wm", "size", restore["size"])
        if not running:
            device.shell("wm", "density", restore["density"])
        for key, value in rotation.items():
            if value in ("", "null"):
                device.shell("settings", "delete", "system", key)
            else:
                device.shell("settings", "put", "system", key, value)
        time.sleep(2)
        if not running:
            device.start()


def launcher(device):
    with tablet(device, running=False) as density:
        data = device.wait_for("Add gateway address")
        left = bounds(device, data, "Start local gateway")
        right = bounds(device, data, "Add gateway address")
        assert left[2] < right[0] and abs(left[3] - right[3]) <= 2, (left, right)
        assert min(left[3] - left[1], right[3] - right[1]) >= 47 * density / 160
        device.screenshot("tablet-launcher")
        device.click(data, "Add gateway address")
        form = device.wait_for("Add a gateway")
        fields = [e for e in form if e.get("class") == "android.widget.EditText"]
        assert len(fields) == 2
        device.tap(fields[0])
        device.shell("input", "text", "Lab")
        device.shell("settings", "put", "system", "user_rotation", "1")
        time.sleep(2)
        data = device.wait_for("Lab")
        assert any(e.get("class") == "android.widget.EditText" and e.get("text") == "Lab" for e in data)
        device.screenshot("tablet-editor-wide")
        device.click(data, "Cancel")
        device.wait_for("Start local gateway")
        device.pass_check("tablet at 240 dpi has aligned gateway actions and retains an unsaved name on rotation")
    device.wait_for("Start local gateway")


def workspace(device):
    with tablet(device, running=True):
        data = device.wait_for("个人网关")
        assert not device.matches(data, "停止网关"), "duplicate native toolbar"
        assert not device.matches(data, "选择适合你的 Wivre 模式")
        time.sleep(5)  # WebView accessibility updates ahead of the resized surface.
        capture_regions(device, "tablet-workspace", CLIENT_TABS)
        device.shell("settings", "put", "system", "user_rotation", "1")
        time.sleep(2)
        device.wait_for("个人网关")
        time.sleep(5)  # WebView accessibility updates ahead of the resized surface.
        capture_regions(device, "tablet-workspace-wide", CLIENT_TABS)
        device.pass_check("a live local WebView retains personal mode through tablet and landscape changes")
    device.wait_for("个人网关")
