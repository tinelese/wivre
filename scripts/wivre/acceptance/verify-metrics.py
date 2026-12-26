#!/usr/bin/env python3
"""Verify fixed completed trials and the migrated fixture against the two executable hashes."""

import argparse
import hashlib
import json
import math
import statistics
from pathlib import Path

parser = argparse.ArgumentParser(description=__doc__)
for item in ["reference", "candidate", "trial_dir", "scale", "output"]:
    parser.add_argument(item, type=Path)
args = parser.parse_args()


def digest(file):
    with file.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def save(name, report):
    (args.output / name).write_text(
        json.dumps(report, indent=2, ensure_ascii=False, allow_nan=False) + "\n"
    )


def stats(seq):
    data = list(seq)
    return {
        key: fn(data)
        for key, fn in [("min", min), ("median", statistics.median), ("max", max)]
    }


binaries = {name: digest(getattr(args, name)) for name in ["reference", "candidate"]}
results = []
for n in range(1, 6):
    trial = json.loads((args.trial_dir / f"perf-{n}.json").read_text())
    assert trial["versions"] == binaries
    assert trial["sampleDelayMs"] == 500
    assert len(trial["rounds"]) == 5 and trial["requestsPerRound"] == 120
    assert trial["results"]["reference"] == trial["results"]["candidate"]
    assert len(trial["results"]["candidate"]["functional"]) >= 7
    assert trial["verifiedHistory"] >= 7
    source = trial["results"]["reference"]["accounting"]
    assert trial["migration"]["rows"] == source["rows"] + 1
    assert trial["migration"]["tokens"] == source["tokens"] + 21
    for variant in binaries:
        metrics = trial["medians"][variant]
        for key in ["activeRate", "p50", "p95", "p99"]:
            median = statistics.median(r[variant][key] for r in trial["rounds"])
            assert math.isclose(median, metrics[key]) and 0 < median < 1e6
    old, new = trial["medians"]["reference"], trial["medians"]["candidate"]
    assert math.isclose(
        trial["comparison"]["p95DeltaMs"], new["p95"] - old["p95"], abs_tol=1e-8
    )
    assert math.isclose(
        trial["comparison"]["activeRateDeltaPercent"],
        100 * (new["activeRate"] / old["activeRate"] - 1),
        abs_tol=1e-8,
    )
    save(f"perf-{n}.json", trial)
    results.append(trial)
compare = {
    metric: stats(t["comparison"][metric] for t in results)
    for metric in ["activeRateDeltaPercent", "p95DeltaMs"]
}
absolute = {
    variant: {
        key: stats(t["medians"][variant][key] for t in results)
        for key in ["throughput", "activeRate", "p50", "p95", "p99"]
    }
    for variant in binaries
}


def within(x):
    return x["activeRateDeltaPercent"] >= -5 and x["p95DeltaMs"] <= 5


throughput = compare["activeRateDeltaPercent"]
tails = compare["p95DeltaMs"]
summary = {
    "versions": binaries,
    "sampleDelayMs": 500,
    "capacityMeasured": False,
    "trials": 5,
    "roundsPerTrial": 5,
    "requestsPerRound": 120,
    "requestsPerVariant": 3000,
    "comparisonMetric": "reciprocal mean service time",
    "absolute": absolute,
    "delta": compare,
    "trialsMeetingBoth": sum(within(t["comparison"]) for t in results),
    "mediansWithinReferenceBand": within({k: v["median"] for k, v in compare.items()}),
    "allTrialsWithinReferenceBand": throughput["min"] >= -5 and tails["max"] <= 5,
}
save("performance.json", summary)
scale = json.loads(args.scale.read_text())["history"]
assert scale["software"] == binaries and scale["matchingSourceDigest"] is True
n = scale["count"]
assert n >= 3400
assert scale["before"]["counts"] == scale["after"]["counts"]
assert scale["before"]["tokens"] == scale["after"]["tokens"]
assert scale["before"]["pages"] > scale["after"]["pages"] > 128 * 1024**2
assert scale["chunkedRecords"] >= n and scale["responseRecords"] >= n
assert scale["footprint"]["breakdownAvailable"] is False
assert scale["total"] == {"rows": n + 1, "tokens": 21 * (n + 1)}
assert scale["replay"]["requests"] == scale["replay"]["responses"] == n
assert scale["analysis"]["requestVolume"] == {"total": n, "completed": n, "failed": 0}
assert scale["analysis"]["totalRequests"] == n
assert scale["analysis"]["totalTokens"] == 21 * n
scale["reductionPercent"] = 100 * (
    1 - scale["after"]["pages"] / scale["before"]["pages"]
)
save("storage-scale.json", scale)
print(
    json.dumps(
        {
            "delta": compare,
            "allTrialsWithinReferenceBand": summary["allTrialsWithinReferenceBand"],
            "trialsMeetingBoth": summary["trialsMeetingBoth"],
            "reductionPercent": scale["reductionPercent"],
        }
    )
)
