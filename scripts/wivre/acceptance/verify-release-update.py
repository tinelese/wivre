"""Independently bind a release update report to both candidates and its captures."""
import hashlib
import json
import os
from pathlib import Path
import sys

from PIL import Image, ImageStat

from wivre_version import ANDROID_PACKAGE

root = Path(sys.argv[1])
sdk = os.environ["API"].split(".")[0]
abi = os.environ["WIVRE_DEVICE_ABI"]
report = json.loads((root / "release/upgrade.json").read_text())
observed = json.loads((root / "release/android.json").read_text())
if report["abi"] != abi or observed["sdk"] != sdk or report["sdk"] != sdk:
    raise ValueError("Unexpected device")
if report["package"] != ANDROID_PACKAGE or observed["package"] != ANDROID_PACKAGE:
    raise ValueError("Unexpected release package")
if not report["disposableSigner"] or not report["inPlace"] or report["distributionSignature"]:
    raise ValueError("Invalid signing rehearsal")
if report["previous"]["versionCode"] >= report["candidate"]["versionCode"]:
    raise ValueError("Wrong order")
for key in ("previous", "candidate"):
    manifest = json.loads((root / (key + ".json")).read_text())
    build = report[key]
    if (build["run"], build["version"]) != (manifest["run"], manifest["version"]):
        raise ValueError("Report belongs to a different build")
    name = f'wivre-{build["version"]}-{abi}-release-unsigned.apk'
    if manifest["sha256"][name] != build["unsignedSha256"]:
        raise ValueError("Unexpected unsigned APK")
modern = int(sdk) >= 35
if len(set(observed["passed"])) != report["checks"] or report["checks"] < (7 if modern else 6):
    raise ValueError("Missing upgrade checks")
wanted = {"initial", "updated"} | ({"workspace"} if modern else set())
images = {p.stem: p for p in (root / "release").glob("*.png")}
if images.keys() != wanted:
    raise ValueError("Missing or extra update screenshot")
hashes = {}
for name, path in images.items():
    with Image.open(path) as image:
        width, height = image.size
        middle = image.convert("RGB").crop((0, height // 8, width, height * 7 // 8))
        if image.format != "PNG" or min(width, height) < 320 or max(ImageStat.Stat(middle).stddev) < 2.0:
            raise ValueError("Unpainted release app")
    hashes[name] = hashlib.sha256(path.read_bytes()).hexdigest()
if len(set(hashes.values())) != len(images):
    raise ValueError("Repeated release frames")
(root / "display.json").write_text(json.dumps({"sdk": sdk, "image": os.environ["WIVRE_ANDROID_IMAGE"],
                                             "screens": hashes}, indent=2) + "\n")
print("PASS verified in-place release update and", len(images), "distinct screens")
