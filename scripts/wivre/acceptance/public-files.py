"""Check GitHub's public file list, provenance, download links and SHA-256 entries."""

import json
import os
from pathlib import Path
import re
import sys
from urllib.parse import unquote

from distribution import BASE, IMAGE, TAG, VERSION, asset_names
from fetch_candidate import digest, require


def main(arch, mode):
    assets = asset_names()
    release = json.loads(Path("metadata.json").read_text())
    require(release["tag_name"] == TAG and release["prerelease"] and not release["draft"], "Wrong release")
    links = re.findall(re.escape(f"{BASE}/releases/download/{TAG}/") + r"([^)]+)", release["body"])
    require({unquote(name) for name in links} == assets, "Missing direct download link")
    remote = {f["name"]: f["digest"] for f in release["assets"] if f["state"] == "uploaded"}
    require(len(release["assets"]) == len(assets) and set(remote) == assets, "Wrong public inventory")
    require(remote["SHA256SUMS"] == "sha256:" + digest(Path("SHA256SUMS")), "Wrong manifest")
    lines = Path("SHA256SUMS").read_text().splitlines()
    sums = {}
    for line in lines:
        checksum, name = line.split("  ")
        require(name in assets and re.fullmatch("[a-f0-9]{64}", checksum)
                and remote[name] == "sha256:" + checksum, "Wrong release digest")
        sums[name] = checksum
    require(len(lines) == len(sums) and set(sums) == assets - {"SHA256SUMS"}, "Invalid manifest")
    require(digest(Path("provenance.json")) == sums["provenance.json"], "Wrong build record")
    data = json.loads(Path("provenance.json").read_text())
    require(data["repository"] == BASE and data["tag"] == TAG and data["commit"] == os.environ["GITHUB_SHA"]
            and data["image"] == f"{IMAGE}:{VERSION}" and re.fullmatch("sha256:[0-9a-f]{64}", data["index"]),
            "Wrong provenance")
    require({name: item["sha256"] for name, item in data["files"].items()} ==
            {name: sha for name, sha in sums.items() if name != "provenance.json"}, "Inventory mismatch")
    wanted = {"compose.yaml"}
    if mode == "downloads":
        # Download every published asset once. The second host also runs its native packages.
        wanted.update(sums if arch == "amd64" else [f"wivre-cli-{VERSION}-linux-{arch}.tar.gz",
                                                   f"wivre-container-{VERSION}-linux-{arch}.tar.gz"])
    Path("selected.txt").write_text("".join(name + "\n" for name in sorted(wanted - {"provenance.json"})))
    Path("expected.txt").write_text("".join(sums[name] + "  " + name + "\n" for name in sorted(wanted)))
    print("Verified", len(remote), "public files for", TAG, "at", data["commit"])


if __name__ == "__main__":
    main(*sys.argv[1:])
