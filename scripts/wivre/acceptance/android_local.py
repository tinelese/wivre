"""Exercise the packaged gateway only in a clean, disposable debug emulator."""
from contextlib import ExitStack
from http.client import HTTPConnection, HTTPException
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import base64
import json
import os
import secrets
import threading
import time

from wivre_version import DEBUG_LABEL, DEBUG_PACKAGE


def open_channel_link(device, *, suffix="", invalid=False):
    """Exercise the browser entry with a public, non-decryptable fixture."""
    assert device.package == DEBUG_PACKAGE and device.device.startswith("emulator-") and device.sdk == "35"
    envelope = {"format": "wivre.channels", "nonce": "A" * 16, "sealed": "A" * 22}
    if invalid:
        envelope["action"] = "apply"
    fragment = base64.urlsafe_b64encode(json.dumps(envelope).encode()).decode().rstrip("=")
    device.shell("am", "start", "-a", "android.intent.action.VIEW", "-c", "android.intent.category.BROWSABLE",
                 "-p", device.package, "-d", "wivre://import" + suffix + "#" + fragment)


def exercise_channel_link(device, expect_running):
    from android_regions import CHANNEL_LINK_CHECK
    title = "在本机预览渠道？"
    start = "启动本机网关"
    open_channel_link(device, invalid=True)
    data = device.wait_for(start)
    assert not device.matches(data, title), "An import URI cannot supply a command"
    expect_running(False)
    open_channel_link(device)
    device.wait_for(title)
    expect_running(False)
    device.shell("input", "keyevent", "KEYCODE_BACK")
    device.wait_for(start)
    expect_running(False)
    open_channel_link(device, suffix="/")
    device.click(device.wait_for(title), start)
    expect_running(True)
    device.wait_for("迁移码", attempts=20)
    # Do not submit the synthetic envelope, type a code or capture any inputs.
    for _ in range(5):
        device.shell("input", "keyevent", "KEYCODE_BACK")
        time.sleep(1)
        data = device.ui()
        if device.matches(data, "停止网关"):
            device.click(data, "停止网关")
            expect_running(False)
            device.wait_for(start)
            device.pass_check(CHANNEL_LINK_CHECK)
            return
    raise RuntimeError("Could not leave the channel preview")


def exercise(device):
    assert device.package == DEBUG_PACKAGE
    assert device.device.startswith("emulator-")
    modern = int(device.sdk) >= 35
    tablet = os.environ.get("ANDROID_FORM") == "tablet"
    if modern:
        device.shell("am", "force-stop", device.package)
        device.shell("cmd", "locale", "set-app-locales", device.package, "--locales", "zh-CN")
        device.start()
    start_label = "启动本机网关" if modern else "Start local gateway"
    stop_label = "停止网关" if modern else "Stop gateway"
    model = "wivre-device-test"
    upstream_key = "sk-" + secrets.token_hex(24)
    calls = []

    class Provider(BaseHTTPRequestHandler):
        def log_message(self, *args):
            pass

        def do_POST(self):
            if self.path != "/v1/chat/completions" or self.headers.get("Authorization") != "Bearer " + upstream_key:
                self.send_error(404)
                return
            request = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
            assert request["model"] == model
            stream = bool(request.get("stream"))
            calls.append(stream)
            base = {"id": "chatcmpl-phone", "created": int(time.time()), "model": model}
            usage = {"prompt_tokens": 7, "completion_tokens": 3, "total_tokens": 10}
            self.send_response(200)
            if stream:
                self.send_header("Content-Type", "text/event-stream")
                self.end_headers()
                for delta, finish in [({"role": "assistant", "content": "Phone"}, None), ({"content": " works"}, None), ({}, "stop")]:
                    value = {**base, "object": "chat.completion.chunk",
                             "choices": [{"index": 0, "delta": delta, "finish_reason": finish}]}
                    if finish:
                        value["usage"] = usage
                    self.wfile.write(("data: " + json.dumps(value) + "\n\n").encode())
                    self.wfile.flush()
                self.wfile.write(b"data: [DONE]\n\n")
            else:
                self.send_header("Content-Type", "application/json")
                self.end_headers()
                self.wfile.write(json.dumps({**base, "object": "chat.completion", "usage": usage, "choices": [
                    {"index": 0, "message": {"role": "assistant", "content": "Phone works"}, "finish_reason": "stop"}
                ]}).encode())

    device.shell("am", "start", "-W", "-a", "android.settings.APPLICATION_DETAILS_SETTINGS", "-d", "package:" + device.package)
    device.wait_for_system_text(DEBUG_LABEL)
    time.sleep(2)
    device.screenshot("installed-icon")
    device.pass_check("Android App info shows Wivre before capturing the installed launcher icon")
    if device.sdk == "35" and not tablet:
        from launcher_icon import capture_launcher
        capture_launcher(device)
    else:
        device.shell("input", "keyevent", "KEYCODE_BACK")
        device.start()
    device.wait_for(start_label)
    with ExitStack() as cleanup:
        proxy = ThreadingHTTPServer(("127.0.0.1", 0), Provider)
        cleanup.callback(proxy.server_close)
        threading.Thread(target=proxy.serve_forever, daemon=True).start()
        cleanup.callback(proxy.shutdown)
        reverse = "tcp:" + str(proxy.server_port)
        device.run("reverse", reverse, reverse)
        cleanup.callback(device.run, "reverse", "--remove", reverse)
        port = int(device.run("forward", "tcp:0", "tcp:18090").strip())
        cleanup.callback(device.run, "forward", "--remove", "tcp:" + str(port))
        owner, project = "", ""

        def http(path, body=None, key=None):
            conn = HTTPConnection("127.0.0.1", port, timeout=20)
            try:
                headers = {"Content-Type": "application/json"}
                if key:
                    headers["Authorization"] = "Bearer " + key
                if project and key == owner:
                    headers["X-Project-ID"] = project
                conn.request("GET" if body is None else "POST", path,
                             None if body is None else json.dumps(body).encode(), headers)
                resp = conn.getresponse()
                return resp.status, resp.read()
            finally:
                conn.close()

        def expect_running(running):
            limit = time.monotonic() + (105 if running else 25)
            while time.monotonic() < limit:
                try:
                    status, raw = http("/admin/system/status")
                    if status == 200:
                        assert json.loads(raw)["isInitialized"], "Unclaimed instance was reachable"
                        if running:
                            return
                except (OSError, HTTPException):
                    if not running:
                        return
                if running and int(device.sdk) >= 30 and "Bad system call" in device.shell("logcat","-b","crash","-d","-t","120"):
                    raise RuntimeError("Android reported a native runtime compatibility error")
                time.sleep(0.5)
            raise RuntimeError("Local gateway did not reach requested state " + str(running))

        def gql(query, variables=None):
            status, raw = http("/admin/graphql", {"query": query, "variables": variables or {}}, owner)
            assert status == 200, "Admin request failed " + str(status)
            value = json.loads(raw)
            assert not value.get("errors"), "Admin operation failed " + query.split("{")[1].split("(")[0]
            return value["data"]

        def infer(key, stream):
            status, raw = http("/v1/chat/completions", {"model": model, "stream": stream,
                               "messages": [{"role": "user", "content": "Test from an emulator"}]}, key)
            assert status == 200, "Completion failed " + str(status)
            if stream:
                assert b"data: [DONE]" in raw and b"Phone" in raw and b"works" in raw
            else:
                result = json.loads(raw)
                assert result["choices"][0]["message"]["content"] == "Phone works"
                assert result["usage"]["total_tokens"] == 10

        def stop(check_lan=False):
            # All API levels now use the instance list for local lifecycle actions.
            device.shell("input", "keyevent", "KEYCODE_BACK")
            data = device.wait_for(stop_label)
            if modern:
                assert device.matches(data, "开启局域网访问")
                if check_lan and not tablet and device.sdk in ("35", "37"):
                    from android_lan import exercise_sharing
                    exercise_sharing(device, key, model)
                    assert http("/v1/models", key=key)[0] == 200
                    data = device.wait_for(stop_label)
            expect_running(True)
            device.click(data, stop_label)
            expect_running(False)
            device.wait_for(start_label)

        expect_running(False)
        if not tablet and device.sdk == "35":
            open_channel_link(device)
            device.wait_for("完成首次登录")
            expect_running(False)
            device.shell("input", "keyevent", "KEYCODE_BACK")
            device.pass_check("A website link cannot bootstrap a local gateway on a new installation")
        device.click(device.wait_for(start_label), start_label)
        expect_running(True)
        status, metadata = http("/meta/wivre.json")
        meta = json.loads(metadata)
        assert status == 200 and meta["product"] == "wivre" and meta["capabilities"]["plugins"]
        assert http("/v1/models")[0] == 401
        device.pass_check("local gateway starts only on demand, initialized and authenticated")
        if modern:
            data = device.wait_for("选择适合你的 Wivre 模式")
            time.sleep(3)
            from android_regions import capture_regions, CLIENT_TABS, LAN_LABEL, LAN_LINK_OFF, LAN_LINK_ON, WORKSPACE_MODES
            data = capture_regions(device, "device-welcome", WORKSPACE_MODES, prefix=True)
            device.click(data, "个人版")
            data = device.wait_for("本机登录")
            device.screenshot("device-identity")
            device.click(data, "用本机身份继续")
            device.wait_for("个人网关", attempts=20)
            time.sleep(5)
            device.click(device.wait_for(LAN_LINK_OFF), LAN_LINK_OFF)
            confirm = device.wait_for("在当前网络共享 API？")
            assert device.matches(confirm, "开启局域网访问")
            device.shell("input", "keyevent", "KEYCODE_BACK")
            home = device.wait_for(LAN_LINK_OFF)
            assert device.matches(home, "个人网关") and not device.matches(home, LAN_LINK_ON)
            device.pass_check("local workspace opens native LAN confirmation and cancel keeps sharing off")
            # A tablet has another portrait capture of the API tab after
            # switching back. Capture cURL here to check two distinct scenes.
            if tablet:
                device.click(device.wait_for("cURL"), "cURL")
            else:
                data = capture_regions(device, "device-workspace", CLIENT_TABS)
                device.click(data, "cURL")
            device.wait_for("WIVRE_API_KEY")
            if tablet:
                capture_regions(device, "device-workspace", CLIENT_TABS)
            device.click(device.wait_for("API"), "API")
            device.wait_for("127.0.0.1:18090/v1")
            device.pass_check("one-use handoff opens the same personal workspace as desktop")
            if not tablet and device.sdk == "35":
                from android_backup import exercise_backup
                exercise_backup(device)
            if tablet:
                from android_layout import workspace
                workspace(device)
                expect_running(True)

        # Only this newly installed debug package on a throwaway emulator is
        # eligible for this fixture. Do not persist or print any credentials.
        secret = device.shell("run-as", device.package, "cat", "no_backup/owner.secret")
        assert 19 <= len(secret) <= 64
        status, raw = http("/admin/auth/signin", {"email": "mobile@wivre.local", "password": secret})
        assert status == 200, "Device owner login failed"
        owner = json.loads(raw)["token"]
        self_user = gql("query {me{preferLanguage}}")["me"]
        wanted = "zh" if modern else "en"
        assert self_user["preferLanguage"] == wanted, "First run did not follow the device locale"
        project = gql("{projects(first:1){edges{node{id}}}}")["projects"]["edges"][0]["node"]["id"]
        channel = gql("mutation($input:CreateChannelInput!){createChannel(input:$input){id status}}", {"input": {
            "name": "Phone loopback", "type": "openai", "baseURL": "http://127.0.0.1:" + str(proxy.server_port) + "/v1",
            "supportedModels": [model], "defaultTestModel": model, "credentials": {"apiKeys": [upstream_key]},
        }})["createChannel"]
        if channel["status"] != "enabled":
            gql("mutation($id:ID!){updateChannelStatus(id:$id,status:enabled){id}}", {"id": channel["id"]})
        key = gql("mutation($input:CreateAPIKeyInput!){createAPIKey(input:$input){key}}",
                  {"input": {"name": "Device fixture", "projectID": project}})["createAPIKey"]["key"]
        assert model in [m["id"] for m in json.loads(http("/v1/models", key=key)[1])["data"]]
        infer(key, False)
        infer(key, True)
        assert calls == [False, True]
        device.pass_check("on-device channel, key, model discovery, normal and streaming inference")
        if not tablet and device.sdk == "35":
            from android_backup import exercise_request_export
            exercise_request_export(device, model)
        stop(check_lan=True)
        device.click(device.wait_for(start_label), start_label)
        expect_running(True)
        assert json.loads(http("/meta/wivre.json")[1])["instanceId"] == meta["instanceId"]
        infer(key, False)
        assert calls == [False, True, False]
        if modern:
            home = device.wait_for("个人网关", attempts=20)
            if device.sdk == "35" and not tablet:
                assert device.matches(home, LAN_LINK_OFF), "Missing sharing state after gateway restart"
                capture_regions(device, "device-reopened", ("个人网关", LAN_LABEL), prefix=True, nodes=home)
                device.pass_check("restarted phone exposes both the workspace heading and disabled LAN action")
        stop()
        device.pass_check(("Chinese device language was used to initialize the owner" if modern else "English local bootstrap") +
                          ", explicit stop closes listener and restart preserves identity, channel and key")
        if modern:
            if not tablet and device.sdk == "35":
                exercise_channel_link(device, expect_running)
                from android_lan import check_locales
                check_locales(device)
            device.shell("cmd", "locale", "set-app-locales", device.package, "--locales", "en-US")
            device.shell("am", "force-stop", device.package)
            device.start()
