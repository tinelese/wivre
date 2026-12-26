#!/usr/bin/env python3
"""Cross-check unpaced, serial, same-host observations without extrapolating capacity."""
import hashlib
import json
import math
from pathlib import Path
from statistics import median
import sys

run = Path(sys.argv[1])
names = ("reference", "candidate")
versions = {}
for name, program in zip(names, ("reference", "wivre")):
    with (run / program).open("rb") as fh:
        versions[name] = hashlib.file_digest(fh, "sha256").hexdigest()
trials = []
for number in range(1, 6):
    data = json.loads((run / f"perf-{number}.json").read_text())
    assert data["versions"] == versions
    assert data["serialTrial"] == number and data["sampleDelayMs"] == 0
    assert len(data["rounds"]) == 5 and data["requestsPerRound"] == 240
    assert data["results"]["reference"] == data["results"]["candidate"]
    assert len(data["results"]["reference"]["functional"]) == 7
    rows = 7 + 48 + 5 * 240
    assert data["results"]["reference"]["accounting"] == {"rows": rows, "tokens": rows * 21}
    assert data["migration"] == {"rows": rows + 1, "tokens": 21 * (rows + 1)}
    assert data["upstreamCalls"] == 2 * rows + 1
    observation = {}
    for name in names:
        for index, row in enumerate(data["rounds"]):
            assert list(row) == list(names[::-1] if (index + number - 1) % 2 else names)
            item = row[name]
            assert 0 < item["p50"] <= item["p95"] <= item["p99"]
            assert 0 < item["throughput"] <= item["activeRate"]
            assert math.isclose(item["throughput"], 240000 / item["elapsedMs"])
        m = {k: median(row[name][k] for row in data["rounds"])
             for k in ("throughput", "p50", "p95", "p99")}
        assert all(data["medians"][name][k] == v for k, v in m.items())
        observation[name] = m
    before, after = (observation[n] for n in names)
    difference = 100 * (after["throughput"] / before["throughput"] - 1)
    p95 = after["p95"] - before["p95"]
    assert math.isclose(difference, data["comparison"]["throughputDeltaPercent"], abs_tol=1e-9)
    assert math.isclose(p95, data["comparison"]["p95DeltaMs"], abs_tol=1e-9)
    observation.update(throughputDeltaPercent=difference, p95DeltaMs=p95, within=difference >= -5 and p95 <= 5)
    trials.append(observation)


def stats(seq):
    values = list(seq)
    return {"min": min(values), "median": median(values), "max": max(values)}


comparison = {k: stats(x[k] for x in trials) for k in ("throughputDeltaPercent", "p95DeltaMs")}
absolute = {name: {k: stats(x[name][k] for x in trials) for k in ("throughput", "p50", "p95", "p99")}
            for name in names}
summary = dict(versions=versions, concurrency=1, sampleDelayMs=0, warmupPerTrial=48,
               roundsPerTrial=5, requestsPerRound=240, measuredCallsPerVariant=6000,
               absolute=absolute, comparison=comparison, trials=trials,
               trialsMeetingBoth=sum(x["within"] for x in trials),
               mediansWithinReferenceBand=(comparison["throughputDeltaPercent"]["median"] >= -5
                                           and comparison["p95DeltaMs"]["median"] <= 5))
(run / "evidence/serial.json").write_text(json.dumps(summary, indent=2, allow_nan=False) + "\n")
print(json.dumps(comparison))
