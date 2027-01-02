"""Validate the expected Android scenes before retaining a passing UI report."""
import hashlib
import json
import os
from pathlib import Path
import sys

from PIL import Image, ImageStat

from android_pixels import heading_ink, mode_margin_break, tab_ink
from android_regions import (
    CHANNEL_DOCUMENT_CHECK, CHANNEL_LINK_CHECK, CLIENT_TABS, LAN_LABEL,
    TABLET_HEADINGS, TABLET_WORKSPACE, WORKSPACE_MODES,
)
from wivre_version import ANDROID_PACKAGE, DEBUG_PACKAGE

root = Path(sys.argv[1])
api = os.environ["API"]
sdk = api.split(".")[0]
legacy = sdk in {"24", "30"}
tablet = os.environ.get("ANDROID_FORM") == "tablet"
if tablet and sdk != "35":
    raise ValueError("Expected a native API 35 tablet profile")
expected = {
    "debug/tablet-launcher.png" if tablet else "debug/android-start.png",
    "debug/installed-icon.png",
    "debug/android-editor.png",
    "debug/android-validation.png",
    "debug/android-offline.png",
    "debug/android-unverified.png",
    "debug/android-removal.png" if sdk == "24" else "debug/android-dark.png",
    "https/android-legacy-browser.png" if legacy else "https/android-workspace.png",
}
tile_pixels = None
if tablet:
    expected.update({"debug/tablet-editor-wide.png",
                     "debug/tablet-workspace.png", "debug/tablet-workspace-wide.png"})
required_steps = set()
if sdk in {"35", "37"} and not tablet:
    expected.update({"debug/lan-running.png", "debug/lan-notice.png"})
    required_steps.add("LAN default off, cancel, enable, local API with project key, local-only management, explicit disconnect")
if sdk == "35" and not tablet:
    expected.update({"debug/device-reopened.png", "debug/request-preview.png"})
    required_steps.add(CHANNEL_LINK_CHECK)
    required_steps.add("Saved the synthetic request body via DocumentsUI and read it back")
    required_steps.add("restarted phone exposes both the workspace heading and disabled LAN action")
    expected.update(f"debug/launcher-{lang}.png" for lang in ("ko", "ja", "es", "ru", "fr"))
    required_steps.add("localized native launcher in Japanese, Korean, Spanish, Russian and French")
    expected.update({"debug/launcher-grid.png", "debug/device-restore-file.png", "debug/device-restore-complete.png"})
    bounds = json.loads((root / "debug/launcher-bounds.json").read_text())["bounds"]
    with Image.open(root / "debug/launcher-grid.png") as screen:
        tile = screen.convert("RGB").crop(bounds)
        tile_pixels = sum(1 for r, g, b in tile.getdata() if r >= 120 and r > 1.7 * g and r > 1.7 * b)
        if tile_pixels < 25:
            raise ValueError("The Wivre tile in the launcher did not contain the red mark")
if not legacy:
    expected.update({"debug/device-welcome.png", "debug/device-identity.png", "debug/device-workspace.png"})
large_font = sdk in {"35", "36"}
if large_font:
    expected.update({"debug/zh-large-start.png", "debug/zh-large-validation.png"})
actual = {p.relative_to(root).as_posix() for p in root.rglob("*.png")}
if actual != expected:
    raise RuntimeError("Missing or unexpected device screenshots: " + str(actual ^ expected))
icon_screen = Image.open(root / "debug/installed-icon.png").convert("RGB")
red_pixels = sum(
    1 for red, green, blue in icon_screen.getdata()
    if red >= 120 and red >= green * 1.3 and red >= blue * 1.3
)
if red_pixels < 200:
    raise ValueError("Android App info did not render the Wivre launcher icon")
icon_screen.close()
summary = {}
for path, variant, minimum in [("debug", "debug", 17 if large_font else (14 if legacy else 15)), ("https", "deviceqa", 3 if legacy else 7)]:
    log = json.loads((root / path / "android.json").read_text())
    expected_package = {
        "debug": DEBUG_PACKAGE,
        "deviceqa": ANDROID_PACKAGE + ".deviceqa",
    }[variant]
    if log["sdk"] != sdk or log["package"] != expected_package:
        raise ValueError("Unexpected emulator or application for " + variant)
    if path == "debug" and not required_steps.issubset(log["passed"]):
        raise ValueError("Missing sharing or language check")
    if path == "https" and sdk == "35" and not tablet and CHANNEL_DOCUMENT_CHECK not in log["passed"]:
        raise ValueError("Missing channel document picker check")
    if len(set(log["passed"])) < minimum:
        raise ValueError("Incomplete test scenarios for " + variant)
    summary[variant] = len(log["passed"])

screens = {}
for name in sorted(expected):
    file = root / name
    with Image.open(file) as im:
        im.load()
        width, height = im.size
        if "tablet-" in name:
            if ("-wide" in name) != (width > height) or min(width, height) < 1000:
                raise ValueError("Unexpected tablet size or orientation: " + name)
        if im.format != "PNG" or min(width, height) < 320:
            raise ValueError("Invalid or too small screenshot: " + name)
        # Exclude the OS bars. A solid display with only a status bar also fails.
        middle = im.crop((0, height // 8, width, height * 7 // 8))
        if "A" in middle.getbands() and middle.getchannel("A").getextrema()[1] == 0:
            raise ValueError("Fully transparent screenshot: " + name)
        sigma = max(ImageStat.Stat(middle.convert("RGB")).stddev)
        if sigma < 2.0:
            raise ValueError("Empty emulator display: " + name)
        screens[name] = {
            "size": [width, height],
            "maxChannelStdDev": round(sigma, 2),
            "sha256": hashlib.sha256(file.read_bytes()).hexdigest(),
        }
if len({v["sha256"] for v in screens.values()}) != len(screens):
    raise ValueError("The emulator repeated an identical frame for different actions")
# A nonuniform frame with expected text in its accessibility tree can
# still have a large stale tile covering actual controls.
scenes = {} if legacy else {"device-welcome": WORKSPACE_MODES, "device-workspace": CLIENT_TABS}
if sdk == "35" and not tablet:
    scenes["device-reopened"] = ("个人网关", LAN_LABEL)
if sdk in {"35", "37"} and not tablet:
    scenes["lan-notice"] = scenes["lan-running"] = (LAN_LABEL,)
if tablet:
    scenes.update({"tablet-workspace": TABLET_WORKSPACE, "tablet-workspace-wide": TABLET_WORKSPACE})
paint_checks = {}
for scene, labels in scenes.items():
    areas = json.loads((root / "debug" / (scene + "-regions.json")).read_text())
    if set(areas) != set(labels):
        raise ValueError("Missing visual regions for " + scene)
    with Image.open(root / "debug" / (scene + ".png")) as screen:
        for label, (l, t, r, b) in areas.items():
            if not (0 <= l < r <= screen.width and 0 <= t < b <= screen.height):
                raise ValueError(f"Offscreen region for {scene} {label}")
        if scene == "device-welcome":
            amount = mode_margin_break(screen, *(areas[label] for label in labels))
            paint_checks[scene] = {"longestPanelBreak": amount}
            if amount > .08:
                raise ValueError(f"First-run dialog has a rectangular paint gap ({amount:.1%})")
        else:
            ink = {label: (heading_ink if label in TABLET_HEADINGS else tab_ink)(screen, areas[label])
                   for label in labels}
            paint_checks[scene] = ink
            if missing := [label for label, amount in ink.items() if amount < .012]:
                raise ValueError("Missing or clipped text in " + scene + ": " + ", ".join(missing))
            if LAN_LABEL in areas:
                badge = screen.crop(areas[LAN_LABEL]).convert("RGB")
                active = scene == "lan-running"
                matching = sum(1 for r, g, b in badge.getdata() if
                               (r > 130 and r > 2 * max(g, b) if active else max(r, g, b) < 50))
                if matching < badge.width * badge.height * .35:
                    raise ValueError("Wrong LAN status color in " + scene)
            if scene == "device-reopened":
                # On this light 420-dpi phone the central card has 12dp outer gutters.
                # Stale WebView tiles can paint part of a second LAN icon in the gutter.
                x, top, bottom = screen.width // 50, screen.height // 3, screen.height * 3 // 5
                margins = [(0, top, x, bottom), (screen.width - x, top, screen.width, bottom)]
                dark = sum(sum(screen.crop(box).convert("L").histogram()[:120]) for box in margins)
                if dark > 10:
                    raise ValueError(f"Stale or duplicated content in phone gutters ({dark} dark pixels)")
report = {"image": os.environ["WIVRE_ANDROID_IMAGE"], "sdk": sdk, "form": "tablet" if tablet else "phone", "checks": summary, "appInfoRedPixels": red_pixels, "launcherIconRedPixels": tile_pixels, "screens": screens, "paintChecks": paint_checks}
(root / "display.json").write_text(json.dumps(report, indent=2) + "\n")
print("PASS", len(screens), "distinct Android screenshots with non-uniform content")
