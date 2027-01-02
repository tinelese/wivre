"""Assemble the public beta from owner-verified Actions artifacts without rebuilding it."""

import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
from urllib.parse import unquote
import zipfile

from fetch_candidate import api, checksum_manifest, digest, require
from android_signing import SIGNER_SHA256, sign_android
from wivre_version import ANDROID_PACKAGE, BETA, VERSION, VERSION_CODE

REPO = "tinelese/wivre"
BASE = "https://github.com/" + REPO
IMAGE = "ghcr.io/" + REPO
TAG = "v" + VERSION
NOTES = Path(__file__).resolve().parents[2] / "release-download-notes.py"
WORKFLOWS = {
    "candidate": ("hosted", "Hosted candidate at main"),
    "cli": ("cli", "CLI and extension tools at main"),
    "manual": ("manual", "Eight-language guide at main"),
    "ghcr": ("ghcr", "GHCR publish at main"),
}
ARCHES = ("amd64", "arm64")
ABIS = ("arm64-v8a", "armeabi-v7a", "x86_64", "x86")


def groups():
    deb = VERSION.replace("-beta", "~beta")
    for key, files in {
        "linux": ["install.sh", f"wivre-desktop-{VERSION}-linux-amd64.tar.gz",
                  f"wivre-desktop_{deb}_amd64.deb", f"wivre-desktop-{deb}-1.x86_64.rpm"],
        "windows": [f"wivre-desktop-{VERSION}-windows-amd64-portable.zip",
                    f"wivre-desktop-setup-{VERSION}-amd64.exe"],
        "macos": [f"wivre-desktop-{VERSION}-macos-universal.zip"],
        "review": [f"wivre-review-{VERSION}.zip"],
        **{"android-" + abi: [f"wivre-{VERSION}-{abi}-release-unsigned.apk"] for abi in ABIS},
    }.items():
        yield "candidate", f"Wivre-beta{BETA}-{key}", files
    for arch in ARCHES:
        for system in ("linux", "darwin", "windows"):
            ext = "zip" if system == "windows" else "tar.gz"
            target = f"{system}-{arch}"
            yield "cli", "wivre-cli-" + target, [f"wivre-cli-{VERSION}-{target}.{ext}"]
        yield "ghcr", "wivre-offline-" + arch, [f"wivre-container-{VERSION}-linux-{arch}.tar.gz"]
    yield "manual", "wivre-manual", [f"wivre-manual-{VERSION}.zip"]


def public_name(name):
    # Use characters GitHub preserves in asset names. Keep the original name in provenance.
    return name.replace("~beta", "-beta").replace("-release-unsigned.apk", "-release.apk")


def asset_names():
    return {public_name(name) for _, _, files in groups() for name in files} | {
        "compose.yaml", "SHA256SUMS", "provenance.json"}


def render_notes(path, image_digest, public_image, previous=""):
    path.write_text(json.dumps({"tagName": TAG, "body": previous,
                               "assets": [{"name": n} for n in sorted(asset_names())]}))
    args = [sys.executable, "-B", str(NOTES), "--assets-file", str(path), "--tag", TAG, "--digest", image_digest]
    if public_image:
        args.append("--public-image")
    return subprocess.check_output(args).decode()


def check_notes():
    with tempfile.TemporaryDirectory() as temp:
        data = Path(temp) / "release.json"
        sha = "sha256:" + "e" * 64
        draft = render_notes(data, sha, False, "Additional release notes")
        require("awaiting public access" in draft, "Misleading image visibility")
        public = render_notes(data, sha, True, draft)
        require(public == render_notes(data, sha, True, public), "Notes are not idempotent")
        require(public.endswith("Additional release notes\n") and "awaiting public access" not in public, "Lost notes")
        for body in (draft, public):
            pages = re.findall(re.escape(f"{BASE}/blob/{TAG}/") + r"((?:docs/[A-Za-z-]+/)?README\.md)\)", body)
            homes = {"README.md", *(p.as_posix() for p in Path("docs").glob("*/README.md") if p.parent.name in {"ja","ko","fr","es","ru","zh","zh-TW"})}
            require(len(pages) == 8 and set(pages) == homes, "Incomplete README switch")
            links = re.findall(re.escape(f"{BASE}/releases/download/{TAG}/") + r"([^)]+)", body)
            require({unquote(name) for name in links} == asset_names(), "Unlinked download")
            require("release-unsigned" not in body and "-debug.apk" not in body and "recovery/" not in body, "Wrong distribution")
        require(f"{IMAGE}:{VERSION}" in public and f"{IMAGE}@{sha}" in public, "Image pin missing")
        if BETA >= 31:
            require("Install and restart" in public and "WIVRE_URL" in public, "Missing upgrade or port guidance")
    print("Checked", len(asset_names()), "links, private and public image instructions and repeated edits")


def run_artifacts(role, run, sha):
    workflow, title = WORKFLOWS[role]
    require(re.fullmatch(r"[1-9][0-9]{0,18}", run), "Invalid run ID for " + role)
    info = api("runs/" + run)
    require(info["id"] == int(run) and info["path"] == f".github/workflows/{workflow}.yml"
            and info["display_title"] == title and info["event"] == "workflow_dispatch"
            and info["head_branch"] == "main" and info["head_sha"] == sha
            and info["actor"]["id"] == info["triggering_actor"]["id"] == 345235920
            and info["repository"]["id"] == info["head_repository"]["id"] == 1512096884
            and info["conclusion"] == "success", "Wrong workflow, owner, result or source for " + role)
    entries = api("runs/" + run + "/artifacts?per_page=100")["artifacts"]
    return [item for item in entries if not item["expired"] and item["workflow_run"]["head_sha"] == sha
            and item["workflow_run"]["id"] == int(run)]


def fetch(key, entries, sha, path, records):
    matches = [entry for entry in entries if entry["name"] == key + "-" + sha]
    require(len(matches) == 1, "Missing or ambiguous artifact " + key)
    item = matches[0]
    api(f"artifacts/{item['id']}/zip", path)
    require("sha256:" + digest(path) == item["digest"], "Bad GitHub digest for " + key)
    records[key] = {"id": item["id"], "digest": item["digest"]}
    print("Verified", key, flush=True)


def unpack(archive, role, key, files, dest, records, sha, run):
    members = archive.namelist()
    require(len(set(members)) == len(members), "Duplicate archive paths")
    if role == "cli":
        signature = files[0] + ".sha256"
        require(set(members) == set(files + [signature]), "Unexpected CLI files")
        checksum, name = archive.read(signature).decode().strip().split("  ")
        require(name == files[0], "CLI checksum name mismatch")
        hashes = {name: checksum}
    else:
        hashes = checksum_manifest(archive)
    for name in files:
        filename = public_name(name)
        target = dest.parent / name if name.endswith(".apk") else dest / filename
        with archive.open(name) as src, target.open("xb") as out:
            shutil.copyfileobj(src, out)
        checksum = digest(target)
        require(checksum == hashes[name] and target.stat().st_size > 0, "Invalid file " + name)
        if name.endswith(".apk"):
            report = json.loads(archive.read("android-evidence.json"))
            unsigned = report["packages"]["release-unsigned"]
            require(report["source"] == sha and report["run"] == run and report["version"] == VERSION
                    and report["abi"] in ABIS and key.endswith("-android-" + report["abi"])
                    and unsigned["sha256"] == checksum and unsigned["name"] == ANDROID_PACKAGE
                    and unsigned["versionName"] == VERSION and int(unsigned["versionCode"]) == VERSION_CODE
                    and unsigned["apkBytes"] == target.stat().st_size, "Mismatched release APK")
            records[filename] = {"artifact": key, "original": name, "unsignedSha256": checksum}
            continue
        records[filename] = {"artifact": key, "original": name, "sha256": checksum}


def prepare(android_only):
    require(os.environ["RUNNER_ENVIRONMENT"] == "github-hosted" and os.environ["GITHUB_REPOSITORY"] == REPO,
            "Expected hosted Wivre runner")
    sha = os.environ["GITHUB_SHA"]
    work = Path(os.environ["RUNNER_TEMP"])
    dest = work / "delivery"
    dest.mkdir()
    roles = ["candidate"] if android_only else WORKFLOWS
    runs = {role: os.environ[role.upper() + "_RUN"] for role in roles}
    entries = {role: run_artifacts(role, run, sha) for role, run in runs.items()}
    artifacts, records = {}, {}
    source = work / "input.zip"
    report = {
        "repository": BASE, "commit": sha, "tag": "android-" + TAG if android_only else TAG,
        "signing": {"android": "release", "androidCertificateSHA256": SIGNER_SHA256},
        "runs": {**runs, "assembly": os.environ["GITHUB_RUN_ID"]}, "artifacts": artifacts, "files": records,
    }
    if not android_only:
        fetch("ghcr-release", entries["ghcr"], sha, source, artifacts)
        with zipfile.ZipFile(source) as archive:
            image = json.loads(archive.read("release.json"))
        source.unlink()
        require(image["commit"] == sha and image["image"] == f"{IMAGE}:{VERSION}"
                and re.fullmatch("sha256:[a-f0-9]{64}", image["digest"]), "Wrong GHCR release")
        report.update(image=image["image"], index=image["digest"])
        report["signing"].update(desktop="no production signature", cli="no production signature")
        compose = dest / "compose.yaml"
        shutil.copyfile("deploy/compose.yaml", compose)
        records[compose.name] = {"original": "deploy/compose.yaml", "sha256": digest(compose)}
    for role, key, files in groups():
        if android_only and not key.startswith(f"Wivre-beta{BETA}-android-"):
            continue
        fetch(key, entries[role], sha, source, artifacts)
        with zipfile.ZipFile(source) as archive:
            unpack(archive, role, key, files, dest, records, sha, runs[role])
        source.unlink()
    (work / "unsigned.json").write_text(json.dumps(report))


def finish():
    work = Path(os.environ["RUNNER_TEMP"])
    dest = work / "delivery"
    report = json.loads((work / "unsigned.json").read_text())
    require(report["commit"] == os.environ["GITHUB_SHA"] and report["runs"]["assembly"] == os.environ["GITHUB_RUN_ID"],
            "Wrong assembly source")
    sign_android(work, dest, report["files"], ABIS)
    (dest / "provenance.json").write_text(json.dumps(report, indent=2, sort_keys=True) + "\n")
    lines = [digest(p) + "  " + p.name + "\n" for p in sorted(dest.iterdir())]
    (dest / "SHA256SUMS").write_text("".join(lines))
    names = asset_names()
    if "index" not in report:
        names = {name for name in names if name.endswith("-release.apk") or name in {"SHA256SUMS", "provenance.json"}}
    require({p.name for p in dest.iterdir()} == names, "Wrong delivery inventory")
    subprocess.run(["sha256sum", "-c", "--strict", "SHA256SUMS"], cwd=dest, check=True)
    if "index" in report:
        notes = render_notes(work / "preview.json", report["index"], False)
        with Path(os.environ["GITHUB_STEP_SUMMARY"]).open("a") as output:
            output.write("### Draft preview\n\n" + notes)


if __name__ == "__main__":
    if sys.argv[1:] == ["--sign"]:
        finish()
    else:
        check_notes()
        if sys.argv[1:] in (["--prepare"], ["--android"]):
            prepare(sys.argv[1] == "--android")
        elif sys.argv[1:]:
            sys.exit("usage: distribution.py [--prepare|--android|--sign]")
