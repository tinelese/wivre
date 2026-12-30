#!/usr/bin/env python3
"""Compare per-round medians for identical fixtures on one hosted runner."""

import json
from pathlib import Path
import statistics
import sys

root = Path(sys.argv[1])
profiles = {}
summary = {"order": ["beta23-1", "current-1", "current-2", "beta23-2"], "comparisons": {}}
for name in summary["order"]:
    report = json.loads((root / f"{name}.json").read_text())
    assert report["rounds"] == 6
    for workload, modes in report["profiles"].items():
        for mode, series in modes.items():
            key = f"{workload}/{mode}"
            rows = profiles.setdefault(key, {"beta23": [], "current": []})
            rows[name.split("-")[0]].extend(series["trials"])

assert len(profiles) == 12
for workload, columns in profiles.items():
    rows = columns["beta23"] + columns["current"]
    assert len(columns["beta23"]) == len(columns["current"]) == 12
    assert len({(row["logical"], row["n"]) for row in rows}) == 1
    series = {}
    for field in rows[0]:
        before, after = (statistics.median(row[field] for row in columns[key]) for key in ("beta23", "current"))
        series[field] = {"beta23": before, "current": after,
                         "changePercent": round(100 * (after / before - 1), 2) if before else None}
    summary["comparisons"][workload] = series
    print(workload, json.dumps(series))
(root / "storage-comparison.json").write_text(json.dumps(summary, indent=2) + "\n")
