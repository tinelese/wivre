#!/usr/bin/env python3
"""Cross-reference the original route inventory with the executed Wivre smoke checks."""

import argparse
import collections
import csv
import json
import re
from pathlib import Path

ap = argparse.ArgumentParser(description=__doc__)
ap.add_argument("baseline", type=Path)
ap.add_argument("checks", type=Path)
ap.add_argument("flow_log", type=Path)
ap.add_argument("output", type=Path)
args = ap.parse_args()
root = Path("frontend/src/routes")
current = {str(f.relative_to(root)) for f in root.rglob("*.tsx")}
rows = list(csv.reader(args.baseline.read_text().splitlines(), delimiter="\t"))[1:]
old = {r[0] for r in rows}
assert current == old and len(old) == len(rows), current ^ old
doc = json.loads(args.checks.read_text())
assert not doc["errors"], len(doc["errors"])
flow = args.flow_log.read_text()
assert f"PASS {len(doc['checks'])} browser checks" in flow
views = collections.defaultdict(list)
for item in doc["checks"]:
    key = item["route"].split("?")[0]
    views[key].append(item)
special = {
    "__root.tsx": ("根布局", "首次初始化与已登录区", "PASS first-run form"),
    "_authenticated/route.tsx": ("登录后布局", "进入个人工作区与重新加载", "PASS isolated login and reload"),
    "_authenticated/settings/route.tsx": ("设置布局", "个人资料、偏好与显示", "PASS transparency fallback"),
    "_authenticated/settings/index.tsx": ("兼容跳转", "/settings/profile", "PASS help topics"),
    "_authenticated/chats/index.tsx": ("兼容跳转", "/project/playground", "PASS help topics"),
    "_authenticated/permission.tsx": ("兼容跳转", "/roles", "PASS help topics"),
    "_authenticated/permission-demo/index.tsx": ("兼容跳转", "/roles", "PASS help topics"),
    "_authenticated/project/threads/$threadId.tsx": (
        "合成会话详情",
        "关联实际请求与追踪",
        "PASS mobile thread and trace",
    ),
    "_authenticated/project/traces/$traceId.tsx": (
        "合成追踪详情",
        "关联实际请求与会话",
        "PASS mobile thread and trace",
    ),
    "_authenticated/project/requests/$requestId.tsx": (
        "项目请求详情",
        "成功、失败和上游状态",
        "PASS failed mobile request",
    ),
    "_authenticated/requests/$requestId.tsx": (
        "全局请求详情",
        "按请求 ID 打开并核实模型",
        "global and project request drilldown",
    ),
    "_authenticated/plugins/$pluginId/pages/$page.tsx": (
        "插件页面",
        "诊断事件和额度桥接",
        "PASS diagnostic event delivery",
    ),
    "oauth/oidc/idp-callback.tsx": (
        "外部登录回调",
        "取消、缺少授权码。未接入真实身份提供方",
        "PASS public screens and OIDC callback recovery",
    ),
}
with args.output.open("w", encoding="utf-8", newline="") as stream:
    writer = csv.writer(stream, delimiter="\t", lineterminator="\n")
    writer.writerow(["原路由文件", "模块", "核验方式", "检查范围", "语言", "宽度 CSS px", "视图检查数"])
    count = 0
    for file, group, *_ in rows:
        if file in special:
            title, details, phrase = special[file]
            assert phrase in flow, (file, phrase)
            writer.writerow([file, group, title, details, "见交互日志", "见交互日志", "—"])
            continue
        path = (
            re.sub(r"^(\(\w+\)|_authenticated)/", "/", file.removesuffix(".tsx")).removesuffix("/index")
            or "/"
        )
        items = views[path]
        if file.endswith("/system/$section.tsx"):
            items = [i for k, v in views.items() if k.startswith("/system/") for i in v]
        assert items, file
        writer.writerow(
            [
                file,
                group,
                "页面访问及布局检查",
                "、".join(sorted(set(i["route"] for i in items))),
                ",".join(sorted(set(i["locale"] for i in items))),
                ",".join(map(str, sorted(set(i["width"] for i in items)))),
                len(items),
            ]
        )
        count += len(items)
assert count == len(doc["checks"]), (count, len(doc["checks"]))
print(len(old), "original files,", len(special), "layout, redirect or flow cases,", count, "page checks")
