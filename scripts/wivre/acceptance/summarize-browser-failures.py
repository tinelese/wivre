#!/usr/bin/env python3
"""Print safe route and error summaries from a failed synthetic browser check."""
import json
from pathlib import Path
import re
import sys
from urllib.parse import urlsplit

label = sys.argv[1]
source = Path(sys.argv[2])
destination = Path(sys.argv[3])
try:
    report = json.loads(source.read_text())
except (OSError, json.JSONDecodeError):
    raise SystemExit(0)
errors = report.get("errors", [])
if not isinstance(errors, list) or not errors:
    raise SystemExit(0)
safe = []
for item in errors[:24]:
    message = str(item.get("failed", ""))
    message = re.sub(r"(?i)bearer\s+[a-z0-9._~+/-]+", "Bearer [redacted]", message)
    message = re.sub(r"(?i)((?:password|token|secret|api[_ -]?key)\s*[:=]\s*)[^\s,;)]+", r"\1[redacted]", message)
    message = re.sub(r"[A-Fa-f0-9]{32,}", "[redacted-id]", message)
    message = re.sub(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}", "[redacted-email]", message)
    route = urlsplit(str(item.get("route", item.get("path", "")))).path
    safe.append({"width": item.get("width"), "route": route, "error": message[:200]})
destination.parent.mkdir(parents=True, exist_ok=True)
destination.write_text(json.dumps({"check": label, "failures": safe}, indent=2) + "\n")
for item in safe:
    print("BROWSER_FAILURE", label, "width=" + str(item["width"]), "route=" + item["route"], item["error"])
