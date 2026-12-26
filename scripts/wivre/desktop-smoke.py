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
            width, height, x, y = wait_for(lambda: window(480))
            time.sleep(1.3)
            shot("remote-launcher")
            click(x + width // 2, y + 338)

            def dialog():
                found = window(280)
                return found if found and found[1] < 330 else None

            dw, dh, dx, dy = wait_for(dialog, 25)
            time.sleep(0.55)
            shot("remote-changed")
            assert json.loads(book.read_text())[0]["instanceId"] == original
            print("PASS original bookmark unchanged until confirmation")
            click(dx + dw // 4, dy + dh - 16)
            wait_for(lambda: dialog() is None, 12)
            assert json.loads(book.read_text())[0]["instanceId"] == original
            time.sleep(0.8)
            click(x + width // 2, y + 338)
            dw, dh, dx, dy = wait_for(dialog, 25)
            time.sleep(0.7)
            click(dx + 3 * dw // 4, dy + dh - 16)
            wait_for(lambda: json.loads(book.read_text())[0]["instanceId"] == identity, 30)
            assert book.stat().st_mode & 0o077 == 0
            assert json.loads(book.read_text())[0]["address"] == base
            assert not (data / "owner.secret").exists()
            print("PASS cancelled and confirmed identity changes on a custom TLS port and path")
            width, height, x, y = wait_for(lambda: window(1100), 40)
            time.sleep(20)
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
                width, height, x, y = wait_for(lambda: window(480))
                time.sleep(1.2)
                shot("native-launcher")
                print("PASS launcher", width, height, flush=True)
                # Target the filled area of the rendered button away from its
                # label. A blank or obscured launcher must fail this check.
                tx, ty = x + width // 3, y + 144
                frame = ImageGrab.grab(xdisplay=os.environ["DISPLAY"]).convert("RGB")
                r, g, b = frame.getpixel((tx, ty))
                assert r > 130 and r > 2 * max(g, b), (tx, ty, r, g, b)
                click(tx, ty, enter=True)
                # A first click can just focus a newly mapped X11 window. Only
                # try once more if there is no startup or visual state change.
                time.sleep(3)
                if (not ready() and not (data / "config.yml").exists()
                        and window(480) == (width, height, x, y)):
                    box = (x, y + 194, x + width, y + height)
                    after = ImageGrab.grab(xdisplay=os.environ["DISPLAY"]).convert("RGB")
                    if after.crop(box).tobytes() == frame.crop(box).tobytes():
                        print("Launcher still idle after initial focus", flush=True)
                        click(x + 2 * width // 3, ty, enter=True)
            wait_for(ready, 65)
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
            assert endpoints == ["0100007F:" + format(18090, "04X")], endpoints
            print("PASS desktop listener restricted to 127.0.0.1:18090 and metadata v1", flush=True)
            for f in ("config.yml", "owner.secret"):
                wait_for(lambda: (data / f).is_file(), 15)
                assert (data / f).stat().st_mode & 0o077 == 0
            print("PASS temporary profile, local HTTP and file permissions", flush=True)
            width, height, _, _ = wait_for(lambda: window(1100), 35)
            time.sleep(16)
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
