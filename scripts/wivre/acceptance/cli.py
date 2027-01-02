"""Exercise a packaged Wivre binary in a clean working directory on a hosted runner."""

import json
import os
from pathlib import Path
import secrets
import socket
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request

BINARY = Path(sys.argv[1]).resolve()
VERSION = Path("internal/build/VERSION").read_text().strip()
assert os.environ.get("GITHUB_ACTIONS") == "true"
assert os.environ.get("GITHUB_REPOSITORY") == "tinelese/wivre"


def call(*args, expected=0, **overrides):
    p = subprocess.run([BINARY, *args], env={**env, **overrides}, cwd=root,
                       stdout=subprocess.PIPE, stderr=subprocess.PIPE, input=b"", timeout=30)
    if p.returncode != expected:
        raise ValueError(f"{args[0]} exited with {p.returncode}, expected {expected}")
    if expected:
        assert not p.stdout
    if "--json" in args:
        return json.loads(p.stderr if expected else p.stdout)
    return p.stdout.decode().strip()


def exchange(route, data=None, *, raw=False):
    req = urllib.request.Request(origin + route, data=json.dumps(data).encode() if data else None,
                                 headers={"Content-Type": "application/json"} if data else {})
    with urllib.request.urlopen(req, timeout=10) as response:
        assert response.status == 200
        body = response.read()
        return body if raw else json.loads(body)


def lifecycle(args, first):
    process = subprocess.Popen([BINARY, *args], cwd=root, env=env, stdin=subprocess.DEVNULL,
                               stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        for _ in range(160):
            if process.poll() is not None:
                raise RuntimeError("gateway exited before listening")
            try:
                assert exchange("/health")["version"] == VERSION
                break
            except (urllib.error.URLError, OSError):
                time.sleep(.25)
        else:
            raise TimeoutError("gateway did not start in 40 seconds")
        assert b"<html" in exchange("/", raw=True).lower()
        assert call("status", "--json")["url"] == origin
        assert call("status", "--url", origin + "/", "--json")["status"] == "healthy"
        state = call("doctor", "--json")
        assert state["isInitialized"] == (not first)
        assert call("models", "--json", expected=1)["code"] == 1
        if first:
            exchange("/admin/system/initialize", {
                "ownerEmail": credentials["email"], "ownerPassword": credentials["password"],
                "ownerFirstName": "Wivre", "ownerLastName": "CLI", "brandName": "Wivre",
                "preferLanguage": "en",
            })
        assert call("doctor", "--json")["isInitialized"]
        auth = exchange("/admin/auth/signin", credentials)
        assert auth.get("token") or auth.get("data", {}).get("token")
        return exchange("/meta/wivre.json")["instanceId"]
    finally:
        if process.poll() is None:
            process.terminate()
            try:
                process.wait(timeout=40)
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait()
                raise
        if os.name != "nt" and sys.exc_info()[0] is None:
            assert process.returncode == 0, f"gateway exit {process.returncode}"


def occupied_default(folder, config):
    """Drive the unpacked CLI through a real terminal with a busy listener."""
    import pty
    import select
    import signal

    terminal_env = {k: v for k, v in env.items() if k != "WIVRE_SERVER_PORT"}
    terminal_env.update(HOME=str(folder), USERPROFILE=str(folder))
    starter = folder / "config.yml"
    starter.write_bytes(config)
    starter.chmod(0o600)
    prompt = b"q to cancel"
    with socket.socket() as busy, socket.socket() as other:
        busy.bind(("127.0.0.1", 8090))
        busy.listen()
        other.bind(("127.0.0.1", 0))
        other.listen()
        taken = other.getsockname()[1]
        for case, args in (("cancel", []), ("interrupt", []), ("serve", ["serve"])):
            master, slave = pty.openpty()
            try:
                child = subprocess.Popen([BINARY, *args], cwd=folder, env=terminal_env,
                                         stdin=slave, stdout=slave, stderr=slave)
                try:
                    def expect_line(needle):
                        # Never include terminal contents in the runner logs.
                        end = time.monotonic() + 40
                        received = b""
                        while needle not in received:
                            if time.monotonic() > end:
                                raise TimeoutError("Timed out waiting for the interactive CLI")
                            if select.select([master], [], [], .25)[0]:
                                received = received[-8192:] + os.read(master, 8192)
                            elif child.poll() is not None:
                                raise RuntimeError("Interactive CLI exited early")
                        return received

                    assert b"8090 is already in use" in expect_line(prompt)
                    if case == "cancel":
                        os.write(master, b"q\n")
                        expect_line(b"startup canceled")
                        assert child.wait(timeout=15) == 1
                        assert not list(folder.glob("*.db*"))
                    else:
                        os.write(master, b"65536\n")
                        assert b"whole number" in expect_line(prompt)
                        os.write(master, f"{taken}\n".encode())
                        assert f"{taken} is already in use".encode() in expect_line(prompt)
                        with socket.socket() as free:
                            free.bind(("127.0.0.1", 0))
                            chosen = free.getsockname()[1]
                        url = f"http://127.0.0.1:{chosen}/studio"
                        os.write(master, f"{chosen}\n".encode())
                        message = expect_line(f'wivre status --url "{url}"'.encode())
                        assert b"Configuration unchanged" in message
                        if case == "serve":
                            state = call("status", "--url", url, "--json")
                            assert state["status"] == "healthy" and state["url"] == url
                        # In the other case stop immediately when the banner is
                        # printed, before any additional request or delay.
                finally:
                    start = time.monotonic()
                    drained = 0
                    if child.poll() is None:
                        if case == "interrupt":
                            child.send_signal(signal.SIGINT)
                        else:
                            child.terminate()
                        # A real terminal keeps consuming output. An unread
                        # pseudo-terminal can block the gateway's shutdown hooks.
                        while child.poll() is None:
                            if time.monotonic() - start > 40:
                                child.kill()
                                child.wait()
                                raise TimeoutError(f"CLI stop timed out for {case}")
                            if select.select([master], [], [], .05)[0]:
                                drained += len(os.read(master, 8192))
            finally:
                os.close(master)
                os.close(slave)
            if case != "cancel":
                elapsed = time.monotonic() - start
                assert child.returncode == 0, f"CLI {case} exited {child.returncode} after {elapsed:.2f}s, drained {drained} bytes"
            assert starter.read_bytes() == config
    print("PASS interactive 8090 collision, cancel, invalid input, busy retry, immediate interrupt, temporary URL and unchanged config")


with tempfile.TemporaryDirectory(prefix="wivre-cli-") as folder:
    root = Path(folder)
    env = {k: v for k, v in os.environ.items() if k.upper() in {
        "PATH", "TEMP", "TMP", "TMPDIR", "SYSTEMROOT", "WINDIR", "PATHEXT", "COMSPEC", "SYSTEMDRIVE",
    }}
    env.update(HOME=folder, USERPROFILE=folder, WIVRE_PLUGIN_MARKETS="[]", NO_COLOR="1")
    credentials = {"email": "cli-test@example.org", "password": secrets.token_hex(16)}
    assert "wivre serve" in call("help")
    assert call("version") == VERSION
    build = call("build-info", "--json")
    assert build["version"] == VERSION and build["commit"] == os.environ["GITHUB_SHA"]
    assert call("serv", "--json", expected=2)["code"] == 2
    assert not list(root.glob("*.db*"))
    assert call("init", "--json")["file"] == "config.yml"
    starter = root / "config.yml"
    before = starter.read_bytes()
    assert call("init", "--json", expected=1)["code"] == 1
    assert before == starter.read_bytes()
    if os.name != "nt":
        assert starter.stat().st_mode & 0o077 == 0
    assert call("config", "get", "server.port") == "8090"
    assert call("config", "get", "server.host") == "127.0.0.1"
    assert call("config", "validate", "--json")["valid"]
    assert call("config", "preview", "--json")["db"]["dsn"] == "[redacted]"
    call("config", "validate", expected=1, WIVRE_SERVER_PORT="65539")
    assert not list(root.glob("*.db*"))
    env["WIVRE_SERVER_BASE_PATH"] = "/studio"
    if os.name == "posix":
        with tempfile.TemporaryDirectory(dir=folder) as scratch:
            occupied_default(Path(scratch), before)
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    origin = f"http://127.0.0.1:{port}/studio"
    env["WIVRE_SERVER_PORT"] = str(port)
    assert lifecycle(["serve", "--config", "config.yml"], True) == lifecycle([], False)
    assert (root / "wivre.db").is_file()
    print(f"PASS {VERSION} on {build['platform']}. Initialization, script compatibility, base path, owner, stop and reopen.")
