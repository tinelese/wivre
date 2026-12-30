"""Compare matched client frames, separating eligible turns from total traffic."""

import json
import math
import statistics
import sys
from pathlib import Path

root = Path(sys.argv[1])
order = ("beta25-1", "current-1", "current-2", "beta25-2")
volume = sys.argv[2:] == ["--volume"]


def summary(samples):
    metrics = {"n": len(samples), "deltas": sum(s["Delta"] for s in samples)}
    for name in ("InboundJSON", "OutJSON", "OutTCP"):
        metrics[name] = sum(s[name] for s in samples)
    for key in ("FirstUS", "CompleteUS", "AllocBytes"):
        data = sorted(s[key] for s in samples)
        metrics[key] = {"p50": statistics.median(data), "p95": data[math.ceil(.95 * len(data)) - 1]}
    return metrics


if not volume:
    runs = {}
    index = None
    for key in order:
        rows = json.loads((root / f"media-{key}.json").read_text())
        signatures = [(s["Scenario"], s["Turn"], s["InputSHA"], s["InboundJSON"]) for s in rows]
        if index is None:
            index = signatures
        assert index and signatures == index, "different client request streams"
        assert all(s["OutTCP"] > 0 and s["CompleteUS"] >= s["FirstUS"] > 0 for s in rows)
        runs[key] = rows


    result = {}
    for name, rows in runs.items():
        by_case = {}
        for scenario in ("native", "codex", "disabled", "text", "explicit", "tool"):
            values = [s for s in rows if s["Scenario"] == scenario]
            assert values
            if scenario in ("native", "codex", "tool"):
                eligible = values[1:-1]
                assert len(eligible) == 24 and all(s["Delta"] == name.startswith("current") for s in eligible)
                assert not values[0]["Delta"] and not values[-1]["Delta"]
                by_case[scenario + "-eligible"] = summary(eligible)
                by_case[scenario + "-unchanged"] = summary(values[:-1])
            if scenario == "explicit":
                assert len(values) == 25 and not values[0]["Delta"] and all(r["Delta"] for r in values[1:])
                by_case["explicit-follow"] = summary(values[1:])
            by_case[scenario] = summary(values)
        result[name] = by_case

    out = root / "media.json"
    out.write_text(json.dumps(result, indent=2) + "\n")
    print(out.name, "four paired runs, two orders,", len(index), "matched frames per run")

    owners = {}
    index = None
    for key in runs:
        rows = json.loads((root / f"owners-{key}.json").read_text())
        signatures = [(s["Name"], s["RequestDigest"], s["LogicalBytes"]) for s in rows]
        if index is None:
            index = signatures
        assert len(index) == 7 and signatures == index
        summaries = {}
        for row in rows:
            assert row["DatabaseBytes"] > 0
            if row["Name"] != "small":
                assert row["References"] >= 64
            for metric in ("SaveUS", "LoadUS", "SaveAlloc", "LoadAlloc"):
                values = sorted(row[metric])
                assert len(values) == 32
                row[metric] = {"p50": statistics.median(values), "p95": values[math.ceil(.95 * len(values)) - 1]}
            summaries[row["Name"]] = row
        owners[key] = summaries
    (root / "owners.json").write_text(json.dumps(owners, indent=2) + "\n")

# Count the entire three-screenshot sequence including initial uploads,
# the upgrade headers and control frames received by the local provider.
loop = {}
index = None
for key in order:
    rows = json.loads((root / f"loop-{key}.json").read_text())
    signatures = [(s["Turn"], s["InputSHA"], s["InboundJSON"]) for s in rows]
    if index is None:
        index = signatures
    assert len(index) == 412 and signatures == index, "different tool loops"
    assert all(s["OutTCP"] > 0 and s["CompleteUS"] >= s["FirstUS"] > 0 for s in rows)
    loop[key] = summary(rows)
    if volume:
        assert all(s["ClientTCP"] >= s["InboundJSON"] for s in rows)
        loop[key]["ClientTCP"] = sum(s["ClientTCP"] for s in rows)
    assert loop[key]["deltas"] == (410 if key.startswith("current") else 0)
(root / "loop.json").write_text(json.dumps(loop, indent=2) + "\n")

# Read every stored ingress frame and paired execution after the measured loop.
archive = {}
for key, stats in loop.items():
    stored = json.loads((root / f"loop-{key}-db.json").read_text())
    assert stored["pairs"] == len(stored["readUS"]) == stats["n"]
    assert stored["verifiedInputBytes"] == stats["InboundJSON"]
    assert stored["history"]["response"] == stored["history"]["wire"] == stats["n"]
    assert stored["history"]["encodedBytes"] > 0 and stored["history"]["block"] > 0
    assert stored["history"]["snapshotBytes"] > 0 and stored["peakRSSKiB"] > 0
    assert stored["growthBytes"] > 0 and stored["executionBytes"] > 0
    assert stored["growthBytes"] == stored["pagesAfterBytes"] - stored["pagesBeforeBytes"]
    if volume:
        # Match the public case in aggregate counts and image share only.
        assert stored["scale"] == "screen"
        ticks = int((root / "ticks.txt").read_text())
        assert stored["cpuTicks"] > 0 and ticks > 0
        stored["cpuSeconds"] = stored["cpuTicks"] / ticks
        assert 6_800_000_000 <= stats["InboundJSON"] <= 6_900_000_000
        assert 0.97 <= stored["imageBytes"] / stats["InboundJSON"] <= 0.98
        assert max(turn[2] for turn in index) < 64 << 20
    values = sorted(stored["readUS"])
    stored["readUS"] = {"p50": statistics.median(values), "p95": values[math.ceil(.95 * len(values)) - 1]}
    archive[key] = stored
(root / "loop-db.json").write_text(json.dumps(archive, indent=2) + "\n")

# An independent process must recover every item of both durable views.
cold = {}
signature = None
for run in [*order, "upgrade"]:
    item = json.loads((root / f"cold-{run}.json").read_text())
    digest = (item["logicalBytes"], item["inputOutputSHA256"])
    if signature is None:
        signature = digest
    assert digest == signature and item["snapshots"] == 824, f"different restored transcript on {run}"
    for metric in ("readUS", "allocBytes"):
        values = sorted(item[metric])
        assert len(values) == 824 and values[0] > 0
        item[metric] = {"p50": statistics.median(values), "p95": values[math.ceil(.95 * len(values)) - 1]}
    cold[run] = item
(root / "cold.json").write_text(json.dumps(cold, indent=2) + "\n")
