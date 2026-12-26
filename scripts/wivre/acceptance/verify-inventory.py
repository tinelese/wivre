#!/usr/bin/env python3
"""Cross-link notices in a private review bundle. This is a file consistency check."""

import argparse
import csv
import hashlib
import json
import re
from pathlib import Path

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("inventory", type=Path)
parser.add_argument("licenses", type=Path)
parser.add_argument("out", type=Path)
args = parser.parse_args()


def read(name):
    return json.loads((args.inventory / (name + ".json")).read_text())


seen = set()


def confirm(path):
    file = args.inventory / path
    assert file.parent == args.inventory / "texts" and not file.is_symlink()
    assert hashlib.sha256(file.read_bytes()).hexdigest() == file.stem
    seen.add(path)
    return "inventory/" + path


go = read("go-modules")
binaries = read("go-binaries")
android = read("android-runtime")
web = read("web-bundle")
review = read("review")
supplement = (args.licenses / "frontend/THIRD-PARTY-NOTICES.md").read_text().splitlines()
headers = {}
for n, s in enumerate(supplement, 1):
    match = re.match(r"^## (\S+) (\S+)$", s)
    if match:
        name = match[1] + "@" + match[2]
        assert name not in headers
        headers[name] = n
assert not review["goWithoutTopLevelText"]
assert not review["androidWithoutDeclaredTerms"]
assert set(review["webWithoutBundledText"]) == set(headers)
assert set(review["webWithoutIdentifier"]) == {"khroma@2.1.0"}
rows = []
included = {k: [] for k in go}
for name, meta in binaries.items():
    for item in meta["dependencies"]:
        k = item["source"]
        if k == "local checkout":
            continue
        assert k in go, (k, name)
        included[k].append(name)
for name, module in sorted(go.items()):
    files = sorted({confirm(entry["text"]) for entry in module["notices"]})
    assert files and included[name]
    rows.append(("Go", name, ", ".join(sorted(set(included[name]))), "", ", ".join(files)))
for name, module in sorted(android.items()):
    notes = [confirm(p) for p in module["notices"]]
    terms = module["terms"]
    rows.append(
        ("Android", name, "releaseRuntimeClasspath", ", ".join(module["names"]), ", ".join(notes + terms))
    )
for module in web:
    name = module["name"] + "@" + module["version"]
    notice = module.get("notice")
    if notice:
        location = confirm(notice)
    else:
        assert name in headers
        location = "licenses/frontend/THIRD-PARTY-NOTICES.md#L" + str(headers[name])
        if name.startswith("@ai-sdk/provider-utils@"):
            assert (args.licenses / "LICENSE").exists()
            location += ", licenses/LICENSE"
    identifier = module.get("identifier")
    if not identifier:
        assert name == "khroma@2.1.0" and notice
        text = (args.inventory / notice).read_text()
        assert "Permission is hereby granted" in text
        identifier = "MIT (notice text)"
    rows.append(("Web", name, "embedded management", identifier, location))
with (args.out / "components.tsv").open("w", newline="") as f:
    writer = csv.writer(f, delimiter="\t", lineterminator="\n")
    writer.writerow(("ecosystem", "component", "referenced by", "declared terms", "notice or reference"))
    writer.writerows(rows)
report = {
    "goModules": len(go),
    "executables": len(binaries),
    "androidCoordinates": len(android),
    "webEntries": len(web),
    "noticeFilesVerified": len(seen),
    "supplementalWebEntries": headers,
    "identifierFromText": review["webWithoutIdentifier"],
}
(args.out / "component-review.json").write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n")
print(
    len(rows),
    "entries",
    len(binaries),
    "executable builds",
    len(seen),
    "verified notice files",
    len(headers),
    "supplemental entries",
)
