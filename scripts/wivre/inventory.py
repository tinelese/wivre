#!/usr/bin/env python3
"""Generate an offline inventory from final executables, Vite and Gradle outputs."""

import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
from xml.etree import ElementTree
from zipfile import BadZipFile, ZipFile

NOTICE = re.compile(r"^(?:licen[cs]e|notice|copying|copyright)(?:[.\-_ ].*)?$", re.I)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def write_json(file, value):
    file.write_text(json.dumps(value, ensure_ascii=False, indent=2, sort_keys=True) + "\n")


def go_escape(path):
    # Path encoding used by the Go module cache for uppercase letters.
    return re.sub("[A-Z]", lambda m: "!" + m[0].lower(), path)


def collect_go(paths, out, record):
    cache = Path(subprocess.check_output(["go", "env", "GOMODCACHE"], text=True).strip())
    modules = {}
    binaries = {}
    for path in paths:
        meta = json.loads(subprocess.check_output(["go", "version", "-m", "-json", str(path)]))
        settings = {
            s["Key"]: s["Value"]
            for s in meta.get("Settings", [])
            if s["Key"]
            in {
                "GOOS",
                "GOARCH",
                "CGO_ENABLED",
                "vcs.revision",
                "vcs.modified",
                "vcs.time",
                "-tags",
                "-buildmode",
            }
        }
        deps = []
        for spec in meta["Deps"]:
            actual = spec.get("Replace", spec)
            name = actual["Path"]
            version = actual.get("Version", "")
            if not version or name.startswith(("/", ".")):
                deps.append({"module": spec["Path"], "source": "local checkout"})
                continue
            key = name + "@" + version
            deps.append({"module": spec["Path"], "source": key})
            if key not in modules:
                directory = cache / go_escape(key)
                files = []
                if directory.is_dir():
                    for file in sorted(directory.iterdir()):
                        if file.is_file() and not file.is_symlink() and NOTICE.match(file.name):
                            files.append({"file": file.name, "text": record(file.read_bytes())})
                if not files and directory.is_dir():
                    for source in sorted(directory.glob("*.go")):
                        if source.is_symlink():
                            continue
                        with source.open("rb") as stream:
                            header = stream.read(8192).split(b"\npackage ", 1)[0].strip()
                        if len(header) < 8192 and b"Licensed under" in header and b"Copyright" in header:
                            files.append({"file": source.name + " header", "text": record(header + b"\n")})
                            break
                modules[key] = {"name": name, "version": version, "sum": actual.get("Sum"), "notices": files}
        binaries[path.name] = {
            "sha256": digest(path.read_bytes()),
            "go": meta["GoVersion"],
            "main": meta["Path"],
            "settings": settings,
            "dependencies": deps,
        }
    write_json(out / "go-binaries.json", binaries)
    write_json(out / "go-modules.json", modules)
    return modules


def collect_android(tree, out, record):
    cache = Path(os.environ.get("GRADLE_USER_HOME", Path.home() / ".gradle")) / "caches/modules-2/files-2.1"
    text = tree.read_text().split("releaseRuntimeClasspath - ", 1)[1].split("\n\n")[0]
    if "FAILED" in text:
        raise ValueError("unresolved Android dependencies")
    coordinates = set()
    for line in text.splitlines():
        if "(c)" in line:
            continue
        m = re.search(r"--- ([^:\s]+):([^:\s]+):([^\s]+)(?: -> ([^\s]+))?", line)
        if m:
            group, name, version, resolved = m.groups()
            coordinates.add((group, name, resolved or version))
    if not coordinates:
        raise ValueError("no Android release artifacts")
    results = {}
    for group, name, version in sorted(coordinates):
        labels, links, files = set(), set(), set()
        folder = cache / group / name / version
        for path in folder.glob("*/*"):
            if path.suffix == ".pom":
                pom = ElementTree.parse(path)
                declarations = pom.findall(".//{*}licenses/{*}license")
                parent = pom.find("{*}parent")
                if not declarations and parent is not None:
                    parts = [
                        parent.findtext("{*}" + attr) or "" for attr in ("groupId", "artifactId", "version")
                    ]
                    if all(re.fullmatch(r"[A-Za-z0-9_][A-Za-z0-9_.-]*", part) for part in parts):
                        for inherited in cache.joinpath(*parts).glob("*/*.pom"):
                            declarations.extend(
                                ElementTree.parse(inherited).findall(".//{*}licenses/{*}license")
                            )
                for license in declarations:
                    for key, values in [("name", labels), ("url", links)]:
                        value = license.findtext("{*}" + key)
                        if value:
                            values.add(value.strip())
            if path.suffix not in {".aar", ".jar"} or path.name.endswith(("-sources.jar", "-javadoc.jar")):
                continue
            try:
                with ZipFile(path) as archive:
                    for info in archive.infolist():
                        if info.is_dir() or info.file_size > 512_000:
                            continue
                        if NOTICE.match(Path(info.filename).name):
                            files.add(record(archive.read(info)))
            except BadZipFile as exc:
                raise ValueError("invalid dependency archive " + path.name) from exc
        results[":".join((group, name, version))] = {
            "names": sorted(labels),
            "terms": sorted(links),
            "notices": sorted(files),
        }
    write_json(out / "android-runtime.json", results)
    (out / "android-runtime.txt").write_text("releaseRuntimeClasspath - " + text.strip() + "\n")
    return results


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--web", type=Path, required=True)
    parser.add_argument("--android", type=Path)
    parser.add_argument("--records", type=Path)
    parser.add_argument("binary", type=Path, nargs="*")
    args = parser.parse_args()
    out = args.output
    out.mkdir(mode=0o755)
    texts = out / "texts"
    texts.mkdir()

    def record(content):
        filename = digest(content) + ".txt"
        (texts / filename).write_bytes(content)
        return "texts/" + filename

    if args.records:
        go, binaries = {}, {}
        for folder in ("linux", "portable", "mobile"):
            part = args.records / folder
            for path in (part / "texts").glob("*.txt"):
                if record(path.read_bytes()) != "texts/" + path.name:
                    raise ValueError("Mismatched notice")
            if folder == "mobile":
                continue
            for name, result in [("go-modules", go), ("go-binaries", binaries)]:
                for key, item in json.loads((part / (name + ".json")).read_text()).items():
                    if key in result and result[key] != item:
                        raise ValueError("Mismatched component " + key)
                    result[key] = item
        android = json.loads((args.records / "mobile/android-runtime.json").read_text())
        if len(binaries) != 6 or not go or not android:
            raise ValueError("Incomplete candidate inventory")
        write_json(out / "go-modules.json", go)
        write_json(out / "go-binaries.json", binaries)
        write_json(out / "android-runtime.json", android)
    else:
        if not args.binary or not args.android:
            parser.error("provide --records or --android and all Go binaries")
        go = collect_go(args.binary, out, record)
        android = collect_android(args.android, out, record)
    browser = json.loads(args.web.read_text())
    if not isinstance(browser, list) or not browser:
        raise ValueError("missing web bundle metadata")
    for package in browser:
        if package.get("text"):
            package["notice"] = record(package.pop("text").encode("utf-8"))
    write_json(out / "web-bundle.json", browser)
    review = {
        "goWithoutTopLevelText": [k for k, v in go.items() if not v["notices"]],
        "androidWithoutDeclaredTerms": [k for k, v in android.items() if not v["names"] and not v["terms"]],
        "webWithoutIdentifier": [p["name"] + "@" + p["version"] for p in browser if not p.get("identifier")],
        "webWithoutBundledText": [p["name"] + "@" + p["version"] for p in browser if not p.get("notice")],
    }
    write_json(out / "review.json", review)
    print("Go modules", len(go), "Android coordinates", len(android), "web entries", len(browser))
    print("Review counts", {k: len(v) for k, v in review.items()})


if __name__ == "__main__":
    main()
