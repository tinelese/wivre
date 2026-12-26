#!/usr/bin/env python3
"""Collect a private review kit from the successful jobs in this checkout."""

import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tarfile
from xml.etree import ElementTree as xml
from zipfile import ZipFile, ZIP_DEFLATED


def require(ok, message):
    if not ok:
        raise SystemExit(message)


def digest(file):
    with file.open("rb") as source:
        return hashlib.file_digest(source, "sha256").hexdigest()


def one(folder, pattern):
    matches = list(folder.glob(pattern))
    require(len(matches) == 1, f"Expected one {pattern} under {folder.name}")
    return matches[0]


def write_zip(target, base, files):
    items = {}
    with ZipFile(target, "x", compression=ZIP_DEFLATED, compresslevel=2) as out:
        for file in sorted(files):
            if file.is_symlink():
                raise ValueError(f"Unexpected symlink at {file}")
            if file.is_dir():
                continue
            name = file.relative_to(base).as_posix()
            require(file.is_file() and name not in items, f"Bad input {name}")
            out.write(file, name)
            items[name] = (digest(file), file.stat().st_mode & 0o111)
    with ZipFile(target) as check:
        require(
            items and sorted(check.namelist()) == sorted(items), "Incorrect ZIP members"
        )
        for name, (want, mode) in items.items():
            with check.open(name) as stream:
                require(
                    hashlib.file_digest(stream, "sha256").hexdigest() == want,
                    "Incorrect ZIP content",
                )
            require(
                (check.getinfo(name).external_attr >> 16) & 0o111 == mode,
                "Incorrect ZIP mode",
            )


def write_tar(target, base, files):
    items = {}
    with tarfile.open(target, "x:gz", compresslevel=2) as bundle:
        for file in sorted(files):
            require(not file.is_symlink(), f"Unexpected symlink at {file}")
            if file.is_dir():
                continue
            name = file.relative_to(base).as_posix()
            require(file.is_file() and name not in items, f"Bad input {name}")
            bundle.add(file, name, recursive=False)
            items[name] = (digest(file), file.stat().st_mode & 0o111)
    with tarfile.open(target, "r:gz") as check:
        require(
            items and sorted(check.getnames()) == sorted(items), "Incorrect tar members"
        )
        for part in check:
            want, mode = items[part.name]
            with check.extractfile(part) as stream:
                require(
                    hashlib.file_digest(stream, "sha256").hexdigest() == want,
                    "Incorrect tar content",
                )
            require(part.mode & 0o111 == mode, "Incorrect tar mode")


def copy(file, folder, name=None):
    require(
        not file.is_symlink() and file.is_file() and file.stat().st_size > 0,
        f"Missing {file}",
    )
    dest = folder / (name or file.name)
    require(not dest.exists(), f"Repeated artifact {dest.name}")
    dest.parent.mkdir(exist_ok=True, parents=True)
    shutil.copy2(file, dest)
    require(digest(dest) == digest(file), f"Copy differs for {file.name}")
    return dest


root = Path(sys.argv[1]).resolve()
commit = (root / "head").read_text().strip()
require(
    commit == os.environ["GITHUB_SHA"] and re.fullmatch("[0-9a-f]{40}", commit),
    "Wrong revision",
)
require(
    not subprocess.check_output(["git", "status", "--porcelain"]),
    "Commit generated files first",
)
version = Path("internal/build/VERSION").read_text().strip().removeprefix("v")
require(version == "1.0.0-beta9", "This kit targets beta9")
results = {}
for line in (root / "results.tsv").read_text().splitlines():
    label, status, seconds = line.split("\t")
    require(
        status == "0" and label not in results, f"Unsuccessful or repeated job {label}"
    )
    results[label] = int(seconds.removesuffix("s"))
required = {
    "source-check",
    "web-notices",
    "android-deps",
    "android-tests",
    "apk-layout",
    "apk-signature",
    "verify-linux",
    "verify-windows",
    "verify-macos",
    "desktop-install",
    "plugin-unit",
    "pack-beta9",
    "registry",
    "catalog-digests",
    "android-build",
    "sse-check",
    "inventory",
    "notice-index",
}
require(required <= results.keys(), "Missing steps " + repr(required - results.keys()))
tests = 0
for junit in (root / "android/tests").glob("TEST-*.xml"):
    suite = xml.parse(junit).getroot()
    require(
        int(suite.get("failures")) == 0 and int(suite.get("errors")) == 0,
        "Unsuccessful Android tests",
    )
    tests += int(suite.get("tests")) - int(suite.get("skipped", "0"))
require(tests > 0, "No Android test results")
kit = root / "kit"
kit.mkdir()
info = root / "review"
info.mkdir()
for document in [
    "README.md",
    "WIVRE-STATUS.md",
    "BUILDING.md",
    "RECOVERY.md",
    "STORAGE.md",
    "android/README.md",
    "plugins/README.md",
    "MODIFICATIONS.md",
    "MODIFICATIONS.tsv",
]:
    copy(Path(document), info, document)
for notice in [
    "LICENSE",
    "NOTICE",
    "frontend/NOTICE",
    "frontend/THIRD-PARTY-NOTICES.md",
    "llm/COPYING",
    "llm/LICENSE",
    "llm/bedrock/NOTICE",
    "plugins/examples/notes/ui/assets/nanoid/LICENSE",
]:
    copy(Path(notice), info / "licenses", notice)
shutil.copytree(root / "inventory", info / "inventory")
for name in ["component-review.json", "components.tsv"]:
    copy(root / "evidence" / name, info / "evidence")
for name in ["source-check", "verify-linux", "verify-windows", "verify-macos"]:
    path = root / "logs" / (name + ".log")
    json.loads(path.read_text())
    copy(path, info / "evidence", name + ".json")
catalog = Path("internal/server/plugin/catalog")
copy(Path("scripts/wivre/acceptance/beta9-packages.sha256"), info / "evidence")
copy(Path("scripts/wivre/acceptance/catalog-revision.txt"), info / "evidence")
copy(Path("scripts/wivre/acceptance/catalog-files.sha256"), info / "evidence")
for name in ["registry.pub", "registry.json", "registry.json.sig"]:
    copy(catalog / name, info / "catalog")
for pkg in sorted((root / "packages").glob("*.axplugin")):
    require(digest(pkg) == digest(catalog / pkg.name), f"Changed package {pkg.name}")
    copy(pkg, info / "catalog")
linux = root / "linux-amd64"
windows = root / "windows-amd64"
mac = root / "darwin-universal"
desktop = "wivre-desktop-" + version
for suffix in ["*.deb", "*.rpm", "*.tar.gz", "install.sh"]:
    copy(one(linux, suffix), kit)
copy(one(windows, "*setup*.exe"), kit)
win_assets = [
    windows / f
    for f in ["Wivre.exe", "icon.png", "tray.png", "tray-template.png", ".mygo-files"]
]
write_zip(kit / (desktop + "-windows-amd64-portable.zip"), windows, win_assets)
write_zip(kit / (desktop + "-macos-universal.zip"), mac, (mac / "Wivre.app").rglob("*"))
write_tar(
    kit / ("wivre-" + version + "-linux-amd64.tar.gz"),
    root,
    [root / "wivre", root / "wivre-plugin"],
)
for build in ["debug", "release-unsigned"]:
    copy(
        root / "android" / ("wivre-" + build + ".apk"),
        kit,
        f"wivre-{version}-{build}.apk",
    )
provenance = {
    "source": commit,
    "registry": (info / "evidence/catalog-revision.txt").read_text().strip(),
    "run": os.environ["GITHUB_RUN_ID"],
    "androidUnitTestsPassed": tests,
    "checkSeconds": results,
    "sha256": {file.name: digest(file) for file in sorted(kit.iterdir())},
}
(info / "evidence/build.json").write_text(json.dumps(provenance, indent=2) + "\n")
write_zip(kit / ("wivre-review-" + version + ".zip"), info, info.rglob("*"))
sums = [digest(file) + "  " + file.name + "\n" for file in sorted(kit.iterdir())]
(kit / "SHA256SUMS").write_text("".join(sums))
print(len(sums), "assets prepared for private review at", commit)
