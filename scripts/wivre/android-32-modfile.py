"""Adapt Ent v0.14.6's build-time global-ID generator for 32-bit Android.

EntGQL imports this generator even in apps that only use its runtime. The
generator assigns 2**32-sized ranges, so it is not usable with a 32-bit int.
Keep it unavailable on those targets. The generated schema, database and ID
handling code are unchanged. Never edit the shared module cache.
"""
import json
import os
from pathlib import Path
import shutil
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
# Recent Go toolchains prohibit overlays inside GOMODCACHE. Use an
# isolated, disposable copy plus an alternate modfile on the hosted runner.
dest = temp / "ent"
if not dest.exists():
    shutil.copytree(module["Dir"], dest)
patched_file = dest / "entc/gen/globalid.go"
patched_file.chmod(0o600)
patched_file.write_text(patched)
modfile = temp / "wivre32.mod"
shutil.copyfile("go.mod", modfile)
shutil.copyfile("go.sum", modfile.with_suffix(".sum"))
subprocess.run(["go", "mod", "edit", "-modfile=" + str(modfile), "-replace=entgo.io/ent=" + str(dest)], check=True)
# gql_node.go is generated in the workspace, not GOMODCACHE. The quotient
# fits in int on either platform. Widen only the division, leaving the
# schema and the generated file on disk intact.
node = Path("internal/ent/gql_node.go").resolve()
expr = "int(id / (1<<32 - 1))"
body = node.read_text()
assert body.count(expr) == 1
patched_node = temp / node.name
patched_node.write_text(body.replace(expr, "int(int64(id) / (1<<32 - 1))"))
(temp / 'nodes.json').write_text(json.dumps({"Replace": {str(node): str(patched_node)}}))
print(modfile)
