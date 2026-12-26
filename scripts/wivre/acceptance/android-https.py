#!/usr/bin/env python3
"""Local TLS smoke tests, using a one-use test CA for the deviceqa variant only."""

import http.client
import json
import os
import socket
import ssl
import subprocess
import tempfile
import threading
import time
import uuid
from contextlib import ExitStack
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

from android_device import Device

fixture = Path(os.environ["WIVRE_ANDROID_TEST_DIR"]).resolve()
gateway = Path(os.environ["WIVRE_TEST_GATEWAY"]).resolve()
prefixes = ["/home/lab/", "/team/wivre/"]
ids = [str(uuid.uuid4()), str(uuid.uuid4())]
state = {"gateway": False, "respond": True, "port": 0}
reports = []
seen = []


class Proxy(BaseHTTPRequestHandler):
    def log_message(self, *args):
        return

    def reply(self, status=200, data=b"", kind="text/plain; charset=utf-8", headers=()):
        self.send_response(status)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        for k, v in headers:
            self.send_header(k, v)
        self.end_headers()
        if data:
            self.wfile.write(data)

    def do_GET(self):
        path = urlsplit(self.path).path
        n = next((i for i, p in enumerate(prefixes) if path.startswith(p)), None)
        if n is None:
            self.reply(404)
            return
        sub = path[len(prefixes[n]) :]
        if sub.startswith("ready/"):
            reports.append((n, sub[6:]))
            self.reply(204)
        elif sub == "meta/wivre.json" and not (n == 1 and state["gateway"]):
            self.reply(
                200,
                json.dumps(
                    {
                        "product": "wivre",
                        "managementProtocolVersion": 1,
                        "instanceId": ids[n],
                    }
                ).encode(),
                "application/json",
            )
        elif not state["respond"] and sub == "":
            self.reply(503, b"unavailable")
        elif n == 1 and state["gateway"]:
            self.forward()
        elif sub == "":
            page = """<!doctype html><html lang="en"><meta name="viewport" content="width=device-width,initial-scale=1">
            <title>Wivre local test</title><h1>Private Wivre test</h1><p id="t"></p>
            <script>
            const key='wivre-device-proof';
            const was=localStorage.getItem(key)||'fresh';
            localStorage.setItem(key,'site-NUMBER');
            document.querySelector('#t').textContent='Profile NUMBER loaded';
            fetch('ready/'+was);
            </script></html>""".replace("NUMBER", str(n))
            self.reply(200, page.encode(), "text/html; charset=utf-8")
        else:
            self.reply(404)

    def do_POST(self):
        if state["gateway"] and urlsplit(self.path).path.startswith(prefixes[1]):
            self.forward()
        else:
            self.reply(404)

    def forward(self):
        conn = http.client.HTTPConnection("127.0.0.1", state["port"], timeout=30)
        try:
            size = int(self.headers.get("Content-Length", 0))
            if size > 1024 * 1024:
                self.reply(413)
                return
            body = self.rfile.read(size) if size else None
            headers = {
                k: v
                for k, v in self.headers.items()
                if k.lower()
                in ["content-type", "host", "accept", "accept-language", "user-agent"]
            }
            headers["X-Forwarded-Proto"] = "https"
            conn.request(self.command, self.path, body, headers)
            result = conn.getresponse()
            data = result.read()
            path = urlsplit(self.path).path
            seen.append((result.status, path))
            self.reply(
                result.status,
                data,
                result.getheader("Content-Type", "application/octet-stream"),
                [
                    (k, v)
                    for k, v in result.getheaders()
                    if k.lower() in ["location", "content-encoding", "vary"]
                ],
            )
        finally:
            conn.close()


def wait_for(fn, desc, timeout=200):
    until = time.monotonic() + timeout
    while time.monotonic() < until:
        if fn():
            return
        time.sleep(1)
    raise TimeoutError(desc)


def start_gateway(stack):
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        state["port"] = sock.getsockname()[1]
    d = Path(
        stack.enter_context(tempfile.TemporaryDirectory(prefix="wivre-android-web-"))
    )
    (d / "config.yml").write_text(
        f"server:\n  host: 127.0.0.1\n  port: {state['port']}\n  base_path: /team/wivre\ndb:\n  dsn: 'file:qa.db?cache=shared&_fk=1&_pragma=journal_mode(WAL)'\nlog:\n  level: warn\n  file:\n    enabled: false\n"
    )
    p = subprocess.Popen(
        [str(gateway)],
        cwd=d,
        env={"PATH": os.environ["PATH"], "HOME": str(d)},
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )

    def finish():
        p.terminate()
        try:
            p.wait(timeout=18)
        except subprocess.TimeoutExpired:
            p.kill()
            p.wait()

    stack.callback(finish)
    for _ in range(100):
        if p.poll() is not None:
            raise RuntimeError("gateway did not start")
        conn = http.client.HTTPConnection("127.0.0.1", state["port"], timeout=5)
        try:
            conn.request("GET", prefixes[1] + "meta/wivre.json")
            response = conn.getresponse()
            if response.status == 200:
                identity = json.loads(response.read())["instanceId"]
                assert identity != ids[1]
                state["gateway"] = True
                return identity
        except OSError:
            time.sleep(0.4)
        finally:
            conn.close()
    raise TimeoutError("gateway not ready")


def open_index(n):
    data = dev.wait_for("Open management")
    dev.click(data, "Open management", n)


def accept(n, changed=False, identity=None):
    title = "Gateway identity changed" if changed else "Trust this gateway?"
    confirm = dev.wait_for(title)
    assert any(
        (identity or ids[n]) in node.get("text", "")
        and prefixes[n] in node.get("text", "")
        for node in confirm
    )
    dev.click(confirm, "Continue")


def back(key=True):
    if key:
        dev.shell("input", "keyevent", "KEYCODE_BACK")
    else:
        dev.click(dev.wait_for("Back"), "Back")
    return dev.wait_for("Open management")


def check_script(n, value):
    wait_for(lambda: bool(reports), "no script report")
    assert reports.pop(0) == (n, value), "unexpected test profile state"
    dev.wait_for("Refresh management page")


def exercise(stack):
    server = ThreadingHTTPServer(("127.0.0.1", 0), Proxy)
    stack.callback(server.server_close)
    ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    ctx.load_cert_chain(fixture / "localhost.crt", fixture / "test-only.key")
    server.socket = ctx.wrap_socket(server.socket, server_side=True)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    stack.callback(server.shutdown)
    port = server.server_port
    origin = f"https://127.0.0.1:{port}"
    addr = f"tcp:{port}"
    dev.run("reverse", "--no-rebind", addr, addr)
    stack.callback(dev.run, "reverse", "--remove", addr)
    plain = Device()
    assert (
        "package:" + plain.package
        in plain.shell("pm", "list", "packages", plain.package).splitlines()
    )
    plain.night(False)
    plain.start()
    plain.add("LocalTest", origin + prefixes[0], True)
    data = plain.wait_for("Gateway identity not verified")
    plain.click(data, "Open management")
    alert = plain.wait_for("Gateway identity could not be verified")
    plain.click(alert, "Cancel")
    plain.click(plain.wait_for("Remove"), "Remove")
    plain.click(plain.wait_for("Remove LocalTest?"), "Remove")
    plain.wait_for("Add gateway address")
    plain.shell("am", "force-stop", plain.package)
    dev.pass_check("unchanged debug APK refused local QA certificate")
    dev.install()
    stack.callback(dev.shell, "am", "force-stop", dev.package)
    dev.add("Lab", origin + prefixes[0], True)
    dev.wait_for("Wivre gateway verified")
    open_index(0)
    accept(0)
    check_script(0, "fresh")
    back()
    dev.pass_check(
        "QA APK checked identity, loaded a trusted local page and handled system Back"
    )
    dev.add("Studio", origin + prefixes[1], False)
    dev.wait_for("Wivre gateway verified")
    open_index(1)
    accept(1)
    if dev.sdk in ("24", "30"):
        # These images predate multi-profile WebView. A second gateway must
        # not inherit the existing profile, even on another path of one host.
        alert = dev.wait_for("Update Android System WebView for isolated accounts.")
        assert dev.matches(alert, "Open in browser")
        dev.screenshot("android-legacy-browser")
        dev.click(alert, "Cancel")
        dev.wait_for("Open management")
        assert not reports, "Second gateway used the shared WebView"
        open_index(0)
        check_script(0, "site-0")
        back(False)
        dev.pass_check("legacy WebView offers the browser and retains the first isolated workspace")
        return
    check_script(1, "fresh")
    back(False)
    open_index(0)
    check_script(0, "site-0")
    back()
    dev.pass_check(
        "same-origin path profiles kept separate and previous profile retained"
    )
    open_index(1)
    check_script(1, "site-1")
    state["respond"] = False
    dev.click(dev.wait_for("Refresh management page"), "Refresh management page")
    error = dev.wait_for("Gateway did not respond")
    state["respond"] = True
    dev.click(error, "Retry")
    check_script(1, "site-1")
    back()
    dev.pass_check("HTTP 503 prompt, retry after recovery and toolbar Back")
    identity = start_gateway(stack)
    open_index(1)
    change = dev.wait_for("Gateway identity changed")
    dev.click(change, "Cancel")
    dev.wait_for("Open management")
    assert all(path.endswith("/meta/wivre.json") for _, path in seen)
    dev.pass_check("cancelled identity change without opening new workspace")
    open_index(1)
    accept(1, True, identity)
    wait_for(
        lambda: any(s == 200 and p.endswith("/admin/system/status") for s, p in seen),
        "system status not fetched",
        500,
    )
    assert any(s == 200 and path.endswith(".js") for s, path in seen)
    dev.wait_for("Refresh management page")
    time.sleep(12)
    dev.screenshot("android-workspace")
    dev.pass_check(
        "actual Wivre subpath, assets and first-run status via loopback TLS relay"
    )
    for _ in range(3):
        dev.shell("input", "keyevent", "KEYCODE_BACK")
        time.sleep(1)
        if dev.matches(dev.ui(), "Open management"):
            break
    dev.wait_for("Open management")
    dev.pass_check("returned to instance list from actual Wivre WebView")


dev = Device("deviceqa")
with ExitStack() as resources:
    exercise(resources)
