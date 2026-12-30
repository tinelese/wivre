#!/usr/bin/env python3
"""Only use the frozen, unmodified Wivre Beta23 checkout as the comparison target."""

from pathlib import Path
from subprocess import check_output
import sys

baseline = "b442edccdbf44ec32d3638875872ca6e2af83c4b"
tree = Path(sys.argv[1]).resolve()


def git(*args):
    return check_output(["git", "-C", str(tree), *args], text=True).strip()


if (git("rev-parse", "HEAD") != baseline or git("status", "--porcelain")
        or (tree / "internal/build/VERSION").read_text().strip() != "v1.0.0-beta23"):
    raise SystemExit("Expected a clean Wivre Beta23 checkout")
print("Wivre Beta23", baseline)
