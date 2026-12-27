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
import tarfile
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


def fetch_run(run, folder, desktop):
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
    releases = []
    for item in entries:
        match = re.fullmatch(r"Wivre-(beta[0-9]+)-" + re.escape(sha), item["name"])
        if match and not item["expired"]:
            releases.append((item, "1.0.0-" + match.group(1)))
    require(len(releases) == 1, "Expected exactly one versioned, unexpired installation kit")
    asset, version = releases[0]
    require(asset["workflow_run"]["head_sha"] == sha, "Different source revision")
    dest = Path(os.environ["RUNNER_TEMP"]) / folder
    dest.mkdir(mode=0o700)
    archive = dest / "kit.zip"
    api("artifacts/" + str(asset["id"]) + "/zip", archive)
    require("sha256:" + digest(archive) == asset["digest"], "Downloaded ZIP checksum mismatch")
    targets = {
        "win32": (f"wivre-desktop-setup-{version}-amd64.exe", f"wivre-desktop-{version}-windows-amd64-portable.zip"),
        "darwin": (f"wivre-desktop-{version}-macos-universal.zip",),
        "linux": (f"wivre-{version}-{os.environ.get('WIVRE_DEVICE_ABI', 'x86_64')}-debug.apk", f"wivre-{version}-linux-amd64.tar.gz"),
    }[sys.platform]
    linux_desktop = desktop and sys.platform == "linux"
    if linux_desktop:
        targets = ("install.sh", f"wivre-desktop-{version}-linux-amd64.tar.gz")
    rehearsal = not desktop and sys.platform == "linux" and os.environ.get("PHASE") in ("migration", "history-10g", "readability", "serial")
    if rehearsal:
        targets = (f"wivre-review-{version}.zip", targets[1])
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
    if rehearsal:
        with zipfile.ZipFile(dest / targets[0]) as review:
            script = "scripts/wivre/storage-copy.py"
            if os.environ["PHASE"] != "readability":
                require(review.read(script) == Path(script).read_bytes(), "The SQLite tool differs from the candidate")
            inventory = json.loads(review.read("inventory/go-binaries.json"))
            build = json.loads(review.read("evidence/build.json"))
            require(build["source"] == sha and build["run"] == run, "Unrelated review kit")
            require(build["sha256"][targets[1]] == checked[targets[1]], "Mismatched server")
    if sys.platform == "linux" and not linux_desktop:
        # Run the gateway shipped with this kit. Only materialize the expected
        # executable from the verified archive, never its paths or links.
        with tarfile.open(dest / targets[1], "r:gz") as tar:
            files = [m for m in tar.getmembers() if m.name == "wivre"]
            require(len(files) == 1 and files[0].isfile(), "Invalid gateway archive")
            require(0 < files[0].size < 512 * 1024 * 1024, "Unexpected gateway size")
            binary = dest / "wivre"
            with tar.extractfile(files[0]) as src, binary.open("xb") as output:
                shutil.copyfileobj(src, output)
            require(binary.stat().st_size == files[0].size, "Incomplete gateway")
            binary.chmod(0o700)
    report = {"run": run, "source": sha, "version": version, "artifact": asset["id"], "digest": asset["digest"], "sha256": checked}
    if sys.platform == "linux" and not linux_desktop:
        report["gatewaySHA256"] = digest(binary)
        if rehearsal:
            require(inventory["wivre"]["sha256"] == report["gatewaySHA256"], "Wrong gateway executable")
    (dest / "candidate.json").write_text(json.dumps(report, indent=2) + "\n")
    print("Verified", len(checked), "files from run", run, "at", sha)
    return info["created_at"], sha


def main():
    require(os.environ.get("RUNNER_ENVIRONMENT") == "github-hosted", "Hosted runners only")
    desktop = os.environ.get("NATIVE_DESKTOP") == "1"
    current_time, current_source = fetch_run(os.environ["CANDIDATE_RUN"], "wivre-packages", desktop)
    previous = os.environ.get("PREVIOUS_RUN", "")
    if previous:
        require(desktop and previous != os.environ["CANDIDATE_RUN"], "Specify a different, earlier desktop candidate")
        when, source = fetch_run(previous, "wivre-previous", True)
        require(when < current_time and source != current_source, "Expected an older run from different source")


if __name__ == "__main__":
    main()
