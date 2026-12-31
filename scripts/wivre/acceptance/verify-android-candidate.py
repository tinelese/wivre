#!/usr/bin/env python3
"""Verify that the APK and unit test report originate from the same candidate run."""
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys

from wivre_version import BETA, DEBUG_LABEL, DEBUG_LABEL_ZH, VERSION, debug_identity


def main():
    apk = Path(sys.argv[1])
    abi = os.environ["WIVRE_DEVICE_ABI"]
    owner_run = os.environ["CANDIDATE_RUN"]
    files = json.loads((apk.parent / "candidate.json").read_text())
    result = json.loads((apk.parent / "android-evidence.json").read_text())
    assert result["abi"] == abi and files["version"] == result["version"] == VERSION
    assert files["run"] == result["run"] == owner_run
    assert files["source"] == result["source"]
    tests = result["unit"]
    assert {"GatewayUrlTest", "MaterialPolicyTest", "BackupStreamTest"} <= tests.keys()
    assert all(type(count) is int and count > 0 for count in tests.values())
    checks = result["packages"]["debug"]
    with apk.open("rb") as binary:
        checksum = hashlib.file_digest(binary, "sha256").hexdigest()
    assert files["sha256"][apk.name] == checks["sha256"] == checksum
    assert checks["apkBytes"] == apk.stat().st_size
    output = subprocess.check_output(["aapt2", "dump", "badging", str(apk)], text=True)
    line = next(line for line in output.splitlines() if line.startswith("package: "))
    attrs = dict(re.findall(r"(\w+)='([^']*)'", line))
    assert tuple(attrs[key] for key in ("name", "versionName", "versionCode")) == tuple(map(str, debug_identity(BETA)))
    assert all(checks[key] == attrs[key] for key in ("name", "versionName", "versionCode"))
    labels = dict(re.findall(r"^application-label(-[a-zA-Z0-9-]+)?:'([^']+)'", output, re.M))
    assert labels.get("") == DEBUG_LABEL and labels.get("-zh") == DEBUG_LABEL_ZH
    print("Verified candidate APK and", sum(tests.values()), "unit tests in run", owner_run)


if __name__ == "__main__":
    main()
