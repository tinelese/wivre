#!/usr/bin/env python3
"""Retrieve only the requested files from an owner-dispatched candidate run."""
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import zipfile


def require(ok, reason):
    if not ok:
        raise RuntimeError(reason)


def digest(path):
    state = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1 << 20), b""):
            state.update(chunk)
    return state.hexdigest()


def api(endpoint, dest=None):
    args = ["gh", "api", "repos/tinelese/wivre-recovery/actions/" + endpoint]
    if dest:
        with dest.open("xb") as stream:
            subprocess.run(args, stdout=stream, timeout=900, check=True)
    else:
        return json.loads(subprocess.check_output(args, timeout=90))


def main():
    require(os.environ.get("RUNNER_ENVIRONMENT") == "github-hosted", "Hosted runners only")
    run = os.environ["CANDIDATE_RUN"]
    require(re.fullmatch("[0-9]{1,20}", run), "Expected a candidate run ID")
    info = api("runs/" + run)
    require(
        info["id"] == int(run)
        and info["path"] == ".github/workflows/hosted.yml"
        and info["event"] == "workflow_dispatch"
        and info["display_title"] == "Hosted candidate at main"
        and info["actor"]["id"] == info["triggering_actor"]["id"] == 345235920
        and info["head_repository"]["id"] == 1512096884
        and info["head_branch"] == "main"
        and info["conclusion"] == "success",
        "This is not a successful Wivre owner candidate run",
    )
    sha = info["head_sha"]
    entries = api("runs/" + run + "/artifacts")["artifacts"]
    assets = [item for item in entries if item["name"] == "Wivre-beta9-" + sha and not item["expired"]]
    require(len(assets) == 1, "Expected exactly one unexpired installation kit")
    asset = assets[0]
    require(asset["workflow_run"]["head_sha"] == sha, "Different source revision")
    dest = Path(os.environ["RUNNER_TEMP"]) / "wivre-packages"
    dest.mkdir(mode=0o700)
    archive = dest / "kit.zip"
    api("artifacts/" + str(asset["id"]) + "/zip", archive)
    require("sha256:" + digest(archive) == asset["digest"], "Downloaded ZIP checksum mismatch")
    targets = {
        "win32": ("wivre-desktop-setup-1.0.0-beta9-amd64.exe", "wivre-desktop-1.0.0-beta9-windows-amd64-portable.zip"),
        "darwin": ("wivre-desktop-1.0.0-beta9-macos-universal.zip",),
        "linux": ("wivre-1.0.0-beta9-debug.apk",),
    }[sys.platform]
    checked = {}
    with zipfile.ZipFile(archive) as kit:
        require(len(kit.namelist()) == len(set(kit.namelist())), "Duplicate artifact entry")
        sums = {name: checksum for checksum, name in (
            line.split("  ", 1) for line in kit.read("SHA256SUMS").decode().splitlines()
        )}
        for name in targets:
            with kit.open(name) as src, (dest / name).open("xb") as target:
                shutil.copyfileobj(src, target)
            checked[name] = digest(dest / name)
            require(checked[name] == sums[name], name + " checksum mismatch")
    archive.unlink()
    report = {"run": run, "source": sha, "artifact": asset["id"], "digest": asset["digest"], "sha256": checked}
    (dest / "candidate.json").write_text(json.dumps(report, indent=2) + "\n")
    print("Verified", len(checked), "files from run", run, "at", sha)


if __name__ == "__main__":
    main()
