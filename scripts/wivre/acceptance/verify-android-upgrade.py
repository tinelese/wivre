#!/usr/bin/env python3
"""Compare Android package identity, version and signing certificates for an update."""
import json
from pathlib import Path
import re
import subprocess
import sys


def package_info(apk):
    output = subprocess.check_output(["aapt2", "dump", "badging", str(apk)], text=True)
    match = re.search(
        r"^package: name='([^']+)' versionCode='([0-9]+)' versionName='([^']+)'",
        output,
        re.MULTILINE,
    )
    assert match, "Android package metadata is missing"
    return {
        "name": match.group(1),
        "versionCode": int(match.group(2)),
        "versionName": match.group(3),
    }


def certificate_fingerprints(apk):
    output = subprocess.check_output(
        ["apksigner", "verify", "--print-certs", str(apk)], text=True
    )
    values = sorted(
        value.lower()
        for value in re.findall(
            r"certificate SHA-256 digest:\s*([0-9A-Fa-f:]+)", output
        )
    )
    assert values, "Android signing certificate is missing"
    return values


previous = Path(sys.argv[1])
current = Path(sys.argv[2])
destination = Path(sys.argv[3])
old_package = package_info(previous)
new_package = package_info(current)
old_signers = certificate_fingerprints(previous)
new_signers = certificate_fingerprints(current)
assert (old_package["name"], old_package["versionName"], old_package["versionCode"]) in {
    ("io.github.tinelese.wivre.debug", "1.0.0-beta9-debug", 1009),
    ("io.github.tinelese.wivre.debug.beta10", "1.0.0-beta10-debug", 1010),
    ("io.github.tinelese.wivre.debug.beta11", "1.0.0-beta11-debug", 1011),
    ("io.github.tinelese.wivre.debug.beta12", "1.0.0-beta12-debug", 1012),
    ("io.github.tinelese.wivre.debug.beta13", "1.0.0-beta13-debug", 1013),
    ("io.github.tinelese.wivre.debug.beta14", "1.0.0-beta14-debug", 1014),
    ("io.github.tinelese.wivre.debug.beta15", "1.0.0-beta15-debug", 1015),
    ("io.github.tinelese.wivre.debug.beta16", "1.0.0-beta16-debug", 1016),
    ("io.github.tinelese.wivre.debug.beta17", "1.0.0-beta17-debug", 1017),
    ("io.github.tinelese.wivre.debug.beta18", "1.0.0-beta18-debug", 1018),
    ("io.github.tinelese.wivre.debug.beta19", "1.0.0-beta19-debug", 1019),
}
assert new_package["name"] == "io.github.tinelese.wivre.debug.beta20"
assert new_package["versionName"] == "1.0.0-beta20-debug"
assert new_package["versionCode"] == 1020
same_package = old_package["name"] == new_package["name"]
same_signer = old_signers == new_signers
higher_version = new_package["versionCode"] > old_package["versionCode"]
report = {
    "previous": old_package,
    "candidate": new_package,
    "samePackage": same_package,
    "sameSigner": same_signer,
    "higherVersionCode": higher_version,
    "canUpgradeInPlace": same_package and same_signer and higher_version,
    "canInstallSideBySide": not same_package,
    "signerSha256": {"previous": old_signers, "candidate": new_signers},
}
if not same_package:
    report["reason"] = "different_package_preserves_previous_install"
elif not same_signer:
    report["reason"] = "signing_certificate_changed"
elif not higher_version:
    report["reason"] = "version_code_not_higher"
else:
    report["reason"] = "signature_and_version_are_upgrade_compatible"
destination.parent.mkdir(parents=True, exist_ok=True)
destination.write_text(json.dumps(report, indent=2) + "\n")
print(json.dumps(report, indent=2))
