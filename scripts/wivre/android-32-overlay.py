"""Adapt Ent v0.14.6's build-time global-ID generator for 32-bit Android.

EntGQL imports this generator even in apps that only use its runtime. The
generator assigns 2**32-sized ranges, so it is not usable with a 32-bit int.
Keep it unavailable on those targets. The generated schema, database and ID
handling code are unchanged. Never edit the shared module cache.
"""
import json
import os
from pathlib import Path
import subprocess

assert os.environ["GOOS"] == "android" and os.environ["GOARCH"] in ("386", "arm")
module = json.loads(subprocess.check_output(["go", "mod", "download", "-json", "entgo.io/ent"]))
assert module["Version"] == "v0.14.6" and module["Sum"] in Path("go.sum").read_text()
source = Path(module["Dir"]) / "entc/gen/globalid.go"
temp = Path(os.environ["RUNNER_TEMP"]) / "wivre-ent32"
temp.mkdir(exist_ok=True)
patched = source.read_text()
for before, after in [
    ("// Range over all nodes and assign", 'if strconv.IntSize < 64 { return fmt.Errorf("global ID generation requires 64-bit int") }\n\t// Range over all nodes and assign'),
    ("v/(1<<32-1)", "int(int64(v)/(1<<32-1))"),
    ("s%(1<<32)", "int64(s)%(1<<32)"),
    ("s, t, 1<<32,", "s, t, int64(1<<32),"),
]:
    assert patched.count(before) == 1, "Review Ent generator changes before using the 32-bit overlay"
    patched = patched.replace(before, after)
dest = temp / source.name
dest.write_text(patched)
overlay = temp / "overlay.json"
overlay.write_text(json.dumps({"Replace": {str(source): str(dest)}}))
print(overlay)
