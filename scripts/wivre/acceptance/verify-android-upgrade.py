#!/usr/bin/env python3
"""Compare Android package identity, version and signing certificates for an update."""
import json
from pathlib import Path
import re
import subprocess
import sys

from wivre_version import BETA, debug_identity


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
assert tuple(old_package[key] for key in ('name', 'versionName', 'versionCode')) in {
    debug_identity(beta) for beta in range(9, BETA)
}, 'Expected an earlier preview debug package'
assert tuple(new_package[key] for key in ('name', 'versionName', 'versionCode')) == debug_identity(BETA)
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
