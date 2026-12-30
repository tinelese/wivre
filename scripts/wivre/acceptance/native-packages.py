#!/usr/bin/env python3
"""Exercise the actual Windows installer or macOS bundle on a disposable GitHub VM."""
import json
import os
from pathlib import Path
import platform
import re
import shutil
import socket
import subprocess
import sys
import time
import urllib.error
import urllib.request
import uuid
import zipfile

from fetch_candidate import digest, require

WINDOWS = sys.platform == "win32"
PORT = 18090
opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))


def fetch(path):
    with opener.open(f"http://127.0.0.1:{PORT}/" + path, timeout=4) as response:
        require(response.status == 200, "Unexpected HTTP status")
        return response.read(1024 * 1024)


def wait_until(check, seconds, description):
    deadline = time.monotonic() + seconds
    while time.monotonic() < deadline:
        if check():
            return
        time.sleep(0.5)
    raise TimeoutError(description)


def stop(process):
    if process.poll() is None:
        process.terminate()
        try:
            process.wait(timeout=12)
        except subprocess.TimeoutExpired:
            process.kill()
            process.wait(timeout=12)


def capture_windows(process, view):
    # A profile rehearsal launches the previous package first. Never treat
    # an image of that package as evidence for the candidate.
    if not WINDOWS:
        return
    target = Path(os.environ["RUNNER_TEMP"]) / "native-evidence" / f"windows-{view}.png"
    subprocess.run([
        "powershell", "-NoProfile", "-NonInteractive", "-File",
        str(Path(__file__).with_name("capture-desktop.ps1")),
        "-ApplicationId", str(process.pid), "-OutputFile", str(target), "-View", view,
    ], stdin=subprocess.DEVNULL, timeout=85, check=True)
    if view == "workspace":
        require(target.with_name("windows-personal.png").is_file(), "Missing activated desktop workspace")
    require(target.is_file() and target.read_bytes()[:8] == bytes.fromhex("89504e470d0a1a0a"), "Invalid PNG")


def capture_installer(process, view):
    subprocess.run([
        "powershell", "-NoProfile", "-NonInteractive", "-File",
        str(Path(__file__).with_name("installer-panels.ps1")),
        "-ApplicationId", str(process.pid), "-View", view,
    ], stdin=subprocess.DEVNULL, timeout=96, check=True)
    for name in (["setup", "browse"] if view == "setup" else [view]):
        path = Path(os.environ["RUNNER_TEMP"]) / "native-evidence" / f"windows-{name}.png"
        require(path.is_file() and path.read_bytes().startswith(b"\x89PNG\r\n\x1a\n"), "Invalid panel PNG")


def desktop_environment(home, profile):
    env = {k: v for k, v in os.environ.items()
           if not k.upper().startswith(("GH_", "GITHUB_", "ACTIONS_", "RUNNER_"))}
    env["HOME"] = str(home)
    if WINDOWS:
        env["APPDATA"] = str(profile.parent)
    elif sys.platform == "linux":
        env.update(
            XDG_CONFIG_HOME=str(home / ".config"), XDG_DATA_HOME=str(home / ".local/share"),
            XDG_CACHE_HOME=str(home / ".cache"), XDG_STATE_HOME=str(home / ".local/state"),
            XDG_RUNTIME_DIR=str(home), LIBGL_ALWAYS_SOFTWARE="1",
            WEBKIT_DISABLE_DMABUF_RENDERER="1", GDK_BACKEND="x11",
        )
    return env


def run_launcher(app, home, profile):
    """Show the actual first-launch window without starting the gateway."""
    profile.parent.mkdir(parents=True, exist_ok=True)
    process = subprocess.Popen(
        [str(app)], cwd=home, env=desktop_environment(home, profile),
        stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
    )

    try:
        if WINDOWS:
            capture_windows(process, "launcher")
        else:
            time.sleep(3)
        require(process.poll() is None, f"Launcher exited ({process.returncode})")
        with socket.socket() as check:
            check.settimeout(1)
            require(check.connect_ex(("127.0.0.1", PORT)) != 0, "The chooser started a listener")
        require(not (profile / "wivre.db").exists(), "Chooser created a gateway database")
    finally:
        stop(process)


def run_app(app, home, profile, *, capture=False):
    with socket.socket() as probe:
        # The gateway can restart while its previous connections are in
        # TIME_WAIT. Match the server's Unix reuse behavior and still refuse
        # an active listener on this port.
        if not WINDOWS:
            probe.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        probe.bind(("127.0.0.1", PORT))
        probe.listen(1)
    process = subprocess.Popen(
        [str(app), "--local"], cwd=home, env=desktop_environment(home, profile),
        stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
    )

    def running():
        require(process.poll() is None, f"Desktop exited ({process.returncode})")
        try:
            return bool(json.loads(fetch("admin/system/status"))) and (profile / "owner.secret").is_file()
        except (OSError, urllib.error.URLError, ValueError):
            return False

    try:
        wait_until(running, 135, "Local gateway not ready in a clean profile")
        meta = json.loads(fetch("meta/wivre.json"))
        require(meta["product"] == "wivre" and meta["managementProtocolVersion"] == 1, "Wrong gateway")
        instance = uuid.UUID(meta["instanceId"])
        html = fetch("").lower()
        require(b"<html" in html and b"<script" in html and b"wivre" in html, "Missing embedded UI")
        files = [profile / n for n in ("config.yml", "owner.secret", "wivre.db")]
        require(all(f.is_file() and f.stat().st_size > 0 for f in files), "Incomplete local profile")
        if not WINDOWS:
            require(all(f.stat().st_mode & 0o077 == 0 for f in files[:2]), "Profile permissions")
        time.sleep(8)
        require(running(), "Gateway failed once the desktop had loaded")
        if capture:
            capture_windows(process, "workspace")
        return instance
    finally:
        stop(process)


def main():
    require(os.environ.get("RUNNER_ENVIRONMENT") == "github-hosted", "Hosted runners only")
    require(sys.platform in ("win32", "darwin", "linux"), "Unsupported OS")
    require(not os.environ.get("GH_TOKEN"), "Keep the GitHub token out of the launch step")
    temp = Path(os.environ["RUNNER_TEMP"])
    kit = temp / "wivre-packages"
    result = temp / "native-evidence"
    result.mkdir()
    shutil.copyfile(kit / "candidate.json", result / "candidate.json")
    (result / "revision.txt").write_text(os.environ["GITHUB_SHA"] + "\n")
    report = {"os": platform.system(), "release": platform.release(), "arch": platform.machine(), "checks": []}

    def passed(label):
        print("PASS", label, flush=True)
        report["checks"].append(label)
        (result / "native.json").write_text(json.dumps(report, indent=2) + "\n")

    if WINDOWS:
        version = json.loads((kit / "candidate.json").read_text())["version"]
        beta = re.fullmatch(r"1[.]0[.]0-beta([0-9]+)", version)
        if beta and int(beta[1]) >= 20:
            os.environ["WIVRE_VERIFY_CONTROLS"] = "1"
        verify_contrast = beta and int(beta[1]) >= 23
        if verify_contrast:
            os.environ["WIVRE_VERIFY_ACCESSIBILITY"] = "1"
        setup = next(kit.glob("*.exe"))
        chooser = subprocess.Popen([str(setup)], cwd=temp, stdin=subprocess.DEVNULL)
        try:
            if beta and int(beta[1]) >= 21:
                capture_installer(chooser, "setup")
                passed("Candidate setup follows the OS language and message font and returns the chosen path")
            else:
                capture_windows(chooser, "setup")
            passed("Interactive setup displays Wivre artwork before installation")
        finally:
            stop(chooser)
        if verify_contrast:
            subprocess.run([
                "powershell", "-NoProfile", "-NonInteractive", "-File",
                str(Path(__file__).with_name("installer-contrast.ps1")),
                "-SetupFile", str(setup), "-OutputDirectory", str(result), "-Prefix", "windows",
            ], stdin=subprocess.DEVNULL, timeout=195, check=True)
            passed("Windows UI Automation names, focus order and live system contrast in the installer and chooser")
    previous = temp / "wivre-previous"
    if previous.is_dir() or sys.platform == "linux":
        from desktop_restore import rehearse
        if previous.is_dir():
            shutil.copyfile(previous / "candidate.json", result / "previous.json")
        installed = rehearse(temp, kit, previous if previous.is_dir() else None, report, passed, run_app, run_launcher)
        if WINDOWS and beta and int(beta[1]) >= 21:
            # NSIS _?= keeps this confirmation window in the process we own.
            uninstall = installed.with_name("Uninstall.exe")
            command = subprocess.list2cmdline([str(uninstall)]) + " _?=" + str(installed.parent)
            preview = subprocess.Popen(command, cwd=temp, stdin=subprocess.DEVNULL)
            try:
                capture_installer(preview, "uninstall")
                preview.wait(timeout=25)
                require(installed.is_file() and uninstall.is_file(), "Cancel removed installation files")
                passed("Localized uninstall preview cancelled with application and uninstaller intact")
            finally:
                stop(preview)
        return

    root = temp / "wivre-native-test"
    root.mkdir()
    home = root / "Temporary user"
    home.mkdir()
    apps = root / "Applications"
    apps.mkdir()
    if WINDOWS:
        profile = home / "Roaming" / "Wivre"
        profile.parent.mkdir()
        installer = next(kit.glob("*.exe"))
        target = apps / "Wivre"
        app = target / "Wivre.exe"
        with zipfile.ZipFile(next(kit.glob("*portable.zip"))) as archive:
            portable = root / "Portable"
            portable.mkdir()
            for name in ("Wivre.exe", "icon.png", "tray-template.png", "tray.png", ".mygo-files"):
                with archive.open(name) as src, (portable / name).open("xb") as dest:
                    shutil.copyfileobj(src, dest)
        require(not target.exists(), "Installation directory must be new")
        # NSIS requires an unquoted /D= argument at the very end.
        command = subprocess.list2cmdline([str(installer), "/S"]) + " /D=" + str(target)
        subprocess.run(command, check=True, timeout=130)
        require((target / "Uninstall.exe").is_file(), "Missing uninstaller")
        for name in ("Wivre.exe", "icon.png", "tray-template.png", "tray.png"):
            require(digest(portable / name) == digest(target / name), "Installer mismatch " + name)
        passed("Per-user NSIS installation matches the portable executable and resources")
        second = portable / "Wivre.exe"
    else:
        profile = home / "Library" / "Application Support" / "Wivre"
        archive = next(kit.glob("*universal.zip"))
        bundle = apps / "Wivre.app"
        app = bundle / "Contents" / "MacOS" / "Wivre"
        subprocess.run(["ditto", "-x", "-k", str(archive), str(apps)], check=True, timeout=100)
        subprocess.run(["plutil", "-lint", str(bundle / "Contents" / "Info.plist")], check=True)
        subprocess.run(["lipo", str(app), "-verify_arch", "arm64", "x86_64"], check=True)
        require(os.access(app, os.X_OK), "Bundle executable is not runnable")
        passed("Original universal app extracted with both architectures and valid metadata")
        second = app
    require(not profile.exists(), "Test profile must be clean")
    run_launcher(app, home, profile)
    passed("First launch shows the Wivre gateway chooser without starting a listener")
    first = run_app(app, home, profile, capture=True)
    passed("Local gateway, v1 identity, embedded HTML, new SQLite profile and live desktop process")
    if WINDOWS:
        subprocess.run([str(target / "Uninstall.exe"), "/S"], timeout=120, check=True)
        wait_until(lambda: not target.exists(), 60, "Uninstall left application files")
        require((profile / "wivre.db").is_file(), "Uninstall removed the profile")
        passed("Silent uninstall removed application files and retained user data")
    else:
        relocated = root / "Moved app"
        relocated.mkdir()
        bundle.rename(relocated / bundle.name)
        second = relocated / bundle.name / "Contents" / "MacOS" / "Wivre"
        passed("Moved the original app after first launch")
    require(run_app(second, home, profile) == first, "Instance identity was lost")
    passed("Second launch from a different location retained the same gateway identity")


if __name__ == "__main__":
    main()
