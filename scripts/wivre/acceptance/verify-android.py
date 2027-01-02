#!/usr/bin/env python3
"""Verify every Android ABI split, package identity, payload and JUnit report."""

import json
import os
from pathlib import Path
import re
import subprocess
import sys
from xml.etree import ElementTree
from zipfile import ZipFile

from wivre_version import ANDROID_PACKAGE, DEBUG_LABEL, DEBUG_LABEL_ZH, DEBUG_PACKAGE, VERSION, VERSION_CODE

root = Path(sys.argv[1])
all_abis = ("arm64-v8a", "x86_64", "armeabi-v7a", "x86")
requested = os.environ.get("WIVRE_DEVICE_ABI")
if requested == "arm64":
    requested = "arm64-v8a"
if requested == "legacy":
    abis = ("x86", "armeabi-v7a")
elif requested:
    assert requested in all_abis, "Unknown target Android ABI"
    abis = (requested,)
else:
    abis = all_abis

report = {}
for abi in abis:
    report[abi] = {}
    expected_library = "lib/" + abi + "/libwivre.so"
    for name in ("debug", "release-unsigned"):
        apk = root / ("wivre-" + abi + "-" + name + ".apk")
        assert apk.is_file() and apk.stat().st_size > 0, "Missing " + abi + " " + name + " APK"
        with ZipFile(apk) as archive:
            assert archive.testzip() is None
            files = archive.namelist()
            assert len(files) == len(set(files))
            assert expected_library in files, "Missing " + abi + " gateway"
            assert archive.getinfo(expected_library).file_size > 1024 * 1024
            lib = archive.getinfo(expected_library)
            assert lib.compress_type == 8 and lib.compress_size < lib.file_size * 0.6, "Gateway must be deflated"
            with archive.open(expected_library) as handle:
                assert handle.read(4) == b"\x7fELF"
            assert {"classes.dex", "AndroidManifest.xml", "resources.arsc"} <= set(files)
            assert not any(
                Path(file).suffix.lower() in {".key", ".p12", ".jks", ".keystore"}
                for file in files
            )

        out = subprocess.check_output(["aapt2", "dump", "badging", apk], text=True)
        package = next(line for line in out.splitlines() if line.startswith("package: "))
        attrs = dict(re.findall(r"(\w+)='([^']*)'", package))
        debug = name == "debug"
        assert attrs["name"] == (DEBUG_PACKAGE if debug else ANDROID_PACKAGE), package
        assert int(attrs["versionCode"]) == VERSION_CODE
        assert attrs["versionName"] == VERSION + ("-debug" if debug else "")
        for field, expected in [
            (r"(?:minSdkVersion|sdkVersion)", "24"),
            ("targetSdkVersion", "37"),
        ]:
            values = re.findall(r"^" + field + r":\s*'([^']+)'", out, re.M)
            assert values and set(values) <= {expected, expected + ".0"}, (abi, field, values)
        assert ("application-debuggable" in out.splitlines()) == debug
        label = DEBUG_LABEL if debug else "Wivre"
        labels = dict(re.findall(r"^application-label(-[a-zA-Z0-9-]+)?:'([^']+)'", out, re.M))
        assert labels.get("") == label, (abi, name, labels.get(""))
        assert labels.get("-zh") == (DEBUG_LABEL_ZH if debug else "Wivre"), (abi, name, labels.get("-zh"))
        assert set(labels.values()) == {"Wivre"}, (abi, name, labels)
        report[abi][name] = {key: attrs[key] for key in ("name", "versionCode", "versionName")}
        report[abi][name].update(apkBytes=apk.stat().st_size, gatewayBytes=lib.file_size, compressedBytes=lib.compress_size)

tests = {}
for path in sorted((root / "tests").glob("TEST-*.xml")):
    suite = ElementTree.parse(path).getroot()
    assert not any(int(suite.get(key, "0")) for key in ("failures", "errors", "skipped"))
    name = suite.attrib["name"].split(".")[-1]
    assert name not in tests
    tests[name] = int(suite.attrib["tests"])
    assert tests[name] > 0 and tests[name] == len(suite.findall("testcase"))
assert {"GatewayUrlTest", "MaterialPolicyTest", "BackupStreamTest"} <= tests.keys()
print(json.dumps({"abis": report, "unit": tests}, indent=2))
