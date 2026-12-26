#!/usr/bin/env python3
"""Compare the Vite license manifest to the source notice supplement."""
from pathlib import Path
import json
import re
import sys

entries = json.loads(Path(sys.argv[1]).read_text())
if not isinstance(entries, list) or not entries:
    raise SystemExit("The web license manifest is empty")
text = Path("frontend/THIRD-PARTY-NOTICES.md").read_text()
supplement = re.findall(r"^## (\S+) (\S+)$", text, re.M)
missing = {(x["name"], x["version"]) for x in entries if not (x.get("text") or "").strip()}
if len(supplement) != len(set(supplement)) or missing != set(supplement):
    print("Missing entries", sorted(missing - set(supplement)))
    print("Unused entries", sorted(set(supplement) - missing))
    raise SystemExit("The web notice supplement needs review")
for x in entries:
    if not x.get("identifier"):
        if x["name"] != "khroma" or "Permission is hereby granted" not in x.get("text", ""):
            raise SystemExit(f"Check the license metadata for {x['name']} {x['version']}")
print(len(entries), "bundled packages and", len(missing), "supplemental license notices")
