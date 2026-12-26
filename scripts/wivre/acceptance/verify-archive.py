#!/usr/bin/env python3
"""Check archived names, file modes and file contents against a clean Git tree."""

import argparse
import hashlib
import json
import subprocess
import tarfile
from pathlib import Path, PurePosixPath

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("repository", type=Path)
parser.add_argument("archive", type=Path)
args = parser.parse_args()


def git(*flags):
    return subprocess.check_output(["git", "-C", str(args.repository), *flags])


assert not git("status", "--porcelain"), "dirty checkout"
revision = git("rev-parse", "HEAD").decode().strip()
algorithm = git("rev-parse", "--show-object-format").decode().strip()
entries = {}
for line in git("ls-tree", "-rz", "HEAD").strip(b"\0").split(b"\0"):
    props, name = line.split(b"\t", 1)
    mode, kind, oid = props.decode().split()
    assert kind == "blob"
    entries[name.decode()] = (mode, oid)
seen = set()
archive_root = args.repository.name + "/"
with tarfile.open(args.archive, "r:gz") as bundle:
    for item in bundle:
        path = PurePosixPath(item.name)
        assert not path.is_absolute() and ".." not in path.parts
        if item.isdir():
            continue
        assert item.name.startswith(archive_root)
        rel = item.name[len(archive_root) :]
        assert rel not in seen and rel in entries, rel
        assert (
            path.suffix.lower() not in {".key", ".pem", ".p12", ".pfx", ".jks", ".sqlite", ".db", ".keystore"}
            and path.name != ".env"
        ), rel
        mode, oid = entries[rel]
        if item.issym():
            assert mode == "120000"
            data = item.linkname.encode()
        else:
            assert item.isfile()
            assert mode == ("100755" if item.mode & 0o111 else "100644"), rel
            data = bundle.extractfile(item).read()
        digest = hashlib.new(algorithm, ("blob " + str(len(data)) + "\0").encode() + data).hexdigest()
        assert digest == oid, rel
        seen.add(rel)
    assert bundle.pax_headers.get("comment") == revision
assert seen == set(entries)
with args.archive.open("rb") as f:
    source_sum = hashlib.file_digest(f, "sha256").hexdigest()
print(
    json.dumps(
        {
            "revision": revision,
            "files": len(seen),
            "name": args.archive.name,
            "sha256": source_sum,
            "matchesGit": True,
        },
        indent=2,
    )
)
