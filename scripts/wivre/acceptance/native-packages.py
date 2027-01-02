#!/usr/bin/env python3
"""Exercise the actual Windows installer or macOS bundle on a disposable GitHub VM."""
import base64
import json
import os
from pathlib import Path
import platform
import re
import shutil
import socket
import ssl
import subprocess
import sys
import time
import urllib.error
import urllib.request
import uuid
import zipfile

from desktop_restore import (config_paths, connection, fingerprint, fixture, profile as desktop_profile, rehearse,
                             windows_install, windows_portable_data)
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


def desktop_environment(home, data_dir=None):
    env = {k: v for k, v in os.environ.items()
           if not k.upper().startswith(("GH_", "GITHUB_", "ACTIONS_", "RUNNER_"))}
    env["HOME"] = str(home)
    if WINDOWS:
        # Keep both legacy roots fixed across an in-place upgrade. Neither
        # the expected path nor the working directory selects the profile.
        env = {k: v for k, v in env.items()
               if not k.upper().startswith(("WIVRE_", "WEBVIEW2_", "MYGO_"))}
        for key, name in (("APPDATA", "Roaming"), ("LOCALAPPDATA", "Local")):
            folder = home / name
            folder.mkdir(exist_ok=True)
            env[key] = str(folder)
        env["USERPROFILE"] = str(home)
        if data_dir is not None:
            require(data_dir.is_absolute(), "Windows override must be absolute")
            env["WIVRE_DESKTOP_DATA_DIR"] = str(data_dir)
    elif sys.platform == "linux":
        env.update(
            XDG_CONFIG_HOME=str(home / ".config"), XDG_DATA_HOME=str(home / ".local/share"),
            XDG_CACHE_HOME=str(home / ".cache"), XDG_STATE_HOME=str(home / ".local/state"),
            XDG_RUNTIME_DIR=str(home), LIBGL_ALWAYS_SOFTWARE="1",
            WEBKIT_DISABLE_DMABUF_RENDERER="1", GDK_BACKEND="x11",
        )
    return env


def check_windows_location(app, home, profile, data_dir):
    require(profile == (data_dir or app.parent / "data"), "Unexpected Windows test location")
    saved = (profile / ".wivre-location").read_text(encoding="utf-8")
    require(Path(saved) == profile, "The desktop selected a different data directory")
    require((profile / "logs").is_dir() and (profile / "cache" / "WebView2").is_dir(),
            "Desktop cache and logs must be under the selected workspace")
    require(not (home / "data").exists(), "The working directory acquired a workspace")


def run_launcher(app, home, profile, *, data_dir=None):
    """Show the actual first-launch window without starting the gateway."""
    profile.parent.mkdir(parents=True, exist_ok=True)
    process = subprocess.Popen(
        [str(app)], cwd=home, env=desktop_environment(home, data_dir),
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
        if WINDOWS and profile != home / "Roaming" / "Wivre":
            check_windows_location(app, home, profile, data_dir)
            require(not (profile / "owner.secret").exists() and not (profile / "config.yml").exists(),
                    "Chooser initialized a local identity")
    finally:
        stop(process)


def check_desktop_https(profile, instance):
    ca = profile / "tls" / "wivre-ca.pem"
    public = ca.read_bytes()
    require(public.count(b"BEGIN CERTIFICATE") == 1 and b"PRIVATE KEY" not in public, "Wrong public CA file")
    context = ssl.create_default_context(cafile=str(ca))
    secure = urllib.request.build_opener(urllib.request.ProxyHandler({}), urllib.request.HTTPSHandler(context=context))
    base = "https://127.0.0.1:18443/"
    with secure.open(base + "meta/wivre.json", timeout=6) as response:
        require(uuid.UUID(json.load(response)["instanceId"]) == instance, "HTTP and HTTPS gateway identity mismatch")
    try:
        with secure.open(base + "codex/v1/user-auth-credential/whoami", timeout=6):
            raise AssertionError("Codex identity was available anonymously")
    except urllib.error.HTTPError as error:
        with error:
            require(error.code in {401, 404}, "Unexpected Codex authentication status")
    print("PASS managed desktop HTTPS verified with the public CA, gateway identity and Codex access rules", flush=True)


def supports_import_links(kit):
    version = json.loads((kit / "candidate.json").read_text())["version"]
    beta = re.fullmatch(r"1[.]0[.]0-beta([0-9]+)", version)
    return not beta or int(beta[1]) >= 33


def import_argument(marker):
    # A structurally valid fixture with no usable settings or credentials.
    envelope = {"format": "wivre.channels", "nonce": marker * 16, "sealed": "A" * 22}
    raw = json.dumps(envelope, separators=(",", ":")).encode()
    return "wivre://import#" + base64.urlsafe_b64encode(raw).rstrip(b"=").decode()


def check_import_launch(kit, app, home, identity, passed):
    if not supports_import_links(kit):
        return
    data = app.parent / "data" if WINDOWS else desktop_profile(home)
    with connection(data) as db:
        before = db.execute("select count(*) from channels").fetchone()
    require(run_app(app, home, data, as_import=True) == identity, "Link opened a different gateway")
    with connection(data) as db:
        require(db.execute("select count(*) from channels").fetchone() == before,
                "An import link created a channel without confirmation")
    for log in (data / "logs").glob("*.log"):
        contents = log.read_bytes()
        for marker in ("A", "B"):
            require(import_argument(marker).split("#")[1].encode() not in contents, "Import argument in desktop logs")
    passed("Import link reopened the initialized local workspace without logging the envelope or creating a channel")
    if sys.platform != "darwin":
        passed("A second import invocation handed off to the active desktop without starting another gateway")


def check_windows_protocol(kit, app, installed=True):
    if not supports_import_links(kit):
        return
    import winreg

    key = r"Software\Classes\wivre"
    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, key) as root:
            require(installed, "An uninstalled or portable copy owns the URL association")
            require(winreg.QueryValueEx(root, "URL Protocol") == ("", winreg.REG_SZ), "Missing URL Protocol flag")
            require(Path(winreg.QueryValueEx(root, "Wivre.Owner")[0]) == app, "Wrong URL owner")
            with winreg.OpenKey(root, r"shell\open\command") as command:
                value, kind = winreg.QueryValueEx(command, "")
                require(kind == winreg.REG_SZ and value.casefold() == f'"{app}" "%1"'.casefold(),
                        "Unexpected import program or argument quoting")
    except FileNotFoundError:
        require(not installed, "Missing per-user Wivre URL association")


def run_app(app, home, profile, *, capture=False, data_dir=None, as_import=False):
    with socket.socket() as probe:
        # The gateway can restart while its previous connections are in
        # TIME_WAIT. Match the server's Unix reuse behavior and still refuse
        # an active listener on this port.
        if not WINDOWS:
            probe.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        probe.bind(("127.0.0.1", PORT))
        probe.listen(1)
    process = subprocess.Popen(
        [str(app), import_argument("A") if as_import else "--local"], cwd=home, env=desktop_environment(home, data_dir),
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
        if WINDOWS and profile != home / "Roaming" / "Wivre":
            check_windows_location(app, home, profile, data_dir)
            config_paths(profile)
            view = profile / "cache" / "WebView2"
            # An empty pre-created folder is insufficient evidence of cache use.
            wait_until(lambda: any(view.rglob("Local State")) or any(view.rglob("Preferences")),
                       35, "WebView2 did not write a profile beneath data/cache")
        if capture:
            # Only the new executable has managed TLS during an upgrade rehearsal.
            check_desktop_https(profile, instance)
            capture_windows(process, "workspace")
        if as_import and sys.platform != "darwin":
            relay = subprocess.Popen(
                [str(app), import_argument("B")], cwd=home, env=desktop_environment(home, data_dir),
                stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
            )
            try:
                wait_until(lambda: relay.poll() is not None, 15, "Second import did not reach the running desktop")
                require(relay.returncode == 0 and running(), "Second import disrupted the running gateway")
            finally:
                stop(relay)
        return instance
    finally:
        stop(process)


def verify_windows_update_resource(app, version):
    """Check the exact Unicode resource table used by the Windows helper."""
    import ctypes as ct
    from ctypes import wintypes as win

    info = ct.WinDLL("version.dll")
    size = info.GetFileVersionInfoSizeW
    size.argtypes = (win.LPCWSTR, ct.POINTER(win.DWORD))
    size.restype = win.DWORD
    read = info.GetFileVersionInfoW
    read.argtypes = (win.LPCWSTR, win.DWORD, win.DWORD, win.LPVOID)
    read.restype = win.BOOL
    query = info.VerQueryValueW
    query.argtypes = (win.LPVOID, win.LPCWSTR, ct.POINTER(win.LPVOID), ct.POINTER(win.UINT))
    query.restype = win.BOOL
    n = size(str(app), None)
    require(0 < n <= 1 << 20, "Unexpected Windows version resource size")
    block = ct.create_string_buffer(n)
    require(read(str(app), 0, n, block), "Missing Windows update resource")
    for key, expected in (("FileVersion", version), ("OriginalFilename", "Wivre.exe"),
                          ("MyGoIdentifier", "io.github.tinelese.wivre.desktop")):
        text, length = win.LPVOID(), win.UINT()
        ok = query(block, r"\StringFileInfo\040904b0" + "\\" + key, ct.byref(text), ct.byref(length))
        require(ok and text.value and length.value == len(expected) + 1
                and ct.wstring_at(text, length.value - 1) == expected, "Wrong updater identity for " + key)


def extract_windows_portable(kit, directory):
    directory.mkdir()
    app = directory / "Wivre.exe"
    with zipfile.ZipFile(next(kit.glob("*portable.zip"))) as archive:
        require(archive.namelist() == ["Wivre.exe"], "Unexpected portable files")
        with archive.open("Wivre.exe") as src, app.open("xb") as dest:
            shutil.copyfileobj(src, dest)
    if windows_portable_data(kit):
        verify_windows_update_resource(app, json.loads((kit / "candidate.json").read_text())["version"])
        print("PASS Windows helper compatibility, stable filename, product identifier and file version", flush=True)
    return app


def cancel_uninstall(app, temp, passed):
    # NSIS _?= keeps this confirmation window in the process we own.
    uninstall = app.with_name("Uninstall.exe")
    data = app.parent / "data"
    before = fingerprint(data / name for name in ("config.yml", "owner.secret", "wivre.db")) if data.is_dir() else {}
    command = subprocess.list2cmdline([str(uninstall)]) + " _?=" + str(app.parent)
    preview = subprocess.Popen(command, cwd=temp, stdin=subprocess.DEVNULL)
    try:
        capture_installer(preview, "uninstall")
        preview.wait(timeout=25)
        require(app.is_file() and uninstall.is_file(), "Cancel removed installation files")
        require(fingerprint(before) == before, "Cancel changed the installed profile")
        passed("Localized uninstall preview cancelled with application and uninstaller intact")
    finally:
        stop(preview)


def move_stopped_profile(source, target):
    # The WebView process can outlive the host briefly after termination.
    # Rename on the same volume preserves the private Windows ACL.
    def move():
        require(not target.exists(), "Refuse to overlay another Windows workspace")
        try:
            source.rename(target)
        except PermissionError:
            return False
        return True

    wait_until(move, 45, "WebView2 did not release the stopped profile")


def windows_lifecycle(kit, app, home, identity, portable, passed, legacy_files=None):
    target = app.parent
    data = target / "data"
    require(digest(portable) == digest(app), "Installed executable differs from the portable edition")
    check_windows_protocol(kit, app)
    payload = {app, target / "Uninstall.exe", target / ".mygo-files"}
    payload.update(target / name for name in ("icon.png", "tray.png", "tray-template.png")
                   if (target / name).exists())
    require(all(p.is_file() for p in payload), "Missing application files")
    guards = [target / "user notes.txt", target / "Other folder" / "Wivre.exe.backup",
              data / "user-file.txt", data / "cache" / "WebView2" / "wivre-retention-check"]
    for guard in guards:
        guard.parent.mkdir(parents=True, exist_ok=True)
        with guard.open("x", encoding="utf-8") as f:
            f.write("keep " + guard.name)
    protected = fingerprint([*guards, data / "owner.secret", data / "tls" / "wivre-ca.pem"])
    state = [*protected, data / "config.yml", data / "wivre.db", data / ".wivre-location"]
    fixture(data, None, "Retained installation")
    before = fingerprint(state)
    require(windows_install(kit, target) == app and fingerprint(state) == before,
            "Same-directory setup replaced user files")
    require(run_app(app, home, data) == identity, "Setup replaced the existing gateway")
    fixture(data, "Retained installation")
    require(fingerprint(protected) == protected, "Setup replaced owner or user files")
    passed("Same-directory setup reopened the same gateway, owner, browser cache and project")

    before = fingerprint(state)
    # Even an edited updater manifest must not extend the uninstaller's
    # compiled list of files. These are all disposable fixture objects.
    with (target / ".mygo-files").open("a", encoding="utf-8") as manifest:
        manifest.write("\nuser notes.txt\nOther folder\ndata\n")
    subprocess.run([str(target / "Uninstall.exe"), "/S"], timeout=120, check=True)
    wait_until(lambda: all(not file.exists() for file in payload), 60, "Uninstall left application files")
    check_windows_protocol(kit, app, installed=False)
    require(fingerprint(state) == before, "Uninstall changed workspace or unrelated files")
    passed("Silent uninstall removed the packaged files and retained data and unrelated files")

    carried = portable.parent / "data"
    move_stopped_profile(data, carried)
    try:
        require(run_app(portable, home, carried) == identity, "Moving data to portable lost the gateway")
        check_windows_protocol(kit, app, installed=False)
        require(digest(carried / "owner.secret") == protected[data / "owner.secret"], "Portable replaced the owner")
        require(digest(carried / "tls" / "wivre-ca.pem") == protected[data / "tls" / "wivre-ca.pem"],
                "Moving a portable workspace changed its CA")
        fixture(carried, "Retained installation", "Moved to portable")
        config_paths(carried)
    finally:
        move_stopped_profile(carried, data)
    passed("The single-file portable executable reopened the moved workspace and relocated SQLite and logs")

    before = fingerprint(state)
    require(windows_install(kit, target) == app and fingerprint(state) == before, "Reinstall replaced user files")
    check_windows_protocol(kit, app)
    if supports_import_links(kit):
        passed("Per-user URL association follows installation and uninstall, never a portable launch")
    require(run_app(app, home, data) == identity, "Reinstall created a different gateway")
    fixture(data, "Moved to portable")
    require(fingerprint(protected) == protected, "Reinstall changed owner or unrelated files")
    passed("Reinstall retained the original identity, owner, browser cache and portable edits")

    # With an AppData backup, use a separate disposable user so the clean
    # portable launch will not intentionally import that backup a second time.
    fresh = home
    if legacy_files:
        require(fingerprint(legacy_files) == legacy_files, "Reinstallation touched the old profile")
        fresh = portable.parent / "Temporary user"
        fresh.mkdir()
    else:
        require(not (home / "Roaming" / "Wivre" / "wivre.db").exists(),
                "Setup created a second database in the roaming profile")
    before = fingerprint(state)
    other = run_app(portable, fresh, carried)
    require(other != identity and digest(carried / "owner.secret") != protected[data / "owner.secret"],
            "A clean portable launch reused the installed workspace")
    require(digest(carried / "tls" / "wivre-ca.pem") != protected[data / "tls" / "wivre-ca.pem"],
            "Independent workspaces shared a CA")
    fixture(carried, None, "Independent portable")
    require(run_app(portable, fresh, carried) == other, "Portable failed to retain its own gateway identity")
    fixture(carried, "Independent portable")
    require(fingerprint(state) == before, "Portable writes changed the installed workspace")
    require(not (fresh / "Roaming" / "Wivre" / "wivre.db").exists(), "Portable created a roaming database")
    legacy_view = fresh / "Local" / "Wivre" / "WebView2"
    require(not any(legacy_view.rglob("Local State")) and not any(legacy_view.rglob("Preferences")),
            "Portable wrote a second browser profile under LocalAppData")
    passed("A fresh portable copy remained independent after a write and restart")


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
        if previous.is_dir():
            shutil.copyfile(previous / "candidate.json", result / "previous.json")
        installed, home, first, legacy_files = rehearse(
            temp, kit, previous if previous.is_dir() else None, report, passed, run_app, run_launcher)
        check_import_launch(kit, installed, home, first, passed)
        if WINDOWS and beta and int(beta[1]) >= 21:
            cancel_uninstall(installed, temp, passed)
        if windows_portable_data(kit):
            second = extract_windows_portable(kit, temp / "Independent portable")
            windows_lifecycle(kit, installed, home, first, second, passed, legacy_files)
        return

    root = temp / "wivre-native-test"
    root.mkdir()
    home = root / "Temporary user"
    home.mkdir()
    apps = root / "Applications"
    apps.mkdir()
    if WINDOWS:
        # After uninstall only the retained workspace identifies a custom
        # location to a new installer. Exercise a non-default folder name.
        target = apps / ("Personal gateway" if windows_portable_data(kit) else "Wivre")
        require(not target.exists(), "Installation directory must be new")
        second = extract_windows_portable(kit, root / "Portable")
        app = windows_install(kit, target)
        profile = target / "data" if windows_portable_data(kit) else home / "Roaming" / "Wivre"
        require(digest(second) == digest(app), "Installer executable mismatch")
        passed("Per-user NSIS installation matches the single-file portable executable")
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
    check_import_launch(kit, app, home, first, passed)
    passed("Local gateway, v1 identity, embedded HTML, new SQLite profile and live desktop process")
    if windows_portable_data(kit):
        cancel_uninstall(app, temp, passed)
        windows_lifecycle(kit, app, home, first, second, passed)
        return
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
