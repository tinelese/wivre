#!/usr/bin/env python3
"""Rebuild only the original beta9 artifacts. Signing is a separate, offline step."""
from pathlib import Path
from hashlib import sha256
import json
import subprocess
import sys

cli, destination = map(lambda name: Path(name).resolve(), sys.argv[1:])
checksums = Path(__file__).with_name("beta9-packages.sha256").read_text().splitlines()
expected = {}
for line in checksums:
    digest, name = line.split("  ")
    if name in expected or Path(name).name != name or not name.endswith(".axplugin"):
        raise ValueError(f"Invalid release entry {name}")
    expected[name] = digest
if len(expected) != 5:
    raise ValueError("The original beta9 catalog contained five packages")

destination.mkdir(mode=0o700)
for manifest in sorted(Path("plugins/wivre").glob("*/manifest.json")):
    meta = json.loads(manifest.read_text())
    name = f"{meta['id']}-{meta['version']}.axplugin"
    if name not in expected:
        raise ValueError(f"New or repeated version {name}. Keep the original release immutable.")
    binary = destination / name
    subprocess.run([cli, "pack-legacy", manifest.parent, binary], check=True)
    digest = sha256(binary.read_bytes()).hexdigest()
    if digest != expected.pop(name):
        raise ValueError(f"Recovered bytes differ for {name}. Do not sign or redistribute these files.")
    subprocess.run([cli, "verify", binary, digest], check=True)
if expected:
    raise ValueError(f"Missing packages {sorted(expected)}")
print("Verified five packages against the pre-recovery SHA-256 values")
