#!/usr/bin/env python3
"""Check route layout, exercised flows and contrast samples on a packaged gateway."""

import argparse
import collections
import json
import re
from pathlib import Path

parser = argparse.ArgumentParser(description=__doc__)
for label in ["browser", "audit", "log", "dest"]:
    parser.add_argument(label, type=Path)
opt = parser.parse_args()


def read(path):
    return json.loads(path.read_text())


def save(name, obj):
    (opt.dest / name).write_text(json.dumps(obj, indent=2, ensure_ascii=False) + "\n")


def check(root):
    report = read(root / "checks.json")
    assert not report["errors"]
    for view in report["checks"]:
        assert not view.get("rawKeys") and not view.get("fault") and not view.get("pagerBlocked")
        assert (view.get("overflow") or 0) <= 1 and (view.get("contentOverflow") or 0) <= 1
        if "nav" in view:
            assert view["nav"] == (view["width"] < 768)
    return report["checks"]


checks = check(opt.browser)
check(opt.audit)
audit = read(opt.audit / "accessibility.json")
flow = opt.log.read_text()
results = [s for s in flow.splitlines() if s.startswith("PASS ")]
assert f"PASS {len(checks)} browser checks" in results
for prefix in [
    "first-run form",
    "isolated login and reload",
    "public screens and OIDC",
    "help topics",
    "Codex and Claude Code",
    "bundled market",
    "all four marketplace",
    "provider preset",
    "provider search",
    "team directory search",
    "prompt selection",
    "phone draft",
    "on-demand dashboard sections",
    "on-demand trend",
    "local API call",
    "diagnostic event",
    "storage policy",
    "storage settings",
    "dashboard period",
    "channel menu",
    "mobile thread",
    "failed mobile",
    "mobile confirmation",
    "transparency fallback",
    "request volume",
    "mobile pagination",
    "localized and original market",
    "scoped requests",
    "rolling days, earliest activity range, usage and request counts, reset",
    "visible channel controls, reorder persistence, reset and mobile column selection",
    "owner setup code appears only on a guarded, uninitialized deployment",
]:
    assert any(s.startswith("PASS " + prefix) for s in results), prefix
diff = re.search(r"Glass pixel difference \{ edge: (\d+), center: (\d+) \}", flow)
assert diff and int(diff[1]) > 25
assert len(audit) >= 26
for directory in ['/projects', '/users', '/project/users']:
    assert {390, 1440} <= {row['width'] for row in audit if row['route'] == directory}, directory
samples = []
summaries = []
for item in audit:
    assert not item["violations"], item["route"]
    sample = item.get("sampledContrast")
    if sample:
        assert sample.get("passed") is True
        samples.append(sample)
    summaries.append(
        {
            "route": item["route"],
            "width": item["width"],
            "passedRules": item["passedRules"],
            "axe": item["version"],
            "violations": len(item["violations"]),
            "requiresManualReview": [i["id"] for i in item["incompleteRules"]],
            "sampledContrast": sample,
        }
    )
assert samples
groups = collections.Counter((c["locale"], c["width"]) for c in checks)
metrics = {
    "total": len(checks),
    "errors": 0,
    "flows": results,
    "layouts": [
        {"language": lang, "width": width, "count": n} for (lang, width), n in sorted(groups.items())
    ],
    "refractionChangedPixels": {"rim": int(diff[1]), "center": int(diff[2])},
    "axeViews": len(audit),
    "automatedViolations": 0,
    "viewsNeedingReview": sum(bool(i["incompleteRules"]) for i in audit),
    "contrastSamples": len(samples),
    "samplesBelowThreshold": 0,
}
save("browser.json", metrics)
save("accessibility.json", summaries)
save(
    "views.json",
    [
        {
            k: c[k]
            for k in [
                "route",
                "locale",
                "width",
                "public",
                "overflow",
                "contentOverflow",
                "pagerBlocked",
                "nav",
                "fault",
                "rawKeys",
            ]
            if k in c
        }
        for c in checks
    ],
)
print(json.dumps({k: v for k, v in metrics.items() if k not in ["flows", "layouts"]}))
