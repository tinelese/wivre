"""Tiny ADB driver limited to an isolated, disposable virtual Wivre device."""

import argparse
import json
import os
import re
import subprocess
import sys
import time
import xml.etree.ElementTree as ET
from pathlib import Path

from wivre_version import ANDROID_PACKAGE, DEBUG_PACKAGE


class Device:
    def __init__(self, variant="debug"):
        parser = argparse.ArgumentParser(description=__doc__)
        parser.add_argument("apk", type=Path)
        parser.add_argument("output", type=Path)
        parser.add_argument("--serial", default="emulator-5586")
        parser.add_argument("--adb", default="adb")
        parser.add_argument("--port", default="5055")
        args = parser.parse_args()
        if not re.fullmatch(r"emulator-\d+", args.serial) or os.getuid() == 0:
            raise SystemExit(
                "Run as an ordinary user with an isolated Android emulator."
            )
        if variant == "release" and (
            os.environ.get("RUNNER_ENVIRONMENT") != "github-hosted"
            or not (os.environ.get("WIVRE_RELEASE_UPDATE") == "true" or os.environ.get("WIVRE_SIGNED_RELEASE") == "true")
            or args.serial != "emulator-5554" or args.port != "5037"
        ):
            raise RuntimeError("Release rehearsals require an isolated hosted emulator")
        if variant not in ("debug", "deviceqa", "release"):
            raise ValueError("Unknown test package")
        self.package = {
            "debug": DEBUG_PACKAGE,
            "deviceqa": ANDROID_PACKAGE + ".deviceqa",
            "release": ANDROID_PACKAGE,
        }[variant]
        self.apk = args.apk.resolve()
        self.device = args.serial
        self.out = args.output.resolve()
        self.out.mkdir(parents=True, exist_ok=True, mode=0o700)
        self.adb = [args.adb, "-P", args.port, "-s", args.serial]
        self.passed = []
        self.node_parents = {}
        if (
            self.shell("getprop", "ro.kernel.qemu") != "1"
            and self.shell("getprop", "ro.boot.qemu") != "1"
        ):
            raise SystemExit("Not an Android emulator.")
        self.sdk = self.shell("getprop", "ro.build.version.sdk")

        def failure(kind, e, tb):
            try:
                self.screenshot("failure")
            except Exception:
                pass
            sys.__excepthook__(kind, e, tb)

        sys.excepthook = failure

    def install(self):
        if (
            "package:" + self.package
            in self.shell("pm", "list", "packages", self.package).splitlines()
        ):
            raise RuntimeError("Use a clean virtual profile")
        # Stage the complete package before asking PackageManager to install it.
        # This avoids a long-lived binder pipe while the image is finishing boot.
        flags = [] if self.package == ANDROID_PACKAGE else ["-t"]
        result = self.run("install", "--no-streaming", *flags, str(self.apk), timeout=420)
        assert b"Success" in result, result[:120]
        if int(self.sdk) >= 26:
            self.shell("wm", "dismiss-keyguard")
        else:
            self.shell("input", "keyevent", "KEYCODE_MENU")
        self.shell("settings", "put", "system", "screen_off_timeout", "3600000")
        self.night(False)
        self.start()

    def night(self, enabled):
        # A first boot may briefly restart UiModeManager. Check the applied
        # resource configuration instead of assuming the setting took effect.
        if int(self.sdk) < 29:
            if enabled:
                raise RuntimeError("System dark theme requires Android 10 or newer")
            return
        mode = "yes" if enabled else "no"
        for _ in range(10):
            try:
                self.shell("cmd", "uimode", "night", mode, timeout=20)
                time.sleep(1)
                config = self.shell("am", "get-config", timeout=15).splitlines()[0]
                if bool(re.search(r"(?:^|-)night(?:-|$)", config)) == enabled and "config:" in config:
                    return
            except (IndexError, subprocess.CalledProcessError, subprocess.TimeoutExpired):
                pass
            time.sleep(2)
        raise RuntimeError("Could not apply Android night mode " + mode)

    def run(self, *cmd, timeout=200):
        return subprocess.check_output([*self.adb, *cmd], timeout=timeout)

    def shell(self, *cmd, timeout=200):
        return self.run("shell", *cmd, timeout=timeout).decode(errors="replace").strip()

    def screenshot(self, name):
        data = self.run("exec-out", "screencap", "-p")
        if not data.startswith(b"\x89PNG"):
            raise RuntimeError("screen capture failed")
        (self.out / (name + ".png")).write_bytes(data)

    def ui(self):
        # ADB exec-out escapes its arguments. Use separate operations to avoid
        # making the XML dump depend on nested shell quotation.
        target = "/data/local/tmp/wivre-view.xml"
        # During an activity hand-off UiAutomation may temporarily have no
        # root. Never read the previous screen's XML or repeat the gesture.
        for _ in range(3):
            result = self.shell("uiautomator", "dump", target, timeout=40)
            if target in result:
                break
            time.sleep(0.6)
        if target not in result:
            raise RuntimeError("UI dump did not finish: " + result[:110])
        raw = self.run("exec-out", "cat", target, timeout=20)
        root = ET.fromstring(raw)
        self.node_parents = {
            child: parent
            for parent in root.iter("node")
            for child in parent
            if child.tag == "node"
        }
        return list(root.iter("node"))

    def matches(self, data, label):
        needle = label.casefold()
        nodes = [
            e
            for e in data
            if e.get("package") == self.package
            and (e.get("text") or e.get("content-desc"))
        ]
        exact = [
            e for e in nodes
            if needle in (
                e.get("text", "").casefold(),
                e.get("content-desc", "").casefold(),
            )
        ]
        if exact:
            return exact
        # Android WebView can expose a whole card's title and description as
        # one accessibility node, especially for nested React controls.
        return [
            e for e in nodes
            if needle in e.get("text", "").casefold()
            or needle in e.get("content-desc", "").casefold()
        ]

    def wait_for(self, label, attempts=8):
        reason = "No matching control"
        for _ in range(attempts):
            time.sleep(0.8)
            try:
                data = self.ui()
            except (
                RuntimeError,
                subprocess.CalledProcessError,
                subprocess.TimeoutExpired,
                ET.ParseError,
            ) as exc:
                reason = str(exc)[:150]
                continue
            if label == "个人网关":
                app = [n for n in data if n.get("package") == self.package]
                # Only structural data and known public labels. Never log node text,
                # a UI hierarchy, paths, dynamic project details or credentials.
                sample = {
                    "nodes": len(app),
                    "home": bool(self.matches(data, label)),
                    "sharing": bool(self.matches(data, "局域网访问")),
                    "views": [{"bounds": n.get("bounds"), "children": len(n),
                               "focused": n.get("focused") == "true"}
                              for n in app if n.get("class") == "android.webkit.WebView"],
                }
                with (self.out / "workspace-tree.jsonl").open("a") as history:
                    history.write(json.dumps(sample) + "\n")
            if self.matches(data, label):
                return data
            visible = sum(e.get("package") == self.package for e in data)
            reason = f"App nodes {visible}, total nodes {len(data)}"
        raise RuntimeError(f"Not visible: {label}. {reason}")

    def wait_for_system_text(self, label, timeout=20):
        needle = label.casefold()
        deadline = time.monotonic() + timeout
        reason = "No matching system control"
        while time.monotonic() < deadline:
            time.sleep(0.5)
            try:
                data = self.ui()
            except (
                RuntimeError,
                subprocess.CalledProcessError,
                subprocess.TimeoutExpired,
                ET.ParseError,
            ) as exc:
                reason = str(exc)[:150]
                continue
            if any(
                needle in (node.get("text", "") + " " + node.get("content-desc", "")).casefold()
                for node in data
            ):
                return data
            reason = "System UI nodes " + str(len(data))
        raise RuntimeError(f"System UI text not visible: {label}. {reason}")

    def tap(self, el):
        x, y, r, b = map(int, re.findall(r"\d+", el.get("bounds")))
        assert r > x and b > y, el.get("bounds")
        self.shell("input", "tap", str((x + r) // 2), str((y + b) // 2))

    def click(self, data, label, index=0):
        matches = self.matches(data, label)
        clickable = [node for node in matches if node.get("clickable") == "true"]
        if not clickable:
            for node in matches:
                parent = self.node_parents.get(node)
                while parent is not None:
                    if parent.get("clickable") == "true":
                        clickable.append(parent)
                        break
                    parent = self.node_parents.get(parent)
        self.tap((clickable or matches)[index])

    def start(self):
        status = self.shell(
            "am",
            "start",
            "-W",
            "-n",
            self.package + "/io.github.tinelese.wivre.MainActivity",
        )
        assert "Error:" not in status, status[:120]

    def pass_check(self, label):
        self.passed.append(label)
        print("PASS", label, flush=True)
        (self.out / "android.json").write_text(
            json.dumps(
                {
                    "sdk": self.sdk,
                    "hardware": self.device,
                    "package": self.package,
                    "passed": self.passed,
                },
                indent=2,
            )
            + "\n"
        )

    def add(self, name, url, first):
        button = "Add gateway address" if first else "Add another gateway"
        self.click(self.wait_for(button), button)
        self.submit_address(name, url)
        return self.wait_for(name)

    def submit_address(self, name, url, confirm="Add", check_focus=False):
        # Showing the IME moves the entire dialog. Never reuse the second
        # field's screen coordinates from before the first field had focus.
        for index, value in enumerate((name, url)):
            form = self.wait_for(confirm)
            edits = [e for e in form if e.get("class") == "android.widget.EditText"]
            assert len(edits) == 2
            self.tap(edits[index])
            if check_focus:
                ready = self.wait_for(confirm)
                fields = [el for el in ready if el.get("class") == "android.widget.EditText"]
                print("Chinese editor focus", index,
                      [(el.get("focused"), el.get("bounds")) for el in fields], flush=True)
                if len(fields) != 2 or fields[index].get("focused") != "true":
                    raise RuntimeError("Input focus missed the requested field")
            self.shell("input", "text", value)
            if index == 1:
                # Some emulator IMEs drop the final keystroke of an ADB burst.
                # Only append a missing suffix in the focused URL input.
                for _ in range(3):
                    ready = self.wait_for(confirm)
                    fields = [e for e in ready if e.get("class") == "android.widget.EditText"]
                    assert len(fields) == 2 and fields[1].get("focused") == "true"
                    actual = fields[1].get("text", "")
                    if actual == value:
                        break
                    assert actual and value.startswith(actual), "Unexpected gateway input"
                    self.shell("input", "text", value[len(actual):])
        form = self.wait_for(url)
        fields = [e.get("text") for e in form if e.get("class") == "android.widget.EditText"]
        assert fields == [name, url], "Gateway editor did not receive both inputs"
        self.click(form, confirm)
