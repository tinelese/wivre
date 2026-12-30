"""Match complete and incremental clients against an identical Wivre gateway."""

import json
import math
import statistics
import sys
from pathlib import Path


def read(stem):
    return json.loads((root / f"{stem}.json").read_text())


def stats(values):
    return {
        "total": sum(values),
        "p50": statistics.median(values),
        "p95": sorted(values)[math.ceil(.95 * len(values)) - 1],
    }


root = Path(sys.argv[1])
scale = sys.argv[2]
assert scale in ("probe", "screen")
n = 9 if scale == "probe" else 412
ticks = int((root / "ticks.txt").read_text())
assert ticks > 0
suite = sys.argv[3]
assert suite in ("client", "archive")
order = (["before-1", "after-1", "after-2", "before-2"] if suite == "archive" else
         ["complete-1", "continued-1", "continued-2", "complete-2"])
signatures, restored, reports, raw = {}, None, {}, {}
for label in order[:2 if n == 9 else 4]:
    mode = "continued" if suite == "archive" else label.split("-")[0]
    tag = f"{scale}-{label}"
    rows = read(tag)
    db = read(tag + "-db")
    cold = read("cold-" + tag)
    assert db["pairs"] == len(rows) == n
    assert db["scale"] == scale
    assert db["history"]["wire"] == db["history"]["response"] == n
    assert cold["snapshots"] == 2 * n
    assert len(cold["readUS"]) == len(cold["allocBytes"]) == 2 * n
    assert db["growthBytes"] == db["pagesAfterBytes"] - db["pagesBeforeBytes"] > 0
    assert db["peakRSSKiB"] > 0 and db["cpuTicks"] > 0
    assert db["verifiedInputBytes"] == sum(s["InboundJSON"] for s in rows)
    assert db["imageBytes"] < db["verifiedInputBytes"]
    assert db["executionBytes"] > 0
    if suite == "archive":
        assert signatures.setdefault("executionBytes", db["executionBytes"]) == db["executionBytes"]
    assert len(db["readUS"]) == n
    for turn, sample in enumerate(rows, 1):
        assert sample["Turn"] == turn and sample["Delta"] == (turn > 2)
        assert sample["ClientTCP"] >= sample["InboundJSON"] > 0
        assert sample["OutTCP"] >= sample["OutJSON"] > 0
        assert sample["CompleteUS"] >= sample["FirstUS"] > 0
        for key in ("LogicalSHA", "UpstreamSHA", "ReturnedSHA", "InputSHA"):
            digest = sample[key]
            assert len(digest) == 64
            # Only the two client encodings after turn 2 may differ.
            group = mode if key == "InputSHA" and turn > 2 else "shared"
            previous = signatures.setdefault((group, turn, key), digest)
            assert digest == previous, (label, turn, key)
    identity = cold["contentSHA256"]
    digest = cold["logicalBytes"], cold["inputOutputSHA256"], cold["assistantFields"]
    assert raw.setdefault(mode, digest) == digest, ("different raw restores in same client mode", label)
    if restored is None:
        restored = identity
    assert restored == identity, ("mismatch after reopening", label, restored, identity)
    summary = {k: sum(r[k] for r in rows) for k in ("InboundJSON", "ClientTCP", "OutJSON", "OutTCP")}
    summary.update({k: stats([r[k] for r in rows]) for k in ("FirstUS", "CompleteUS", "AllocBytes")})
    summary.update({k: db[k] for k in ("growthBytes", "imageBytes", "peakRSSKiB", "executionBytes")})
    summary.update(cpuSeconds=db["cpuTicks"] / ticks, readUS=stats(db["readUS"]), coldUS=stats(cold["readUS"]))
    reports[label] = summary

(root / f"{suite}s-{scale}.json").write_text(json.dumps({
    "turns": n, "contentSHA256": restored, "raw": raw, "trials": reports,
}, indent=2) + "\n")
