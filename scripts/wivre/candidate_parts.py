"""Pass explicitly selected, verified outputs between jobs in one candidate run."""

import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import re
import shutil
import sys
import tarfile

import inventory

PARTS = ("web", "linux", "mobile", "portable")
BINARIES = {
    "linux": ("wivre", "wivre-plugin", "linux-amd64/wivre-desktop"),
    "portable": ("windows-amd64/Wivre.exe", "slices/Wivre-darwin-amd64", "slices/Wivre-darwin-arm64"),
}
# No temporary databases, debug keys, profiles, source archives or diagnostic logs.
FILES = {
    "web": ("web-assets/*", "wivre-notices.json", "logs/source-check.log"),
    "linux": ("wivre", "wivre-plugin", "linux-amd64/*.deb", "linux-amd64/*.rpm",
              "linux-amd64/*.tar.gz", "linux-amd64/install.sh", "linux-amd64/wivre-desktop",
              "packages/*.axplugin", "wivre.axonhub-channels-1.1.0.axplugin", "gallery/**/*", "logs/verify-linux.log"),
    "portable": ("windows-amd64/*.exe", "windows-amd64/*.png", "windows-amd64/.mygo-files",
                 "darwin-universal/Wivre.app/**/*", "slices/Wivre-darwin-*",
                 "logs/verify-macos.log", "logs/verify-windows.log"),
    "mobile": ("android/*.apk", "android/tests/TEST-*.xml", "logs/android-tests.log"),
}


def ensure(ok, reason):
    if not ok:
        raise ValueError(reason)


def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def partial_inventory(root, part):
    folder = root / "records" / part
    (folder / "texts").mkdir(mode=0o700, parents=True)

    def record(content):
        name = "texts/" + inventory.digest(content) + ".txt"
        (folder / name).write_bytes(content)
        return name

    if part == "mobile":
        inventory.collect_android(root / "logs/android-deps.log", folder, record)
    else:
        inventory.collect_go([root / name for name in BINARIES[part]], folder, record)


def prepare(root, part, dest):
    paths = list(FILES[part])
    if part != "web":
        partial_inventory(root, part)
        paths.append("records/" + part + "/**/*")
    provenance = root / "parts" / part
    provenance.mkdir(parents=True)
    for name in ["head", "results.tsv"]:
        shutil.copyfile(root / name, provenance / name)
    (provenance / "asset-sha").write_text(digest(root / "web-assets/packed.tar"))
    paths.append("parts/" + part + "/*")
    manifest = {}
    with tarfile.open(dest / (part + ".tar"), "x") as archive:
        archive.dereference = True
        for glob in paths:
            files = sorted(p for p in root.glob(glob) if p.is_file())
            ensure(files, "No outputs for " + glob)
            for path in files:
                name = path.relative_to(root).as_posix()
                ensure(not path.is_symlink() and name not in manifest, "Not a unique file: " + name)
                manifest[name] = digest(path)
                archive.add(path, arcname=name, recursive=False)
    inventory.write_json(dest / (part + ".json"), manifest)


def restore(root, part, src):
    manifest = json.loads((src / (part + ".json")).read_text())
    with tarfile.open(src / (part + ".tar"), "r") as archive:
        for member in archive:
            name = member.name
            file = PurePosixPath(name)
            ensure(member.isfile() and not file.is_absolute() and ".." not in file.parts and
                   file.as_posix() == name and name in manifest, "Invalid candidate member")
            target = root / file
            target.parent.mkdir(parents=True, exist_ok=True)
            with archive.extractfile(member) as data, target.open("xb") as out:
                shutil.copyfileobj(data, out)
            target.chmod(0o700 if member.mode & 0o111 else 0o600)
            ensure(digest(target) == manifest.pop(name), "Changed output: " + name)
    ensure(not manifest, "Incomplete candidate part")
    provenance = root / "parts" / part
    ensure((provenance / "head").read_text() == (root / "head").read_text(), "Revision mismatch")
    ensure((provenance / "asset-sha").read_text() == digest(root / "web-assets/packed.tar"), "Web mismatch")


def merge(root):
    labels = set()
    with (root / "results.tsv").open("w") as report:
        for part in PARTS:
            lines = (root / "parts" / part / "results.tsv").read_text().splitlines()
            ensure(lines, "Missing checks")
            for line in lines:
                label, code, duration = line.split("\t")
                ensure(code == "0" and re.fullmatch(r"[0-9]+s", duration), "Failed check " + label)
                ensure(label not in labels, "Duplicate check " + label)
                labels.add(label)
                report.write(line + "\n")
    # Bind the native inventories to the exact files received.
    for part, paths in BINARIES.items():
        records = json.loads((root / "records" / part / "go-binaries.json").read_text())
        for name in paths:
            path = root / name
            ensure(records[path.name]["sha256"] == digest(path), "Mismatched binary: " + name)


if __name__ == "__main__":
    action, part, source, stage = sys.argv[1:]
    root, stage = Path(source), Path(stage)
    if action == "pack" and part in PARTS:
        prepare(root, part, stage)
    elif action == "restore" and part == "web":
        restore(root, "web", stage)
    elif action == "join" and part == "all":
        for lane in PARTS:
            restore(root, lane, stage)
        merge(root)
    else:
        raise ValueError("Invalid candidate step")
