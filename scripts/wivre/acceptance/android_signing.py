"""Sign verified release variants only. Nothing private enters the delivery folder."""
import base64
import hashlib
import os
from pathlib import Path
import re
import ssl
import subprocess
import tempfile

from fetch_candidate import digest, require
from wivre_version import ANDROID_PACKAGE, VERSION, VERSION_CODE

CERT = Path(__file__).with_name("wivre-release-cert.crt")
SIGNER_SHA256 = hashlib.sha256(ssl.PEM_cert_to_DER_cert(CERT.read_text())).hexdigest()


def inspect_apk(path, abi):
    out = subprocess.check_output(["aapt2", "dump", "badging", path], text=True)
    package = next(line for line in out.splitlines() if line.startswith("package: "))
    attrs = dict(re.findall(r"(\w+)='([^']*)'", package))
    require(attrs["name"] == ANDROID_PACKAGE and attrs["versionName"] == VERSION and
            attrs["versionCode"] == str(VERSION_CODE), "Release identity mismatch")
    require("application-debuggable" not in out and "application-testOnly" not in out, "Debuggable APK")
    labels = re.findall(r"^application-label(?:-[a-zA-Z0-9-]+)?:'([^']*)'", out, re.M)
    require(set(labels) == {"Wivre"}, "Unexpected application label")
    native = next(line for line in out.splitlines() if line.startswith("native-code:"))
    require(re.findall("'([^']+)'", native) == [abi], "Unexpected native ABI")
    subprocess.run(["zipalign", "-c", "-P", "16", "4", path], check=True)


def verify_apk(path, abi):
    inspect_apk(path, abi)
    out = subprocess.check_output(["apksigner", "verify", "--verbose", "--print-certs", path], text=True)
    fingerprints = [line.rsplit(":", 1)[-1].strip().lower() for line in out.splitlines()
                    if "certificate sha-256 digest:" in line.lower()]
    require(set(fingerprints) == {SIGNER_SHA256} and "Number of signers: 1" in out, "Wrong Android signer")
    print("Verified signed release", abi, ANDROID_PACKAGE, VERSION, SIGNER_SHA256)


def sign_android(work, dest, records, abis):
    identity = os.environ.pop("WIVRE_ANDROID_RELEASE_PK8", "")
    require(identity and os.environ.get("GITHUB_REF") == "refs/heads/main", "Missing release signing identity")
    with tempfile.TemporaryDirectory(dir=work) as private:
        key = Path(private) / "release.pk8"
        key.write_bytes(base64.b64decode(identity, validate=True))
        for abi in abis:
            source = "wivre-" + VERSION + "-" + abi + "-release-unsigned.apk"
            unsigned = work / source
            name = source.replace("-unsigned.apk", ".apk")
            record = records[name]
            require(record["original"] == source and digest(unsigned) == record["unsignedSha256"],
                    "Android candidate changed before signing")
            inspect_apk(unsigned, abi)
            check = subprocess.run(["apksigner", "verify", unsigned], capture_output=True)
            require(check.returncode != 0 and b"DOES NOT VERIFY" in check.stderr + check.stdout,
                    "Expected an unsigned release APK")
            target = dest / name
            subprocess.run(["apksigner", "sign", "--key", key, "--cert", CERT,
                            "--v4-signing-enabled", "false", "--out", target, unsigned], check=True)
            verify_apk(target, abi)
            record["sha256"] = digest(target)
            unsigned.unlink()
