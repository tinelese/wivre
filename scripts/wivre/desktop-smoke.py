#!/usr/bin/env python3
"""Native smoke test. Run only as an unprivileged user inside xvfb-run."""

import ctypes as ct
from ctypes.util import find_library
import json
import os
from pathlib import Path
import re
import signal
import ssl
import uuid
from contextlib import ExitStack
import socket
import subprocess
import sys
import tempfile
import time
import urllib.request
from PIL import ImageGrab


def window_tree():
    return subprocess.check_output(["xwininfo", "-root", "-tree"], text=True, timeout=6)


def window(width):
    for line in window_tree().splitlines():
        if "wivre" not in line.lower():
            continue
        dims = re.search(r"(\d+)x(\d+)[-+]\d+[-+]\d+\s+([-+]\d+)([-+]\d+)", line)
        if dims and int(dims.group(1)) >= width:
            return tuple(map(int, dims.groups()))


def painted_launcher():
    # xwininfo reports the initial (0, 0) geometry while GTK is still
    # mapping the window. The current launcher uses a dark glass surface, so
    # readiness is based on several non-black painted samples rather than a
    # single coral button pixel.
    bounds = window(480)
    if not bounds:
        return None
    width, height, x, y = bounds
    if width < 500 or height < 480:
        return None
    frame = ImageGrab.grab(xdisplay=os.environ["DISPLAY"]).convert("RGB")
    samples = [
        frame.getpixel((x + width * px // 10, y + height * py // 10))
        for px, py in ((1, 2), (3, 2), (5, 2), (7, 2), (9, 2),
                       (1, 5), (3, 5), (5, 5), (7, 5), (9, 5))
    ]
    if sum(max(pixel) > 10 for pixel in samples) < 4:
        return None
    return bounds if bounds == window(480) else None


def launcher_action(bounds, side):
    """Find the filled local action without depending on a font or DPI."""
    width, height, x, y = bounds
    frame = ImageGrab.grab(xdisplay=os.environ["DISPLAY"]).convert("RGB")
    left, right = (0.04, 0.48) if side == "local" else (0.52, 0.96)
    points = []
    for py in range(int(height * 0.42), int(height * 0.92), 4):
        for px in range(int(width * left), int(width * right), 4):
            r, g, b = frame.getpixel((x + px, y + py))
            if r > 130 and r > 1.35 * g and r > 1.2 * b:
                points.append((x + px, y + py))
    if points:
        points.sort()
        return points[len(points) // 2]
    return x + (width // 4 if side == "local" else 3 * width // 4), y + height - 80


def workspace_ready(remote=False):
    bounds = window(1100)
    if not bounds:
        return None
    width, height, x, y = bounds
    frame = ImageGrab.grab(bbox=(x, y, x + width, y + height), xdisplay=os.environ["DISPLAY"])
    shades = frame.convert("L").histogram()
    if len(shades) - shades.count(0) <= 80:
        return None
    if remote:
        # A primary action is visible on the gateway setup page.
        pixels = frame.convert("RGB").getdata()
        if sum(1 for r, g, b in pixels if r > 130 and r > 2 * max(g, b)) <= 2000:
            return None
    return bounds if bounds == window(1100) else None


def click(x, y, *, enter=False):
    x11 = ct.CDLL(find_library("X11"))
    ext = ct.CDLL(find_library("Xtst"))
    x11.XOpenDisplay.restype = ct.c_void_p
    display = ct.c_void_p(x11.XOpenDisplay(None))
    assert display.value
    try:
        # With no window manager the pointer may already be inside the new
        # launcher when it maps. Give GTK a real leave/enter event pair.
        if enter:
            assert ext.XTestFakeMotionEvent(display, -1, 1, 1, 0)
            x11.XSync(display, 0)
            time.sleep(0.25)
        assert ext.XTestFakeMotionEvent(display, -1, x, y, 0)
        x11.XSync(display, 0)
        time.sleep(0.25)
        for state in (1, 0):
            assert ext.XTestFakeButtonEvent(display, 1, state, 0)
            x11.XSync(display, 0)
            time.sleep(0.2)
    finally:
        x11.XCloseDisplay(display)


def wait_for(fn, timeout=35):
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        if proc.poll() is not None:
            raise RuntimeError("desktop process exited " + str(proc.returncode))
        result = fn()
        if result:
            return result
        time.sleep(0.45)
    raise TimeoutError(fn.__name__)


def ready():
    try:
        with urllib.request.urlopen("http://127.0.0.1:18090/admin/system/status", timeout=2) as f:
            return f.status == 200 and bool(json.load(f))
    except OSError:
        return False


def shot(name):
    image = ImageGrab.grab(xdisplay=os.environ["DISPLAY"])
    image.save(dest / (name + ".png"))


if os.getuid() == 0 or not os.getenv("DISPLAY") or os.environ.get("WIVRE_TEST_DISPLAY") != "isolated":
    raise SystemExit("Requires an isolated Xvfb display and an unprivileged user")
binary = Path(sys.argv[1]).resolve(strict=True)
dest = Path(sys.argv[2]).resolve()
dest.mkdir(mode=0o700, parents=True, exist_ok=True)


def port():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def finish(p):
    try:
        os.killpg(p.pid, signal.SIGTERM)
        p.wait(timeout=12)
    except ProcessLookupError:
        pass
    except subprocess.TimeoutExpired:
        os.killpg(p.pid, signal.SIGKILL)
        p.wait(timeout=8)


if sys.argv[3:4] == ["--remote"]:
    server = Path(sys.argv[4]).resolve(strict=True)
    with tempfile.TemporaryDirectory(prefix="wivre-tls-") as home, ExitStack() as stack:
        env = {
            key: os.environ[key]
            for key in ["PATH", "DISPLAY", "XAUTHORITY", "DBUS_SESSION_BUS_ADDRESS", "LANG"]
            if key in os.environ
        }
        env.update(
            HOME=home,
            XDG_CONFIG_HOME=home + "/.config",
            XDG_CACHE_HOME=home + "/.cache",
            XDG_DATA_HOME=home + "/.local/share",
            XDG_RUNTIME_DIR=home,
            TMPDIR=home,
            LIBGL_ALWAYS_SOFTWARE="1",
            WEBKIT_DISABLE_DMABUF_RENDERER="1",
            GDK_BACKEND="x11",
        )
        data = Path(home) / ".config" / "wivre-desktop"
        data.mkdir(parents=True, mode=0o700)
        service = Path(home) / "gateway"
        service.mkdir(mode=0o700)
        http, tls = port(), port()
        while http == tls:
            tls = port()
        base = "https://127.0.0.1:" + str(tls) + "/team/wivre/"
        subprocess.run(
            [
                "openssl",
                "req",
                "-x509",
                "-newkey",
                "rsa:2048",
                "-nodes",
                "-days",
                "1",
                "-subj",
                "/CN=localhost",
                "-addext",
                "subjectAltName=IP:127.0.0.1",
                "-keyout",
                "key.pem",
                "-out",
                "cert.pem",
            ],
            cwd=service,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            check=True,
        )
        (service / "config.yml").write_text(
            f"server:\n  host: 127.0.0.1\n  port: {http}\n  base_path: /team/wivre\n  https:\n    enabled: true\n    port: {tls}\n    cert_file: {service}/cert.pem\n    key_file: {service}/key.pem\ndb:\n  dsn: 'file:qa.db?cache=shared&_fk=1&_pragma=journal_mode(WAL)'\nlog:\n  level: warn\n  file:\n    enabled: false\n"
        )
        original = str(uuid.uuid4())
        book = data / "gateways.json"
        book.write_text(json.dumps([{"address": base, "instanceId": original}]))
        book.chmod(0o600)
        cert = str(service / "cert.pem")
        context = ssl.create_default_context(cafile=cert)
        app = subprocess.Popen(
            [str(server)],
            cwd=service,
            env={"PATH": env["PATH"], "HOME": str(service)},
            start_new_session=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        stack.callback(finish, app)
        for _ in range(170):
            try:
                with urllib.request.urlopen(base + "meta/wivre.json", context=context, timeout=2) as res:
                    identity = json.load(res)["instanceId"]
                break
            except OSError:
                time.sleep(0.2)
        else:
            raise TimeoutError("gateway not ready")
        assert identity != original
        # Trust this fixture only in the child process's mount namespace.
        # The host certificate store and the original profile stay untouched.
        anchor = os.getenv("WIVRE_TEST_ANCHOR")
        if anchor:
            # Only write the pre-created, user-owned temporary file. The
            # test VM exposes its inode read-only inside this namespace.
            temporary = Path(anchor)
            trust = Path("/etc/ssl/certs/ca-certificates.crt")
            if (
                not temporary.is_file() or temporary.is_symlink()
                or not temporary.name.startswith("wivre-test-anchor.")
                or temporary.stat().st_uid != os.getuid() or temporary.stat().st_size != 0
                or not temporary.samefile(trust)
            ):
                raise RuntimeError("The test CA is not mounted in an isolated namespace.")
            temporary.write_bytes(Path(cert).read_bytes())
            assert trust.read_bytes() == Path(cert).read_bytes()
            args = [str(binary)]
        else:
            args = [
                "bwrap",
                "--ro-bind",
                "/",
                "/",
                "--dev-bind",
                "/dev",
                "/dev",
                "--proc",
                "/proc",
                "--bind",
                home,
                home,
                "--ro-bind",
                cert,
                "/etc/ssl/certs/ca-certificates.crt",
                "--",
                str(binary),
            ]
        stderr = stack.enter_context(tempfile.TemporaryFile(dir=home))
        proc = subprocess.Popen(
            args, cwd=home, env=env, start_new_session=True, stdout=subprocess.DEVNULL, stderr=stderr
        )
        stack.callback(finish, proc)
        try:
            width, height, x, y = wait_for(painted_launcher, 120)
            shot("remote-launcher")
            click(*launcher_action((width, height, x, y), "remote"))

            def dialog():
                found = window(280)
                return found if found and found[1] < 330 else None

            dw, dh, dx, dy = wait_for(dialog, 60)
            time.sleep(0.55)
            shot("remote-changed")
            assert json.loads(book.read_text())[0]["instanceId"] == original
            print("PASS original bookmark unchanged until confirmation")
            click(dx + dw // 4, dy + dh - 16)
            wait_for(lambda: dialog() is None, 12)
            assert json.loads(book.read_text())[0]["instanceId"] == original
            time.sleep(0.8)
            click(*launcher_action((width, height, x, y), "remote"))
            dw, dh, dx, dy = wait_for(dialog, 60)
            time.sleep(0.7)
            click(dx + 3 * dw // 4, dy + dh - 16)
            wait_for(lambda: json.loads(book.read_text())[0]["instanceId"] == identity, 30)
            assert book.stat().st_mode & 0o077 == 0
            assert json.loads(book.read_text())[0]["address"] == base
            assert not (data / "owner.secret").exists()
            print("PASS cancelled and confirmed identity changes on a custom TLS port and path")
            width, height, x, y = wait_for(lambda: workspace_ready(remote=True), 120)
            time.sleep(2)
            shot("remote-workspace")
            image = ImageGrab.grab(bbox=(x, y, x + width, y + height), xdisplay=os.environ["DISPLAY"])
            occupied = len(image.convert("L").histogram()) - image.convert("L").histogram().count(0)
            assert occupied > 80, occupied
            # The Wivre setup screen includes a prominent red primary action.
            assert (
                sum(1 for r, g, b in image.convert("RGB").getdata() if r > 130 and r > g * 2 and r > b * 2)
                > 2000
            )
            assert proc.poll() is None
            print("PASS remote WebKit window", width, height, "shades", occupied)
        except Exception:
            shot("remote-failure")
            stderr.seek(0)
            for line in stderr.read().decode(errors="replace").splitlines():
                if any(
                    x in line.lower() for x in ["bwrap:", "error:", "warning:", "panic:", "failed to load"]
                ):
                    print(line[:120])
            raise

else:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 18090))
    with tempfile.TemporaryDirectory(prefix="wivre-desktop-") as home:
        env = {
            key: os.environ[key]
            for key in ["PATH", "DISPLAY", "XAUTHORITY", "DBUS_SESSION_BUS_ADDRESS", "LANG"]
            if key in os.environ
        }
        env.update(
            HOME=home,
            XDG_CONFIG_HOME=home + "/.config",
            XDG_CACHE_HOME=home + "/.cache",
            XDG_DATA_HOME=home + "/.local/share",
            XDG_RUNTIME_DIR=home,
            LIBGL_ALWAYS_SOFTWARE="1",
            WEBKIT_DISABLE_DMABUF_RENDERER="1",
            GDK_BACKEND="x11",
        )
        data = Path(home) / ".config" / "wivre-desktop"
        args = ["--local"] if "--local" in sys.argv else []
        # Do not let verbose fx logs fill a pipe while the test waits for startup.
        stderr = tempfile.TemporaryFile(dir=home)
        proc = subprocess.Popen(
            [str(binary), *args],
            cwd=home,
            env=env,
            start_new_session=True,
            stdout=subprocess.DEVNULL,
            stderr=stderr,
        )
        try:
            if not args:
                width, height, x, y = wait_for(painted_launcher, 120)
                shot("native-launcher")
                print("PASS launcher", width, height, flush=True)
                # The local card action is at the bottom of the left card.
                # Keep the click away from text so it works across DPI scales.
                tx, ty = launcher_action((width, height, x, y), "local")
                frame = ImageGrab.grab(xdisplay=os.environ["DISPLAY"]).convert("RGB")
                click(tx, ty, enter=True)
                # A first click can just focus a newly mapped X11 window. Only
                # try once more if there is no startup or visual state change.
                time.sleep(3)
                if (not ready() and not (data / "config.yml").exists()
                        and window(480) == (width, height, x, y)):
                    box = (x, y + height // 3, x + width, y + height)
                    after = ImageGrab.grab(xdisplay=os.environ["DISPLAY"]).convert("RGB")
                    if after.crop(box).tobytes() == frame.crop(box).tobytes():
                        print("Launcher still idle after initial focus", flush=True)
                        click(*launcher_action((width, height, x, y), "local"), enter=True)
            wait_for(ready, 120)
            with urllib.request.urlopen("http://127.0.0.1:18090/meta/wivre.json", timeout=5) as res:
                meta = json.load(res)
                assert (
                    meta["product"] == "wivre"
                    and meta["managementProtocolVersion"] == 1
                    and meta["instanceId"]
                )
            # Inspect this test process's own listening sockets only.
            sockets = {os.readlink(f) for f in Path("/proc", str(proc.pid), "fd").iterdir() if f.is_symlink()}
            endpoints = []
            for family in ["tcp", "tcp6"]:
                for row in Path("/proc", str(proc.pid), "net", family).read_text().splitlines()[1:]:
                    cols = row.split()
                    if cols[3] == "0A" and "socket:[" + cols[9] + "]" in sockets:
                        endpoints.append(cols[1])
            assert sorted(endpoints) == ["0100007F:" + format(port, "04X") for port in (18090, 18443)], endpoints
            ca = data / "tls" / "wivre-ca.pem"
            assert b"PRIVATE KEY" not in ca.read_bytes()
            context = ssl.create_default_context(cafile=str(ca))
            with urllib.request.urlopen("https://127.0.0.1:18443/meta/wivre.json", context=context, timeout=5) as res:
                assert json.load(res)["instanceId"] == meta["instanceId"]
            print("PASS loopback HTTP and verified HTTPS serve the same gateway", flush=True)
            for f in ("config.yml", "owner.secret", "tls/server.pem", "tls/wivre-ca.pem"):
                wait_for(lambda: (data / f).is_file(), 15)
                assert (data / f).stat().st_mode & 0o077 == 0
            print("PASS temporary profile, local HTTP and file permissions", flush=True)
            width, height, _, _ = wait_for(workspace_ready, 120)
            time.sleep(4)
            shot("native-workspace")
            assert proc.poll() is None
            # A blank WebKit window should fail even if the listener has started.
            frame = ImageGrab.grab(xdisplay=os.environ["DISPLAY"]).convert("L").histogram()
            assert len(frame) - frame.count(0) > 80
            print("PASS native workspace window", width, height, flush=True)
        except Exception:
            shot("native-failure")
            print(
                "Windows",
                *[line[:140] for line in window_tree().splitlines() if "wivre" in line.lower()][:5],
                sep="\n",
            )
            raise
        finally:
            try:
                os.killpg(proc.pid, signal.SIGTERM)
                _, err = proc.communicate(timeout=8)
            except (subprocess.TimeoutExpired, ProcessLookupError):
                try:
                    os.killpg(proc.pid, signal.SIGKILL)
                except ProcessLookupError:
                    pass
                _, err = proc.communicate(timeout=8)
            stderr.seek(0)
            err = stderr.read()
            stderr.close()
            for line in err.decode(errors="replace").splitlines():
                if re.search("bwrap|WebKit|Gtk-WARNING|error while loading|sandbox|panic:", line, re.I):
                    print(line.split("?")[0][:150])
