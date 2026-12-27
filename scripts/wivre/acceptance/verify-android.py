#!/usr/bin/env python3
"""Verify the beta9 Android application IDs, version, payload and JUnit report."""

import json
import os
from pathlib import Path
import re
import subprocess
import sys
from xml.etree import ElementTree
from zipfile import ZipFile

root = Path(sys.argv[1])
report = {}
for name in ("debug", "release-unsigned"):
    apk = root / ("wivre-" + name + ".apk")
    with ZipFile(apk) as archive:
        assert archive.testzip() is None
        files = archive.namelist()
        assert len(files) == len(set(files))
        libraries = {"lib/" + abi + "/libwivre.so" for abi in {
            "x86_64": ["x86_64"], "x86": ["x86"], "legacy": ["x86", "armeabi-v7a"],
        }.get(os.environ.get("WIVRE_DEVICE_ABI"), ["arm64-v8a", "x86_64"])}
        if os.environ.get("PHASE") in ("mobile", "candidate") or os.environ.get("WIVRE_DEVICE_ABI"):
            assert libraries.issubset(files), "Incomplete embedded gateway"
            for entry in libraries:
                assert archive.getinfo(entry).file_size > 1024 * 1024
                with archive.open(entry) as handle:
                    assert handle.read(4) == b"\x7fELF", "Not an ELF library"
        assert {"classes.dex", "AndroidManifest.xml", "resources.arsc"} <= set(files)
        assert not any(
            Path(f).suffix.lower() in {".key", ".p12", ".jks", ".keystore"}
            for f in files
        )
    out = subprocess.check_output(["aapt2", "dump", "badging", apk], text=True)
    package = next(line for line in out.splitlines() if line.startswith("package: "))
    attrs = dict(re.findall(r"(\w+)='([^']*)'", package))
    debug = name == "debug"
    assert attrs["name"] == "io.github.tinelese.wivre" + (".debug" if debug else ""), (
        package
    )
    assert attrs["versionCode"] == "1009"
    assert attrs["versionName"] == "1.0.0-beta9" + ("-debug" if debug else "")
    # AAPT2 calls this field minSdkVersion in new build tools and sdkVersion in older ones.
    for field, expected in [
        (r"(?:minSdkVersion|sdkVersion)", "24"),
        ("targetSdkVersion", "37"),
    ]:
        values = re.findall(r"^" + field + r":\s*'([^']+)'", out, re.M)
        assert values and set(values) <= {expected, expected + ".0"}, (field, values)
    assert ("application-debuggable" in out.splitlines()) == debug
    report[name] = {key: attrs[key] for key in ["name", "versionCode", "versionName"]}

tests = {}
for path in sorted((root / "tests").glob("TEST-*.xml")):
    suite = ElementTree.parse(path).getroot()
    assert not any(
        int(suite.get(key, "0")) for key in ("failures", "errors", "skipped")
    )
    name = suite.attrib["name"].split(".")[-1]
    assert name not in tests
    tests[name] = int(suite.attrib["tests"])
    assert tests[name] > 0 and tests[name] == len(suite.findall("testcase"))
assert {"GatewayUrlTest", "MaterialPolicyTest"} <= tests.keys()
print(json.dumps({**report, "unit": tests}, indent=2))
