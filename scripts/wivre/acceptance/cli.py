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
assert os.environ.get("RUNNER_ENVIRONMENT") == "github-hosted"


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
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    origin = f"http://127.0.0.1:{port}/studio"
    env.update(WIVRE_SERVER_PORT=str(port), WIVRE_SERVER_BASE_PATH="/studio")
    assert lifecycle(["serve", "--config", "config.yml"], True) == lifecycle([], False)
    assert (root / "wivre.db").is_file()
    print(f"PASS {VERSION} on {build['platform']}. Initialization, script compatibility, base path, owner, stop and reopen.")
