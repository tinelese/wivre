#!/usr/bin/env python3
"""Retrieve only the requested verified files from an owner-dispatched candidate run."""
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


def checksum_manifest(archive):
    values = {}
    for line in archive.read("SHA256SUMS").decode().splitlines():
        checksum, name = line.split("  ", 1)
        require(re.fullmatch("[0-9a-f]{64}", checksum) is not None, "Invalid SHA-256 entry")
        require(name not in values and Path(name).name == name, "Unsafe package manifest")
        values[name] = checksum
    require(values, "Empty package manifest")
    members = {name for name in archive.namelist() if not name.endswith("/")}
    require(members == set(values) | {"SHA256SUMS"}, "Unexpected package files")
    return values


def target_list(version, desktop, abi, rehearsal, android=""):
    if sys.platform == "win32":
        return [
            "wivre-desktop-setup-" + version + "-amd64.exe",
            "wivre-desktop-" + version + "-windows-amd64-portable.zip",
        ]
    if sys.platform == "darwin":
        return ["wivre-desktop-" + version + "-macos-universal.zip"]
    if desktop:
        return [
            "install.sh",
            "wivre-desktop-" + version + "-linux-amd64.tar.gz",
        ]
    if rehearsal:
        return [
            "wivre-review-" + version + ".zip",
            "wivre-" + version + "-linux-amd64.tar.gz",
        ]
    if android == "release":
        return ["wivre-" + version + "-" + abi + "-release-unsigned.apk", "android-evidence.json"]
    apk = (
        "wivre-" + version + "-debug.apk"
        if version == "1.0.0-beta9"
        else "wivre-" + version + "-" + abi + "-debug.apk"
    )
    if android == "baseline":
        return [apk]
    targets = [apk, "wivre-" + version + "-linux-amd64.tar.gz"]
    if android == "candidate":
        targets.append("android-evidence.json")
    return targets


def category_for(target, abi):
    if target.endswith(".apk") or target == "android-evidence.json":
        return "android-" + abi
    if target.startswith("wivre-review-"):
        return "review"
    if target.endswith(".exe") or target.endswith("-windows-amd64-portable.zip"):
        return "windows"
    if target.endswith("-macos-universal.zip"):
        return "macos"
    return "linux"


def fetch_run(run, folder, desktop):
    require(re.fullmatch("[0-9]{1,20}", run) is not None, "Expected a candidate run ID")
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
    legacy = []
    split = {}
    version_number = None
    for item in entries:
        if item["expired"] or item["workflow_run"]["head_sha"] != sha:
            continue
        old = re.fullmatch(r"Wivre-(beta[0-9]+)-" + re.escape(sha), item["name"])
        if old:
            require(version_number in (None, old.group(1)), "Conflicting package versions")
            version_number = old.group(1)
            legacy.append(item)
            continue
        match = re.fullmatch(
            r"Wivre-(beta[0-9]+)-(linux|windows|macos|review|android-(?:arm64-v8a|x86_64|armeabi-v7a|x86))-"
            + re.escape(sha),
            item["name"],
        )
        if match:
            require(version_number in (None, match.group(1)), "Conflicting package versions")
            version_number = match.group(1)
            category = match.group(2)
            require(category not in split, "Duplicate " + category + " package artifact")
            split[category] = item
    require(version_number is not None, "No versioned Wivre installation packages found")
    require(len(legacy) <= 1, "Duplicate complete installation artifacts")
    version = "1.0.0-" + version_number
    abi = os.environ.get("WIVRE_DEVICE_ABI", "x86_64")
    require(abi in ("arm64-v8a", "x86_64", "armeabi-v7a", "x86"), "Unknown Android ABI")
    rehearsal = (
        not desktop
        and sys.platform == "linux"
        and os.environ.get("PHASE") in ("migration", "history-10g", "readability", "workspace", "serial")
    )
    android = os.environ.get("WIVRE_ANDROID_ARTIFACT", "")
    require(android in {"", "candidate", "baseline", "release"}, "Unknown Android artifact mode")
    require(not android or (sys.platform == "linux" and not desktop and not rehearsal), "Invalid context for Android artifacts")
    targets = target_list(version, desktop, abi, rehearsal, android)
    requested_categories = {category_for(name, abi) for name in targets}

    if requested_categories <= split.keys():
        selected = {name: split[name] for name in requested_categories}
    else:
        require(legacy, "The requested platform artifact is missing from the candidate run")
        selected = {name: legacy[0] for name in requested_categories}

    dest = Path(os.environ["RUNNER_TEMP"]) / folder
    dest.mkdir(mode=0o700)
    archives = {}
    for category, asset in selected.items():
        asset_id = asset["id"]
        if asset_id not in archives:
            archive = dest / ("artifact-" + str(asset_id) + ".zip")
            api("artifacts/" + str(asset_id) + "/zip", archive)
            expected = asset.get("digest")
            require(
                not expected or "sha256:" + digest(archive) == expected,
                "Downloaded " + category + " artifact checksum mismatch",
            )
            archives[asset_id] = archive

    checked = {}
    for category, wanted in selected.items():
        archive_path = archives[wanted["id"]]
        with zipfile.ZipFile(archive_path) as archive:
            require(len(archive.namelist()) == len(set(archive.namelist())), "Duplicate artifact entry")
            sums = checksum_manifest(archive)
            for name in targets:
                if category_for(name, abi) != category:
                    continue
                require(name in sums, "Package missing from " + category + " manifest")
                with archive.open(name) as source, (dest / name).open("xb") as target:
                    shutil.copyfileobj(source, target)
                checked[name] = digest(dest / name)
                require(checked[name] == sums[name], name + " checksum mismatch")
    for archive in archives.values():
        archive.unlink()

    if rehearsal:
        with zipfile.ZipFile(dest / targets[0]) as review:
            script = "scripts/wivre/storage-copy.py"
            if os.environ["PHASE"] not in ("readability", "workspace"):
                require(review.read(script) == Path(script).read_bytes(), "The SQLite tool differs from the candidate")
            inventory = json.loads(review.read("inventory/go-binaries.json"))
            build = json.loads(review.read("evidence/build.json"))
            require(build["source"] == sha and build["run"] == run, "Unrelated review kit")
            require(build["sha256"][targets[1]] == checked[targets[1]], "Mismatched server")

    binary = None
    if sys.platform == "linux" and not desktop and android not in {"baseline", "release"}:
        # Materialize only the verified executable from the package archive.
        with tarfile.open(dest / targets[1], "r:gz") as tar:
            files = [member for member in tar.getmembers() if member.name == "wivre"]
            require(len(files) == 1 and files[0].isfile(), "Invalid gateway archive")
            require(0 < files[0].size < 512 * 1024 * 1024, "Unexpected gateway size")
            binary = dest / "wivre"
            with tar.extractfile(files[0]) as source, binary.open("xb") as output:
                shutil.copyfileobj(source, output)
            require(binary.stat().st_size == files[0].size, "Incomplete gateway")
            binary.chmod(0o700)

    report = {
        "run": run,
        "source": sha,
        "version": version,
        "artifacts": {
            category: {
                "id": asset["id"],
                "name": asset["name"],
                "digest": asset.get("digest", ""),
            }
            for category, asset in selected.items()
        },
        "sha256": checked,
    }
    if binary:
        report["gatewaySHA256"] = digest(binary)
        if rehearsal:
            require(inventory["wivre"]["sha256"] == report["gatewaySHA256"], "Wrong gateway executable")
    (dest / "candidate.json").write_text(json.dumps(report, indent=2) + "\n")
    print("Verified", len(checked), "files from run", run, "at", sha)
    return info["created_at"], sha


def main():
    require(os.environ.get("RUNNER_ENVIRONMENT") == "github-hosted", "Hosted runners only")
    desktop = os.environ.get("NATIVE_DESKTOP") == "1"
    current_time, current_source = fetch_run(
        os.environ["CANDIDATE_RUN"], "wivre-packages", desktop
    )
    previous = os.environ.get("PREVIOUS_RUN", "")
    if previous:
        require(
            (desktop or os.environ.get("WIVRE_ANDROID_ARTIFACT") == "release")
            and previous != os.environ["CANDIDATE_RUN"],
            "Specify a different, earlier update candidate",
        )
        when, source = fetch_run(previous, "wivre-previous", desktop)
        require(
            when < current_time and source != current_source,
            "Expected an older run from different source",
        )


if __name__ == "__main__":
    main()
