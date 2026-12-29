"""Resize only a clean API 35 emulator. Keep tests independent of the AVD's physical DPI."""
from contextlib import contextmanager
import re
import time

from android_regions import capture_regions, TABLET_WORKSPACE

from wivre_version import DEBUG_PACKAGE


def bounds(device, nodes, title):
    element = device.matches(nodes, title)[0]
    return tuple(map(int, re.findall(r"-?\d+", element.get("bounds"))))


@contextmanager
def tablet(device):
    assert device.device.startswith("emulator-") and device.sdk == "35"
    assert device.package == DEBUG_PACKAGE
    restore = {}
    for key in ["size", "density"]:
        match = re.search(r"Override [^:]+:\s*(\S+)", device.shell("wm", key))
        restore[key] = match[1] if match else "reset"
    rotation = {key: device.shell("settings", "get", "system", key)
                for key in ["accelerometer_rotation", "user_rotation"]}
    try:
        device.shell("settings", "put", "system", "accelerometer_rotation", "0")
        device.shell("settings", "put", "system", "user_rotation", "0")
        # Set the logical panel from the instance list before any WebView is mounted.
        # The Android foreground gateway survives the density-driven Activity recreation.
        device.shell("wm", "density", "240")
        density = int(re.findall(r"density:\s*(\d+)", device.shell("wm", "density"))[-1])
        w, h = [round(dp * density / 160) for dp in (820, 1180)]
        device.shell("wm", "size", f"{w}x{h}")
        time.sleep(2)
        device.start()
        yield density
    finally:
        device.shell("wm", "size", restore["size"])
        device.shell("wm", "density", restore["density"])
        for key, value in rotation.items():
            if value in ("", "null"):
                device.shell("settings", "delete", "system", key)
            else:
                device.shell("settings", "put", "system", key, value)
        time.sleep(2)
        device.start()


def launcher(device):
    with tablet(device) as density:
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
    def expect_workspace():
        data = device.wait_for("个人网关")
        assert not device.matches(data, "停止网关"), "duplicate native toolbar"
        assert not device.matches(data, "选择适合你的 Wivre 模式")

    def leave_workspace():
        device.shell("input", "keyevent", "KEYCODE_BACK")
        device.wait_for("进入工作区")

    # A fixed tablet panel from launch and an ordinary in-app rotation are
    # distinct from changing the effective monitor size of a running phone.
    # Keep the gateway running and verify the same workspace after each change.
    leave_workspace()
    with tablet(device):
        device.click(device.wait_for("进入工作区"), "进入工作区")
        expect_workspace()
        try:
            time.sleep(2)
            capture_regions(device, "tablet-workspace", TABLET_WORKSPACE)
            device.shell("settings", "put", "system", "user_rotation", "1")
            time.sleep(4)
            expect_workspace()
            capture_regions(device, "tablet-workspace-wide", TABLET_WORKSPACE)
            device.pass_check("a stable tablet panel and in-app rotation retain the local personal workspace")
        finally:
            leave_workspace()
    device.click(device.wait_for("进入工作区"), "进入工作区")
    expect_workspace()
