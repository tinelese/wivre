#!/usr/bin/env python3
"""Build an offline, script-free Chinese review page from the approved screenshots."""

import hashlib
import html
import json
import re
import shutil
import sys
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED

run = Path(sys.argv[1]).resolve()
native = sys.argv[2:] == ["--native"]
version = Path("internal/build/VERSION").read_text().strip().removeprefix("v")
assert re.fullmatch(r"\d+\.\d+\.\d+(?:-[a-zA-Z0-9.-]+)?", version)
revision = (run / "head").read_text().strip()
assert re.fullmatch(r"[0-9a-f]{40}", revision)
passed = {
    row.split("\t")[0]
    for row in (run / "results.tsv").read_text().splitlines()
    if row.split("\t")[1] == "0"
}
required = {
    "browser",
    "browser-proof",
    "accessibility",
    "workspace",
    "route-proof",
    "mock-provider",
    "registry",
}
if native:
    required.update({"verify-linux", "desktop-local", "desktop-remote"})
assert passed >= required, sorted(required - passed)
root = run / "gallery"
(root / "previews").mkdir(parents=True)
(root / "evidence").mkdir()
for name in ("routes.tsv", "browser.json", "accessibility.json", "views.json", "workspace.json", "touch.json",
             "localized-controls.json", "chart-layout.json"):
    shutil.copyfile(run / "evidence" / name, root / "evidence" / name)
header_widths = ("1440", "1280", "1024", "820", "768")
header_pages = {
    "/": ("概览", "overview"),
    "/models": ("模型路由", "model-actions"),
    "/channels": ("上游渠道", "channel-actions"),
    "/project/api-keys": ("API 密钥", "api-key-actions"),
}
header_reports = {}
for language in ("zh", "en"):
    name = f"header-action-y-{language}.json"
    report = json.loads((run / "screen" / name).read_text())
    assert set(header_widths) <= report.keys()
    for width, positions in report.items():
        assert positions.keys() == header_pages.keys()
        assert all(type(y) in (int, float) and 0 <= y < 1000 for y in positions.values())
        assert len(set(positions.values())) == 1, (language, width, positions)
    header_reports[language] = report
    shutil.copyfile(run / "screen" / name, root / "evidence" / name)
metrics = json.loads((root / "evidence/browser.json").read_text())
widths = {item["width"] for item in metrics["layouts"]}
assert metrics["total"] and not metrics["errors"] and not metrics["automatedViolations"]
touch = json.loads((root / "evidence/touch.json").read_text())
workspace = json.loads((root / "evidence/workspace.json").read_text())
devices = json.loads(Path("frontend/tests/wivre-devices.json").read_text())
expected = {(item["name"], path, item["width"], item["scale"]) for item in devices
            for path in ["/", "/channels", "/project/requests"]}
actual = {(row["name"], row["route"], row["width"], row["scale"]) for row in touch}
assert actual == expected and len(touch) == len(expected)
assert all(not row["small"] and row["touch"] and row["overflow"] <= 1 for row in touch)
assert all(not row.get("violations") and row["overflow"] <= 1 for row in workspace)
links = []


def preview(file):
    name = file + ".png"
    source = (
        "evidence"
        if name.startswith(("workspace-", "touch-", "zh-editor-", "zh-provider-", "zh-quota.", "zh-pricing.", "zh-oauth-",
                            "zh-home-", "zh-usage-", "zh-plot-", "zh-settings-", "zh-price-"))
        else "native"
        if name.startswith("native-")
        else "remote"
        if name.startswith("remote-")
        else "screen"
    )
    image = run / source / name
    assert image.is_file() and not image.is_symlink(), name
    with image.open("rb") as f:
        assert f.read(8) == b"\x89PNG\r\n\x1a\n"
    src = root / "previews" / name
    if not src.exists():
        shutil.copyfile(image, src)
    return html.escape("previews/" + src.name)


def shot(file, subtitle):
    url = preview(file)
    caption = html.escape(subtitle)
    return (
        '<figure><a href="'
        + url
        + '"><img alt="'
        + caption
        + '" loading="lazy" src="'
        + url
        + '"></a><figcaption>'
        + caption
        + "</figcaption></figure>"
    )


def header_positions():
    output = [
        '<details class="positions"><summary>对照五种宽度下的主按钮位置</summary>',
        '<table><caption>主按钮上边缘距视口顶部的 CSS 像素数。点击数值查看对应截图。</caption>',
        '<thead><tr><th scope="col">语言与宽度</th>',
    ]
    for title, _ in header_pages.values():
        output.append(f'<th scope="col">{title}</th>')
    output.append('</tr></thead><tbody>')
    for width in header_widths:
        for language, label, prefix in (("zh", "中文", "zh-"), ("en", "英文", "")):
            output.append(f'<tr><th scope="row">{label} {width}</th>')
            for route, (title, image) in header_pages.items():
                url = preview(f"{prefix}request-review-{image}-{width}")
                y = header_reports[language][width][route]
                output.append(f'<td><a href="{url}" aria-label="{label} {title}，宽度 {width}，纵坐标 {y}">{y}</a></td>')
            output.append('</tr>')
    return "".join(output) + '</tbody></table></details>'


sections = []
for id, title, copy, items in [
    (
        "welcome",
        "首次使用",
        "浏览器和设备使用不同的登录入口。下图以独立测试账户演示首次选择、设备身份和两种工作区。",
        [
            ("workspace-first-zh", "选择个人版或团队版"),
            ("workspace-identity-zh", "确认设备身份和浏览器登录方式"),
            ("workspace-personal-zh", "个人版 · 从本机接入开始"),
            ("workspace-team-zh", "团队版 · 项目和成员入口"),
            ("signin", "浏览器 · 登录网关"),
            ("workspace-tools-personal-zh", "个人版 · 按任务查找功能"),
        ],
    ),
    (
        "desktop",
        "桌面工作区",
        "页面由网关内嵌的同一份前端提供。左侧是主导航，顶栏显示实例与项目。",
        [
            ("zh-1440-home", "概览 · 请求量和成功率"),
            ("zh-1440-channels", "渠道 · 模型、端点与健康状态"),
            ("zh-1440-models", "模型路由 · 上下文、能力与参考价"),
            ("zh-1440-model-details", "展开模型 · 推理与未提供的参考价"),
            ("model-list-desktop", "英文模型路由"),
            ("workspace-preferences-display", "快捷入口 · 按位置独立选择与排序"),
            ("workspace-settings-storage-desktop", "数据库明细与记录策略"),
            ("workspace-storage-contrast", "系统强制配色 · 当前页面、焦点与开关"),
            ("zh-1440-project-requests", "请求日志 · 成功和失败记录"),
            ("zh-1440-analytics", "用量 · 请求、费用和词元"),
            ("zh-1440-project-playground", "工作台 · 对话、模型和参数"),
            ("zh-1440-project-api-keys", "项目密钥 · 脱敏展示"),
            ("zh-1440-projects", "项目 · 进入成员管理"),
            ("zh-1440-users", "用户 · 编辑账户与分配项目"),
            ("zh-1440-plugins", "插件市场 · 来源和版本"),
            ("zh-1440-system-operations", "存储与清理 · 记录设置"),
        ],
    ),
    (
        "personal",
        "个人版页头",
        "在相同宽度下，概览、模型路由、上游渠道和 API 密钥的主按钮上边缘对齐。下图使用 1280 像素宽的视口。",
        [
            ("zh-request-review-overview-1280", "概览 · 接入客户端"),
            ("zh-request-review-model-actions-1280", "模型路由 · 添加模型"),
            ("zh-request-review-channel-actions-1280", "上游渠道 · 添加渠道"),
            ("zh-request-review-api-key-actions-1280", "API 密钥 · 创建 API Key"),
            ("request-review-overview-1280", "英文概览"),
            ("request-review-model-actions-1280", "英文模型路由"),
            ("request-review-channel-actions-1280", "英文上游渠道"),
            ("request-review-api-key-actions-1280", "英文 API 密钥"),
            ("zh-request-review-lan-off-1280", "模拟本机状态 · 黑色表示局域网访问已关闭"),
            ("zh-request-review-lan-on-1280", "模拟本机状态 · 红色表示局域网访问已开启"),
        ],
    ),
    (
        "requests",
        "请求日志",
        "点击请求状态打开预览，点击编号查看详情。正文默认显示，下载 JSON 时保留完整内容。此处仅展示隔离实例中的演示请求。",
        [
            ("zh-request-review-list-1280", "按状态筛选请求，点击编号进入详情"),
            ("zh-request-review-preview-1280", "查看请求对话和执行摘要"),
            ("request-review-column-editor-1280", "调整列顺序、宽度和行密度"),
            ("request-review-columns-saved-1280", "刷新页面后保留列表设置"),
            ("request-review-summary-1280", "查看模型、渠道、调用方密钥名称和用量"),
            ("request-review-split-1280", "并排查看请求和响应"),
            ("request-review-tools-1280", "模拟多轮对话 · 工具调用和对应结果"),
            ("zh-request-review-detail-1280", "详情 · 请求正文直接显示"),
        ],
    ),
    (
        "account",
        "渠道与供应商配额",
        "在隔离网关中编辑已有渠道。这里的余额由测试环境内的 HTTPS 模拟供应商返回。",
        [
            ("channel-import", "导入旧版配置 · 预览名称、模型和标签"),
            ("channel-transfer", "导入加密文件 · 按状态核对渠道并确认启用"),
            ("zh-editor-create", "添加 · 连接和模型在同一屏"),
            ("zh-editor-duplicate", "复制 · 确认新名称和凭据处理方式"),
            ("zh-editor-connection", "连接与模型并排 · 编辑地址和凭据"),
            ("zh-editor-providers-1320", "在左上角切换供应商，保留当前编辑内容"),
            ("zh-editor-history", "Responses WebSocket · 选择是否复用已验证的图片历史"),
            ("zh-editor-models", "模型 · 添加、移除和撤销"),
            ("zh-editor-routing", "路由 · 映射与匹配"),
            ("zh-editor-runtime", "传输 · 请求和响应"),
            ("zh-editor-reliability", "重试 · 错误处理"),
            ("zh-editor-validation", "保存时定位需要修改的字段"),
            ("zh-pricing", "模型定价 · 自动匹配"),
            ("zh-price-provider-1320", "手动选择参考价格 · 服务商"),
            ("zh-price-model-1320", "选择服务商后查找模型"),
            ("zh-quota", "供应商配额 · 已连接的渠道"),
            ("zh-provider-reading", "插件读取的供应商余额"),
            ("zh-provider-toolbar", "从顶部工具栏查询余额"),
        ],
    ),
    (
        "usage",
        "概览与网关用量",
        "概览优先显示运行情况和最近请求。打开网关用量后，点整块指标切换趋势，或按模型等维度查看构成、排行和明细。图中数据来自回环测试。",
        [
            ("zh-home-personal-1320", "个人网关 · 最近请求、接入与调试"),
            ("zh-home-active-1320", "团队工作区 · 请求与项目切换"),
            ("zh-usage-1320", "网关用量 · 指标和日期"),
            ("zh-plot-trend-1320", "按日查看用量变化"),
            ("zh-usage-model-1320", "模型排行 · 展开明细"),
            ("zh-plot-period-1320", "按需查看时段对比"),
            ("zh-plot-performance-1320", "性能 · 按时段查看"),
        ],
    ),
    (
        "settings",
        "设置",
        "记录、清理、位置与备份使用相同的导航。低频选项在所在行展开，主菜单保留当前阅读位置。",
        [
            ("zh-settings-storage", "存储 · 记录和保留策略"),
            ("zh-settings-backup", "备份与恢复"),
            ("zh-settings-clients", "客户端兼容 · 内置策略和高级选项"),
            ("zh-settings-forwarding", "请求转发 · 全局规则"),
            ("zh-settings-events", "事件通知 · 可订阅事件"),
        ],
    ),
    (
        "tablet",
        "平板和分屏",
        "在 Chromium 中模拟触控和像素比，保留每个界面的 CSS 像素尺寸。视口会随分屏宽度切换导航。",
        [
            ("touch-ipad-air-portrait-home", "平板竖屏 · 820 × 1180，2×"),
            ("touch-ipad-landscape-home", "平板横屏 · 1180 × 820，2×"),
            ("touch-android-tablet-channels", "小平板 · 600 × 960，1.5×"),
            ("touch-split-screen-channels", "分屏 · 540 × 720，2.625×"),
            ("zh-820-project-playground", "工作台 · 820 像素宽"),
            ("touch-ipad-landscape-requests", "请求 · 1180 像素宽"),
        ],
    ),
    (
        "mobile",
        "手机浏览器",
        "使用 Chromium 的手机视口。底栏可切换常用页面。渠道和模型按屏幕宽度排列，详细信息在当前条目展开。",
        [
            ("workspace-personal-mobile", "手机个人版"),
            ("workspace-team-mobile", "手机团队版"),
            ("zh-390-project-users", "项目成员和权限"),
            ("zh-390-home", "浅色概览"),
            ("zh-390-channels", "渠道 · 模型、协议和健康状态"),
            ("zh-editor-connection-390", "编辑渠道 · 手机"),
            ("zh-editor-providers-390", "手机 · 搜索并选择供应商"),
            ("zh-editor-connection-320", "编辑渠道 · 小屏连接页"),
            ("zh-price-provider-320", "选择服务商 · 320 像素宽"),
            ("zh-editor-model-list-320", "模型选择 · 320 像素宽"),
            ("zh-provider-reading-390", "查询供应商余额 · 手机"),
            ("zh-390-models", "模型路由 · 手机"),
            ("zh-390-model-details", "模型详情 · 手机"),
            ("model-list-390", "英文模型路由 · 手机"),
            ("workspace-settings-hub-mobile", "设置目录"),
            ("workspace-dock-mobile", "选择底栏功能"),
            ("workspace-dock-replace", "选要替换的位置"),
            ("workspace-dock-replaced", "固定模型路由后重新打开"),
            ("workspace-storage-cleanup-phone", "手动清理与自动保留天数"),
            ("zh-390-project-requests", "请求状态"),
            ("zh-390-analytics", "用量分析"),
            ("zh-home-personal-390", "个人 · 最近请求"),
            ("zh-home-active-390", "团队 · 最近请求"),
            ("zh-usage-390", "手机 · 网关用量"),
            ("zh-usage-dates-390", "选择更多日期"),
            ("zh-390-plugins", "内置插件"),
            ("zh-390-system-operations", "存储策略"),
            ("channel-editor-320", "小屏新增渠道 · 320 像素宽"),
            ("zh-request-review-preview-390", "请求预览 · 对话和下载"),
            ("zh-request-review-detail-390", "请求详情 · 默认显示正文"),
            ("request-review-execution-390", "失败执行 · 查看并下载上游请求原文"),
            ("request-review-wide-390", "小屏宽表 · 表格可单独横向滚动"),
            ("mobile-request-details", "英文请求详情 · 默认显示正文"),
            ("zh-390-project-playground", "工作台 · 移动输入区"),
        ],
    ),
    (
        "native",
        "Linux 桌面程序",
        "使用构建后的应用、独立测试资料和虚拟显示器。远程连接使用测试证书及本机回环地址。",
        [
            ("native-launcher", "启动与实例选择"),
            ("native-workspace", "本机管理界面"),
            ("remote-changed", "实例标识变化确认"),
            ("remote-workspace", "远程工作区"),
        ],
    ),
]:
    if id == "native" and not native:
        continue
    links.append('<a href="#' + id + '">' + title + "</a>")
    kind = "phones" if id in ["mobile", "android"] else "screens"
    sections.append(
        '<section id="'
        + id
        + '"><h2>'
        + title
        + "</h2><p>"
        + copy
        + '</p>'
        + (header_positions() if id == "personal" else "")
        + '<div class="'
        + kind
        + '">'
        + "".join(shot(*row) for row in items)
        + "</div></section>"
    )

template = """<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Wivre @version@ · 实测图册</title>
<style>
:root{color-scheme:dark;--fg:#fcf6f4;--muted:#c1b7b7;--card:#191719;--line:#393336;--accent:#ff8b7a;--bg:#0d0c0e;--top:#171517f5}
*{box-sizing:border-box}body{margin:0;font:16px/1.7 system-ui,"PingFang SC","Microsoft Yahei",sans-serif;background:radial-gradient(ellipse 70% 530px at 12% -4%,#dc362728,transparent),var(--bg);color:var(--fg)}
a{color:inherit;text-decoration:none}a:hover{color:var(--accent)}a:focus-visible{outline:3px solid var(--accent);outline-offset:4px}
header{position:sticky;top:0;z-index:2;background:var(--top);border-bottom:1px solid var(--line)}
.wrap{width:min(1400px,93%);margin:auto}nav{display:flex;gap:23px;align-items:center;overflow:auto;white-space:nowrap}nav a{display:flex;min-height:54px;align-items:center}nav strong{font-size:1.28rem;letter-spacing:-.03em;margin-right:auto}
.intro{padding:58px 0 14px}.eyebrow{font-weight:600;color:var(--accent);font-size:.9rem;letter-spacing:.055em}h1,h2{line-height:1.24;margin:.3em 0 .4em;letter-spacing:-.035em}h1{font-size:clamp(2.15rem,5vw,4rem)}h2{font-size:clamp(1.6rem,3.05vw,2.55rem)}
p,figcaption,footer{color:var(--muted)}p{margin:.4em 0 1.45em;max-width:72ch}
.metrics{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}article{padding:17px 22px;border:1px solid var(--line);border-radius:20px;background:var(--card);color:var(--muted);font-size:.94rem}article strong{display:block;font:600 clamp(1.65rem,3vw,2.25rem)/1.35 system-ui;color:var(--fg);font-variant-numeric:tabular-nums}
section{padding:36px 0 30px;scroll-margin-top:58px}figure{margin:0;min-width:0}figure a{border-radius:14px;display:block;overflow:hidden;box-shadow:0 0 0 1px var(--line);background:var(--card)}img{width:100%;display:block}figcaption{font-size:.925rem;padding:9px 2px 4px}
.positions{margin-bottom:1.5rem}.positions summary{color:var(--accent);cursor:pointer;padding-block:.75rem}.positions table{width:100%;max-width:56rem;table-layout:fixed;border-collapse:collapse;overflow-wrap:anywhere;font-variant-numeric:tabular-nums}.positions caption{color:var(--muted);text-align:left;padding-bottom:.65rem}.positions :is(th,td){border:1px solid var(--line);text-align:center;padding:.15rem}.positions a{display:grid;min-height:48px;align-items:center;color:var(--accent);text-decoration:underline}
.screens,.phones{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:25px 18px}.phones{grid-template-columns:repeat(3,minmax(0,1fr));gap:28px;max-width:1150px}
footer{border-top:1px solid var(--line);padding:22px 0 48px;font-size:.92rem}footer a{color:var(--accent);text-decoration:underline;display:inline-flex;align-items:center;min-height:48px;margin-right:18px}
@media(max-width:820px){.intro{padding-top:30px}.screens{grid-template-columns:1fr}.metrics,.phones{grid-template-columns:repeat(2,minmax(0,1fr))}nav{gap:16px;font-size:.94rem}article{padding:14px}.phones{gap:20px 14px}}
@media(max-width:540px){.phones{grid-template-columns:1fr;max-width:370px;margin:auto}section{padding:25px 0}nav strong{font-size:1rem}article{font-size:.86rem}}
@media(prefers-color-scheme:light){:root{color-scheme:light;--fg:#251f1f;--muted:#685957;--line:#ddd0cb;--accent:#aa2e21;--card:#fffdfc;--bg:#f7f4f1;--top:#fffdfcf5}}
@media print{header{position:static}figure{break-inside:avoid}.wrap{width:100%}nav a{display:none}}
</style></head><body>
<header><nav class="wrap"><strong>Wivre</strong>@links@</nav></header>
<main class="wrap">
<div class="intro"><div class="eyebrow">@version@　/　@rev@　/　候选版验收</div>
<h1>Wivre 实测图册</h1>
<p>点击画面查看原图。所有请求、用户、渠道和费用来自隔离的测试实例。手机画面来自浏览器视口，Android 设备的系统材质、键盘与手势仍待实机确认。</p>
<div class="metrics"><article><strong>@web@</strong>浏览器视图检查</article><article><strong>@widths@</strong>视口宽度</article><article><strong>@touch@</strong>触控视图检查</article><article><strong>@a11y@</strong>辅助功能检查视图</article></div></div>
@sections@
<footer>网页自动检查无法覆盖所有使用场景。辅助功能记录中列出了待人工复核的规则。<br>
<a href="evidence/touch.json">尺寸和像素比</a><a href="evidence/workspace.json">工作区和导航</a><a href="evidence/header-action-y-zh.json">中文主按钮纵坐标</a><a href="evidence/header-action-y-en.json">英文主按钮纵坐标</a><a href="evidence/browser.json">操作与视图</a><a href="evidence/accessibility.json">辅助功能</a><a href="evidence/routes.tsv">路由清单</a><a href="SHA256SUMS">文件摘要</a></footer></main></body></html>"""
for key, value in dict(
    links="".join(links),
    sections="".join(sections),
    rev=revision[:10],
    version=version,
    touch=len(touch),
    web=metrics["total"],
    widths=len(widths),
    a11y=metrics["axeViews"],
).items():
    template = template.replace("@" + key + "@", str(value))
(root / "index.html").write_text(template)

(root / "evidence/revision.txt").write_text(revision + "\n")
members = sorted(f for f in root.rglob("*") if f.is_file())
for link in re.findall(r'(?:src|href)="([^"]+)"', template):
    if link.startswith("#"):
        assert 'id="' + link[1:] + '"' in template
    elif link != "SHA256SUMS":
        assert root / link in members, link


def digest(file):
    with file.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


(root / "SHA256SUMS").write_text(
    "".join(digest(f) + "  " + f.relative_to(root).as_posix() + "\n" for f in members)
)
members.append(root / "SHA256SUMS")
target = run / ("wivre-gallery-" + revision[:10] + ".zip")
with ZipFile(target, "x", compression=ZIP_DEFLATED, compresslevel=1) as archive:
    for file in members:
        archive.write(file, file.relative_to(root).as_posix())
with ZipFile(target) as archive:
    assert archive.testzip() is None
    assert len(archive.namelist()) == len(members)
print(
    len(list((root / "previews").glob("*.png"))), "screenshots verified in", target.name
)
