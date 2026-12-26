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
            raise SystemExit("Run as an ordinary user with an isolated Android emulator.")
        if variant not in ("debug", "deviceqa"):
            raise ValueError("Unknown test package")
        self.package = "io.github.tinelese.wivre." + variant
        self.apk = args.apk.resolve()
        self.device = args.serial
        self.out = args.output.resolve()
        self.out.mkdir(parents=True, exist_ok=True, mode=0o700)
        self.adb = [args.adb, "-P", args.port, "-s", args.serial]
        self.passed = []
        if self.shell("getprop", "ro.kernel.qemu") != "1" and self.shell("getprop", "ro.boot.qemu") != "1":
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
        if "package:" + self.package in self.shell("pm", "list", "packages", self.package).splitlines():
            raise RuntimeError("Use a clean virtual profile")
        result = self.run("install", "-t", str(self.apk), timeout=420)
        assert b"Success" in result, result[:120]
        self.shell("wm", "dismiss-keyguard")
        self.shell("settings", "put", "system", "screen_off_timeout", "3600000")
        self.shell("cmd", "uimode", "night", "no")
        self.start()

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
        raw = self.run(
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

    def matches(self, data, label):
        return [
            e
            for e in data
            if e.get("package") == self.package
            and label.casefold() in (e.get("text", "").casefold(), e.get("content-desc", "").casefold())
        ]

    def wait_for(self, label):
        for _ in range(6):
            time.sleep(1)
            try:
                data = self.ui()
            except (RuntimeError, subprocess.CalledProcessError, ET.ParseError):
                continue
            if self.matches(data, label):
                return data
        raise RuntimeError("Not visible: " + label)

    def tap(self, el):
        x, y, r, b = map(int, re.findall(r"\d+", el.get("bounds")))
        assert r > x and b > y, el.get("bounds")
        self.shell("input", "tap", str((x + r) // 2), str((y + b) // 2))

    def click(self, data, label, index=0):
        self.tap(self.matches(data, label)[index])

    def start(self):
        status = self.shell(
            "am", "start", "-W", "-n", self.package + "/io.github.tinelese.wivre.MainActivity"
        )
        assert "Error:" not in status, status[:120]

    def pass_check(self, label):
        self.passed.append(label)
        print("PASS", label, flush=True)
        (self.out / "android.json").write_text(
            json.dumps(
                {"sdk": self.sdk, "hardware": self.device, "package": self.package, "passed": self.passed},
                indent=2,
            )
            + "\n"
        )

    def add(self, name, url, first):
        button = "Add gateway address" if first else "Add another gateway"
        self.click(self.wait_for(button), button)
        form = self.wait_for("Add a gateway")
        edits = [e for e in form if e.get("class") == "android.widget.EditText"]
        assert len(edits) == 2
        for field, value in zip(edits, [name, url]):
            self.tap(field)
            self.shell("input", "text", value)
        self.click(self.wait_for("Add"), "Add")
        return self.wait_for(name)
