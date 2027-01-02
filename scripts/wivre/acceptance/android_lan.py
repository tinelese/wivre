"""Check the app's native controls on a disposable Android emulator."""

from ipaddress import IPv4Address
import os
import re
import subprocess
import time

from android_regions import LAN_LABEL, capture_regions


def check_lan_badge(device, nodes, enabled):
    spoken = LAN_LABEL + ("已开启" if enabled else "已关闭")
    assert any(node.get("package") == device.package and node.get("text") == LAN_LABEL
               and node.get("content-desc") == spoken for node in nodes), (
        "Missing native LAN caption or spoken state", spoken)


def check_locales(device):
    for language, button in (
        ("ja", "ローカルゲートウェイを起動"),
        ("ko", "로컬 게이트웨이 시작"),
        ("es", "Iniciar pasarela local"),
        ("ru", "Запустить локальный шлюз"),
        ("fr", "Démarrer la passerelle locale"),
    ):
        device.shell("am", "force-stop", device.package)
        device.shell("cmd", "locale", "set-app-locales", device.package, "--locales", language)
        device.start()
        node = device.matches(device.wait_for(button), button)[0]
        assert node.get("enabled") == "true"
        device.screenshot("launcher-" + language)
    device.pass_check("localized native launcher in Japanese, Korean, Spanish, Russian and French")


def exercise_sharing(device, key, model):
    """Send only fixture requests to the address displayed by our own emulator."""
    assert device.device.startswith("emulator-")
    start, stop = "开启局域网访问", "关闭局域网访问"
    dialog = "在当前网络共享 API？"
    data = device.wait_for(start)
    assert not device.matches(data, stop)
    check_lan_badge(device, data, False)
    device.click(data, start)
    data = device.wait_for(dialog)
    check_lan_badge(device, data, False)
    capture_regions(device, "lan-notice", (LAN_LABEL,), nodes=data)
    device.shell("input", "keyevent", "KEYCODE_BACK")
    data = device.wait_for(start)
    assert not device.matches(data, stop)
    device.click(data, start)
    data = device.wait_for(dialog)
    device.click(data, start, -1)
    if int(device.sdk) >= 37:
        for _ in range(6):
            data = device.ui()
            allow = next((node for node in data if node.get("resource-id", "").endswith(":id/permission_allow_button")), None)
            if allow is not None:
                device.tap(allow)
                break
            if device.matches(data, stop):
                break
            time.sleep(0.5)
    data = device.wait_for(stop)
    check_lan_badge(device, data, True)
    text = ' '.join(el.get("text", "") for el in data if el.get("package") == device.package)
    shown = re.search(r"http://([0-9.]+):18090/v1\b", text)
    assert shown, "The shared API address is missing"
    address = IPv4Address(shown.group(1))
    assert address.is_private and not address.is_loopback
    # Make sure the displayed IP belongs to the emulator itself. Keep the test
    # key solely on stdin, out of command arguments, traces and artifacts.
    addresses = device.shell("ip", "-4", "addr", "show")
    assert "inet " + str(address) + "/" in addresses
    capture_regions(device, "lan-running", (LAN_LABEL,), nodes=data)
    copy = "复制 · " + shown.group(0)
    assert device.matches(data, copy)
    device.click(data, copy)
    device.wait_for(stop)

    def request(path, authorized=False):
        headers = f"Host: {address}:18090\r\nConnection: close\r\n"
        if authorized:
            headers += "Authorization: Bearer " + key + "\r\n"
        payload = ("GET " + path + " HTTP/1.1\r\n" + headers + "\r\n").encode()
        # Keep the write side open until the HTTP server sends Connection: close.
        # Immediate EOF causes nc to half-close the socket while the Go handler
        # is still loading the model list, cancelling its request context.
        read_end, write_end = os.pipe()
        try:
            assert os.write(write_end, payload) == len(payload)
            response = subprocess.run(
                [*device.adb, "shell", "-T", "toybox", "nc", "-w", "4", str(address), "18090"],
                stdin=read_end, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=12)
        finally:
            os.close(write_end)
            os.close(read_end)
        status = re.match(rb"HTTP/1[.]1 ([0-9]{3}) ", response.stdout)
        print("Fixture LAN", path, "auth" if authorized else "anonymous",
              status[1].decode() if status else "closed", "bytes", len(response.stdout),
              "client", response.returncode, flush=True)
        return response.stdout

    for page in ("/", "/v1", "/v1/"):
        guide = request(page)
        assert guide.startswith(b"HTTP/1.1 200") and shown.group(0).encode() in guide and b"WIVRE_API_KEY" in guide
    assert request("/v1/models").startswith(b"HTTP/1.1 401"), "Shared API requires authentication"
    assert request("/admin/system/status", True).startswith(b"HTTP/1.1 404"), "Administration must stay on loopback"
    models = request("/v1/models", True)
    assert models.startswith(b"HTTP/1.1 200") and model.encode() in models, "Fixture model missing on shared listener"
    device.click(device.wait_for(stop), stop)
    data = device.wait_for(start)
    check_lan_badge(device, data, False)
    assert not device.matches(data, str(address))
    assert not request("/v1/models", True), "Shared listener remained reachable after switch-off"
    device.pass_check("LAN default off, cancel, enable, local API with project key, local-only management, explicit disconnect")
