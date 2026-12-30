"""Check a disposable API 35 tablet at its native dimensions and rotate in place."""
from contextlib import contextmanager
import re
import time

from android_regions import capture_regions, TABLET_WORKSPACE
from wivre_version import DEBUG_PACKAGE


def bounds(device, nodes, title):
    element = device.matches(nodes, title)[0]
    return tuple(map(int, re.findall(r"-?\d+", element.get("bounds"))))


@contextmanager
def rotation(device):
    assert device.device.startswith("emulator-") and device.sdk == "35"
    assert device.package == DEBUG_PACKAGE
    assert device.shell("wm", "size") == "Physical size: 1200x1920"
    assert device.shell("wm", "density") == "Physical density: 240"
    saved = {key: device.shell("settings", "get", "system", key)
             for key in ("accelerometer_rotation", "user_rotation")}
    try:
        device.shell("settings", "put", "system", "accelerometer_rotation", "0")
        device.shell("settings", "put", "system", "user_rotation", "0")
        time.sleep(1)
        yield
    finally:
        for key, value in saved.items():
            if value in ("", "null"):
                device.shell("settings", "delete", "system", key)
            else:
                device.shell("settings", "put", "system", key, value)


def launcher(device):
    with rotation(device):
        data = device.wait_for("Add gateway address")
        left = bounds(device, data, "Start local gateway")
        right = bounds(device, data, "Add gateway address")
        assert left[2] < right[0] and abs(left[3] - right[3]) <= 2, (left, right)
        assert min(left[3] - left[1], right[3] - right[1]) >= 47 * 240 / 160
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
        # The rotated IME can animate in after the dialog becomes visible.
        # A stale Cancel coordinate would type into the name field instead.
        for _ in range(5):
            previous = bounds(device, data, "Cancel")
            data = device.wait_for("Cancel")
            if bounds(device, data, "Cancel") == previous and previous[0] >= 960:
                break
        else:
            raise RuntimeError("Rotated editor did not settle")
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

    with rotation(device):
        expect_workspace()
        time.sleep(2)
        capture_regions(device, "tablet-workspace", TABLET_WORKSPACE)
        device.shell("settings", "put", "system", "user_rotation", "1")
        time.sleep(4)
        expect_workspace()
        capture_regions(device, "tablet-workspace-wide", TABLET_WORKSPACE)
    expect_workspace()
    device.pass_check("native tablet portrait and landscape retain the local personal workspace")
