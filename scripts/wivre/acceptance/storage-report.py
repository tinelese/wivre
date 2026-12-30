#!/usr/bin/env python3
"""Check complete, comparable storage trials and summarize per-round measurements."""

import json
from pathlib import Path
import re
import statistics
import sys

log, output = map(Path, sys.argv[1:])
profiles = ("speed", "balanced", "space")
phases = {"MATRIX": ("requests", 48), "RESPONSE": ("responses", 80)}
rows = {}
data = log.read_text()
if "TestWivreReplayMatrix" in data:
    if "--- PASS: TestWivreReplayMatrix " not in data:
        raise ValueError("Missing replay result")
    phases.update({"STREAM": ("streams", 36), "DIALOG": ("dialogs", 36)})
for suite in ("TestWivreStorageMatrix", "TestWivreResponseMatrix"):
    if f"--- PASS: {suite} " not in data:
        raise ValueError(f"No passing result for {suite}")
for m in re.finditer(r"\b(MATRIX|RESPONSE|STREAM|DIALOG) (\d+) (\w+) ((?:\w+=\d+ *)+)", data):
    tag, r, mode, raw = m.groups()
    label, count = phases[tag]
    key = (label, mode, int(r))
    if key in rows or mode not in profiles or int(r) not in range(6):
        raise ValueError(f"Unexpected or repeated trial {key}")
    values = {k: int(v) for k, v in re.findall(r"(\w+)=(\d+)", raw)}
    if values["n"] != count or min(values["stored"], values["logical"]) <= 0:
        raise ValueError(f"Incomplete trial {key}")
    if not (values["write50us"] <= values["write95us"] <= values["write99us"]):
        raise ValueError(f"Inconsistent timing percentiles {key}")
    rows[key] = values
summary = {"rounds": 6, "profiles": {}}
for label, samples in phases.values():
    by_mode = {}
    logical = set()
    for mode in profiles:
        trials = [rows[label, mode, r] for r in range(6)]
        logical.update(t["logical"] for t in trials)
        fields = ["logical", "stored", "write50us", "write95us", "write99us"]
        if label == "requests":
            fields.extend(["file", "refs", "read95us"])
        if label in ("streams", "dialogs"):
            fields.append("read95us")
        by_mode[mode] = {
            "samples": samples,
            "median": {field: statistics.median(t[field] for t in trials) for field in fields},
            "trials": trials,
        }
    if len(logical) != 1:
        raise ValueError(f"Input size changed across {label} trials")
    baseline = by_mode["balanced"]["median"]["stored"]
    for mode, measurements in by_mode.items():
        measurements["bytesVsBalanced"] = measurements["median"]["stored"] - baseline
        print(label, mode, json.dumps(measurements["median"], sort_keys=True))
    summary["profiles"][label] = by_mode
output.write_text(json.dumps(summary, indent=2) + "\n")
