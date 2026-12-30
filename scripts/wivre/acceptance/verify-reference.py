#!/usr/bin/env python3
"""Only use a frozen, unmodified Wivre checkout as the comparison target."""

from pathlib import Path
from subprocess import check_output
import sys

version = sys.argv[2] if len(sys.argv) > 2 else "beta23"
baseline = {
    "beta23": "b442edccdbf44ec32d3638875872ca6e2af83c4b",
    "beta25": "cdf59306e7d6fa20ce241109f45147ce1fa21b39",
    "beta26": "16acfb3e8a9f76be271c3177e6ad7a89abee5f83",
}[version]
tree = Path(sys.argv[1]).resolve()


def git(*args):
    return check_output(["git", "-C", str(tree), *args], text=True).strip()


if (git("rev-parse", "HEAD") != baseline or git("status", "--porcelain")
        or (tree / "internal/build/VERSION").read_text().strip() != f"v1.0.0-{version}"):
    raise SystemExit(f"Expected a clean Wivre {version} checkout")
print("Wivre", version, baseline)
