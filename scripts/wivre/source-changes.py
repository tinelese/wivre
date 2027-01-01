#!/usr/bin/env python3
"""Reproduce the Wivre change register from pinned upstream metadata and the Git index."""
import argparse
import hashlib
import json
from collections import Counter
from pathlib import Path
import subprocess
import tempfile


BASELINE = "6a11623f8f9b77339b3a3f7154dc701bec9448fe"
TREE_SHA256 = "7c9df0da41c1daa40b7ca34cac9077da72e545428c71b686322eddfcf9ce55a6"
ROOT = Path(__file__).resolve().parents[2]
REGISTER = "docs/legal/MODIFICATIONS.tsv"
UPSTREAM = (ROOT / "NOTICE").read_text().splitlines()[0].lower()
EXCLUDED = (".agent/summary/", "scripts/codex-probes/")


def git(root, *args):
    return subprocess.check_output(["git", "-C", str(root), *args])


def read_tree(data, *, index):
    result = {}
    for line in data.removesuffix(b"\0").split(b"\0"):
        attributes, path = line.split(b"\t", 1)
        name = path.decode("utf-8")
        if name in result or any(c in name for c in "\t\r\n"):
            raise ValueError("The register needs unique, single-line UTF-8 paths without tabs")
        if index:
            mode, oid, stage = attributes.split()
            if stage != b"0":
                raise ValueError("Finish resolving index conflicts first")
        else:
            mode, kind, oid = attributes.split()
            if kind != b"blob":
                raise ValueError("Unexpected baseline entry type")
        if name.startswith(EXCLUDED):
            if index:
                raise ValueError("Remove private project notes and probes from the staged tree")
            continue
        result[name] = (mode, oid)
    return result


def destination(name):
    for before, after in (
        (f"cmd/{UPSTREAM}-desktop/", "cmd/wivre-desktop/"),
        (f"cmd/{UPSTREAM}/", "cmd/wivre/"),
    ):
        if name.startswith(before):
            return after + name[len(before):]
    return name


def generate(original, staged):
    names = {destination(name): name for name in original}
    if len(names) != len(original):
        raise ValueError("Overlapping paths in the baseline")
    lines = ["change\tUpstream source\tWivre source\n"]
    counts = Counter()
    for new in sorted(set(names) | set(staged) | {REGISTER}):
        old = names.get(new)
        if old is None:
            kind = "added"
        elif new not in staged:
            kind = "omitted"
        elif original[old] == staged[new]:
            if old == new:
                continue
            kind = "moved"
        else:
            kind = "edited" if old == new else "moved and edited"
        counts[kind] += 1
        source = (old or "-").replace(UPSTREAM, "<upstream>")
        lines.append(f"{kind}\t{source}\t{'-' if kind == 'omitted' else new}\n")
    return "".join(lines).encode(), counts


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument("--baseline", type=Path, help="Git repository containing the fixed upstream commit")
    source.add_argument("--tree-list", type=Path, help="Saved binary output of git ls-tree -rz --full-tree at that commit")
    parser.add_argument("--write", action="store_true", help="Regenerate the working copy. By default check the staged copy.")
    args = parser.parse_args()
    if args.baseline:
        raw = git(args.baseline, "ls-tree", "-rz", "--full-tree", BASELINE)
    else:
        raw = args.tree_list.read_bytes()
    if hashlib.sha256(raw).hexdigest() != TREE_SHA256:
        parser.error("Baseline file list, modes or object identifiers differ from the fixed source")
    original = read_tree(raw, index=False)
    staged = read_tree(git(ROOT, "ls-files", "--stage", "-z"), index=True)
    data, counts = generate(original, staged)
    dest = ROOT / REGISTER
    if args.write:
        if dest.is_symlink():
            parser.error("Refusing to replace a symlink")
        if not dest.exists() or dest.read_bytes() != data:
            if dest.exists() and dest.read_bytes() != git(ROOT, "show", ":" + REGISTER):
                parser.error("Save or stage local register edits before regenerating")
            with tempfile.TemporaryDirectory(dir=ROOT) as tmp:
                draft = Path(tmp) / dest.name
                draft.write_bytes(data)
                draft.replace(dest)
    elif REGISTER not in staged or git(ROOT, "show", ":" + REGISTER) != data:
        parser.error("Staged docs/legal/MODIFICATIONS.tsv is stale. Regenerate with --write and stage it.")
    print(json.dumps({
        "baseline": BASELINE, "treeSHA256": TREE_SHA256, "sourceFiles": len(original),
        "stagedFiles": len(staged), "changes": counts, "registerSHA256": hashlib.sha256(data).hexdigest(),
    }, indent=2, sort_keys=True))


if __name__ == "__main__":
    main()
