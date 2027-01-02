"""Pair Android accessibility bounds with captures from the same screen state."""
import json
import re

CLIENT_TABS = ('API', 'Codex', 'Claude Code', 'OpenAI SDK', 'cURL', 'Cursor')
WORKSPACE_MODES = ('个人版', '团队版')
TABLET_HEADINGS = ('个人网关', '接入客户端', '发送第一条请求')
TABLET_WORKSPACE = CLIENT_TABS + TABLET_HEADINGS
LAN_LABEL = '局域网访问'
# The WebView exposes the full aria-label to UiAutomator, even when the
# underlying visible caption is identical in both states.
LAN_LINK_OFF = LAN_LABEL + ' · 已关闭'
LAN_LINK_ON = LAN_LABEL + ' · 已开启'
CHANNEL_DOCUMENT_CHECK = 'Channel picker rejects the dashboard and round-trips one JSON document under a deployment prefix'
CHANNEL_LINK_CHECK = 'Website channel links reject extra fields and open a local preview only after manual start'


def capture_regions(device, scene, labels, *, prefix=False, nodes=None):
    if nodes is None:
        nodes = device.ui()
    regions = {}
    for label in labels:
        # Require one visual control per label. The mode card's accessible
        # name can include its descriptive second line.
        key = label.casefold()
        matches = [
            node for node in device.matches(nodes, label)
            if any((value.casefold().startswith(key) if prefix else value.casefold() == key)
                   for value in (node.get('text', ''), node.get('content-desc', '')))
        ]
        clickable = [node for node in matches if node.get('clickable') == 'true']
        choices = clickable or matches
        assert len(choices) == 1, f'{scene}: expected one visible control for {label}, found {len(choices)}'
        box = list(map(int, re.findall(r'-?\d+', choices[0].get('bounds', ''))))
        assert len(box) == 4 and box[2] - box[0] > 20 and box[3] - box[1] > 10, (label, box)
        regions[label] = box
    device.screenshot(scene)
    (device.out / (scene + '-regions.json')).write_text(json.dumps(regions, ensure_ascii=False, indent=2) + '\n')
    return nodes
