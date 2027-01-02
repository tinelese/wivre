#!/usr/bin/env python3
"""Check app identity, Go build metadata, package payloads, and desktop resources offline."""

import argparse
import hashlib
import json
import os
import pathlib
import plistlib
import shutil
import struct
import subprocess
import tarfile
import tempfile

p = argparse.ArgumentParser(description=__doc__)
p.add_argument("platform", choices=["windows", "macos", "linux"])
p.add_argument("directory", type=pathlib.Path)
p.add_argument("--save-slices", type=pathlib.Path)
args = p.parse_args()
d = args.directory.resolve()
version = pathlib.Path("internal/build/VERSION").read_text().strip().removeprefix("v")
results = {"platform": args.platform, "version": version}


def sha(source):
    with source.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def only(parent, mask):
    files = list(parent.glob(mask))
    assert len(files) == 1, (parent, mask, files)
    return files[0]


def build_info(file, platform, arch):
    doc = json.loads(subprocess.check_output(["go", "version", "-m", "-json", file]))
    cfg = {x["Key"]: x["Value"] for x in doc["Settings"]}
    assert cfg["GOOS"] == platform and cfg["GOARCH"] == arch, (platform, arch)
    assert doc["Path"] == "github.com/tinelese/wivre/cmd/wivre-desktop", doc["Path"]
    return {
        "sha256": sha(file),
        "go": doc["GoVersion"],
        "os": platform,
        "arch": arch,
        "main": doc["Path"],
        "vcs": cfg.get("vcs.revision"),
        "modified": cfg.get("vcs.modified"),
    }


def bytes_by_command(cmd, env=None):
    with subprocess.Popen(cmd, stdout=subprocess.PIPE, env=env) as proc:
        digest = hashlib.file_digest(proc.stdout, "sha256").hexdigest()
        assert proc.wait() == 0
        return digest


def macos():
    app = only(d, "*.app")
    assert app.name == "Wivre.app"
    c = app / "Contents"
    info = plistlib.loads((c / "Info.plist").read_bytes())
    assert info["CFBundleIdentifier"] == "io.github.tinelese.wivre.desktop"
    assert [scheme for entry in info["CFBundleURLTypes"] for scheme in entry["CFBundleURLSchemes"]] == ["wivre"]
    assert info["CFBundleExecutable"] == "Wivre"
    assert info["CFBundleShortVersionString"] == version.split("-")[0]
    build = 1000 + int(version.split("-beta")[1]) if "-beta" in version else 2000
    assert info["CFBundleVersion"] == str(build) and info["WivreReleaseVersion"] == version
    icon = only(c / "Resources", "*.icns")
    with icon.open("rb") as f:
        magic, length = struct.unpack(">4sI", f.read(8))
        assert magic == b"icns" and length == icon.stat().st_size
    exe = c / "MacOS" / info["CFBundleExecutable"]
    assert os.access(exe, os.X_OK)
    expected = {0x01000007: "amd64", 0x0100000C: "arm64"}
    slices = {}
    results["bundle"] = {
        k: v
        for k, v in info.items()
        if k
        in [
            "CFBundleIdentifier",
            "CFBundleExecutable",
            "CFBundleShortVersionString",
            "CFBundleVersion",
            "WivreReleaseVersion",
            "CFBundleIconFile",
            "LSMinimumSystemVersion",
        ]
    }
    results["iconBytes"] = icon.stat().st_size
    results["executable"] = sha(exe)
    with tempfile.TemporaryDirectory() as tmp, exe.open("rb") as f:
        magic, count = struct.unpack(">II", f.read(8))
        assert magic == 0xCAFEBABE and count == 2
        headers = [struct.unpack(">IIIII", f.read(20)) for i in range(count)]
        last = f.tell()
        for cpu, sub, offset, size, align in sorted(headers, key=lambda x: x[2]):
            assert last <= offset and offset + size <= exe.stat().st_size and offset % (1 << align) == 0
            last = offset + size
            arch = expected[cpu]
            f.seek(offset)
            assert struct.unpack("<II", f.read(8)) == (0xFEEDFACF, cpu)
            f.seek(offset)
            dst = pathlib.Path(args.save_slices or tmp)
            dst.mkdir(parents=True, exist_ok=True)
            target = dst / ("Wivre-darwin-" + arch)
            with target.open("wb") as out:
                left = size
                while left:
                    buf = f.read(min(1 << 20, left))
                    assert buf
                    out.write(buf)
                    left -= len(buf)
            slices[arch] = build_info(target, "darwin", arch)
    assert set(slices) == set(expected.values())
    results["slices"] = slices


def windows():
    exe = d / "Wivre.exe"
    results["app"] = build_info(exe, "windows", "amd64")
    with exe.open("rb") as f:
        assert f.read(2) == b"MZ"
        f.seek(60)
        pe = struct.unpack("<I", f.read(4))[0]
        f.seek(pe)
        assert f.read(4) == b"PE\0\0"
        machine, count, _, _, _, optional_size, _ = struct.unpack("<HHIIIHH", f.read(20))
        assert machine == 0x8664
        optional = f.read(optional_size)
        assert struct.unpack_from("<H", optional)[0] == 0x20B
        assert struct.unpack_from("<H", optional, 68)[0] == 2
        sections = [f.read(40) for _ in range(count)]
        resource = next(s for s in sections if s[:8].rstrip(b"\0") == b".rsrc")
        size, pos = struct.unpack_from("<II", resource, 16)
        f.seek(pos)
        payload = f.read(size)
        named, number = struct.unpack_from("<HH", payload, 12)
        types = [struct.unpack_from("<I", payload, 16 + 8 * i)[0] for i in range(named, named + number)]
        assert {3, 14, 16, 24}.issubset(types), types
        assert "Wivre".encode("utf-16le") in payload
        assert "1.0.0".encode("utf-16le") in payload
        results["resources"] = types
    setup = only(d, "*setup*.exe")
    assert version in setup.name
    seven = shutil.which("7zz") or shutil.which("7z")
    assert seven, "7-Zip is required to inspect the installer"
    results["installer"] = sha(setup)
    with tempfile.TemporaryDirectory() as temp:
        subprocess.run([seven, "x", "-y", setup, "-o" + temp], check=True, stdout=subprocess.DEVNULL)
        unpacked = only(pathlib.Path(temp), "**/Wivre.exe")
        assert sha(unpacked) == sha(exe)
        for name in ["tray.png", "tray-template.png", "icon.png"]:
            if (d / name).is_file():
                assert sha(unpacked.parent / name) == sha(d / name)
        results["installerMatchesPortable"] = True


def linux():
    def check_entry(content):
        lines = content.decode("utf-8").splitlines()
        assert any(line.startswith("Exec=") and line.endswith(" %U") for line in lines)
        assert "MimeType=x-scheme-handler/wivre;" in lines

    exe = d / "wivre-desktop"
    binary = build_info(exe, "linux", "amd64")
    results["app"] = binary
    archive = only(d, "*.tar.gz")
    with tarfile.open(archive) as f:
        members = [m for m in f if m.isfile()]
        main = next(m for m in members if pathlib.Path(m.name).name == exe.name)
        assert main.mode & 0o111
        assert hashlib.file_digest(f.extractfile(main), "sha256").hexdigest() == binary["sha256"]
        results["tarMembers"] = [m.name for m in members]
        assert any(n.endswith(".png") for n in results["tarMembers"])
        check_entry(f.extractfile(next(m for m in members if m.name.endswith("wivre-desktop.desktop"))).read())
    deb = only(d, "*.deb")
    rpm = only(d, "*.rpm")
    env = os.environ.copy()
    tar = "bsdtar"
    results["debian"] = (
        subprocess.check_output(["dpkg-deb", "-f", deb, "Package", "Version", "Architecture"], text=True)
        .strip()
        .splitlines()
    )
    assert "amd64" in " ".join(results["debian"])
    with tempfile.TemporaryDirectory() as temp:
        subprocess.run(["dpkg-deb", "-x", deb, temp], check=True)
        installed = pathlib.Path(temp) / "opt/wivre-desktop/wivre-desktop"
        assert sha(installed) == binary["sha256"]
        check_entry(only(pathlib.Path(temp) / "usr/share/applications", "*.desktop").read_bytes())
    members = subprocess.check_output([tar, "-tf", rpm], text=True, env=env).splitlines()
    target = next(x for x in members if x.endswith("opt/wivre-desktop/wivre-desktop"))
    assert bytes_by_command([tar, "-xOf", rpm, target], env=env) == binary["sha256"]
    entry, = (x for x in members if "usr/share/applications/" in x and x.endswith(".desktop"))
    check_entry(subprocess.check_output([tar, "-xOf", rpm, entry], env=env))
    results["archiveDebRpmMatch"] = True


dict(windows=windows, macos=macos, linux=linux)[args.platform]()
print(json.dumps(results, indent=2))
