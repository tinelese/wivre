"""Build and exercise exactly what will be unpacked on the target OS in GitHub Actions."""

from pathlib import Path
import hashlib
import json
import os
import shutil
import socket
import stat
import subprocess
import sys
import tarfile
import tempfile
import zipfile


def command(*args):
    return subprocess.check_output(args, text=True).strip()


def check(*args):
    subprocess.run(args, check=True, timeout=1800)


def digest(file):
    h = hashlib.sha256()
    with file.open("rb") as f:
        for block in iter(lambda: f.read(1 << 20), b""):
            h.update(block)
    return h.hexdigest()


def restore_web(temp):
    bundle = temp / "web/console.tar"
    expected = (temp / "web/console.sha256").read_text().split()[0]
    assert digest(bundle) == expected
    with tarfile.open(bundle, "r") as items:
        for item in items:
            name = Path(item.name)
            assert not name.is_absolute() and ".." not in name.parts and not name.drive
            assert name.parts[:3] == ("internal", "server", "static") or item.name == "frontend/dist/assets/wivre-notices.json"
            if item.isdir():
                continue
            assert item.isfile()
            name.parent.mkdir(parents=True, exist_ok=True)
            with items.extractfile(item) as src, name.open("wb") as out:
                shutil.copyfileobj(src, out)
    assert any(Path("internal/server/static/dist").glob("index.html*"))
    return expected


def build(work, target, version, commit, console):
    ext = ".exe" if os.name == "nt" else ""
    date = command("git", "log", "-1", "--format=%cI")
    flags = f"-s -w -X github.com/tinelese/wivre/internal/build.Commit={commit} -X github.com/tinelese/wivre/internal/build.BuildTime={date}"
    check("go", "test", "-mod=readonly", "-tags=nomsgpack", "-count=1", "-timeout", "10m",
          "./cmd/wivre", "./cmd/wivre-plugin", "./internal/pkg/xfile", "./internal/release")
    for app in ("wivre", "wivre-plugin"):
        binary = work / (app + ext)
        check("go", "build", "-mod=readonly", "-buildvcs=true", "-trimpath", "-tags=nomsgpack",
              "-ldflags", flags, "-o", binary, "./cmd/" + app)
        if app == "wivre":
            deps = command("go", "version", "-m", binary)
            assert "github.com/wtj-0527/go-sse\tv0.0.0-20260811060543-0bb36b8ea0cd" in deps
        binary.chmod(0o755)
    files = ["LICENSE", "NOTICE", "docs/legal/MODIFICATIONS.md", "docs/legal/MODIFICATIONS.tsv", "docs/development/BUILDING.md",
             "frontend/NOTICE", "frontend/THIRD-PARTY-NOTICES.md", "llm/LICENSE", "llm/COPYING",
             "llm/bedrock/NOTICE", "config.example.yml"]
    if target.startswith("linux-"):
        files.append("scripts/wivre/storage-copy.py")
    for task in ("install", "upgrade", "start", "stop", "restart"):
        files.append(f"deploy/{task}.ps1" if ext else f"deploy/{task}.sh")
        if ext:
            files.append(f"deploy/{task}.bat")
    for file in files:
        dest = work / file
        dest.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(file, dest)
        if file.endswith(".sh"):
            dest.chmod(0o755)
    shutil.copyfile("frontend/dist/assets/wivre-notices.json", work / "frontend/wivre-notices.json")
    shutil.copytree("plugins/examples/quota-preset", work / "examples/quota-preset")
    meta = {"commit": commit, "built": date, "version": version, "platform": target,
            "console": console, "actions": os.environ["GITHUB_RUN_ID"]}
    (work / "BUILD.json").write_text(json.dumps(meta, indent=2) + "\n")
    for locale in ("en", "zh", "ja", "ko", "es", "zh-TW", "fr", "ru"):
        for page in ("index", "cli", "extensions", "publishing", "operations"):
            assert Path(f"docs/{locale}/{page}.md").is_file(), f"Missing {locale}/{page} guide"
    url = f"https://github.com/tinelese/wivre/blob/{commit}"
    run = ".\\wivre.exe" if ext else "./wivre"
    (work / "START.md").write_text(f"""# Wivre · {version}

Extract into a new directory. Keep the working directory private.
Back up an existing instance before starting a new version.

```text
{run} init
{run} config validate
{run} serve
```

Open the address printed in the terminal. The default is <http://127.0.0.1:8090/>. If port
8090 is busy, choose another port for this run or type `q` to cancel. Stop if another instance
is using the same database. In a second terminal in the same directory, run
`{run} doctor` with `--url URL` if you chose another port. Use Ctrl+C to stop. For subsequent
starts, run `{run} serve` from the original working directory. Keep `config.yml` and `wivre.db` together.

[Command reference]({url}/docs/en/cli.md) · [Extension guide]({url}/docs/en/extensions.md) · [Recovery]({url}/docs/operations/RECOVERY.md)

[English]({url}/docs/en/index.md) · [简体中文]({url}/docs/zh/index.md) · [日本語]({url}/docs/ja/index.md) · [한국어]({url}/docs/ko/index.md) · [Español]({url}/docs/es/index.md) · [繁體中文]({url}/docs/zh-TW/index.md) · [Français]({url}/docs/fr/index.md) · [Русский]({url}/docs/ru/index.md)
""", encoding="utf-8")
    return ext


def package(work, out, name, ext):
    files = sorted(f for f in work.rglob("*") if f.is_file())
    sums = {file.relative_to(work).as_posix(): digest(file) for file in files}
    checks = work / "SHA256SUMS"
    checks.write_bytes("".join(f"{value}  {key}\n" for key, value in sums.items()).encode())
    files.append(checks)
    if ext:
        archive = out / (name + ".zip")
        with zipfile.ZipFile(archive, "x", zipfile.ZIP_DEFLATED) as pack:
            for file in files:
                pack.write(file, file.relative_to(work))
    else:
        archive = out / (name + ".tar.gz")
        with tarfile.open(archive, "x:gz", compresslevel=6) as pack:
            for file in files:
                pack.add(file, arcname=file.relative_to(work))
    signature = digest(archive)
    (out / (archive.name + ".sha256")).write_bytes(f"{signature}  {archive.name}\n".encode())
    return archive, sums


def install_cycle(archive, test, ext):
    # No downloads or service installation on the runner. Verify hash failure,
    # exact archive selection, process scope and preservation of the existing profile.
    root = test / "profile with spaces"
    tools = test / "local bin"
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = str(sock.getsockname()[1])
    env = {**os.environ, "WIVRE_HOME": str(root), "WIVRE_BIN_DIR": str(tools),
           "WIVRE_ARTIFACT_DIR": str(archive.parent), "WIVRE_SERVER_PORT": port,
           "WIVRE_PLUGIN_MARKETS": "[]", "WIVRE_VERSION": Path("internal/build/VERSION").read_text().strip()}
    def invoke(name, expected=True):
        task = test / "deploy" / (name + (".ps1" if ext else ".sh"))
        cmd = ["powershell.exe", "-NoProfile", "-NonInteractive", "-File", task] if ext else ["bash", task]
        result = subprocess.run(cmd, env=env, cwd=test, check=False, timeout=100,
                                stderr=None if expected else subprocess.DEVNULL)
        assert (result.returncode == 0) == expected, f"Unexpected {name} exit {result.returncode}"
    manifest = archive.parent / "SHA256SUMS"
    try:
        manifest.write_bytes(("0" * 64 + "  " + archive.name + "\n").encode())
        invoke("install", False)
        assert not tools.exists() and not root.exists()
        shutil.copyfile(str(archive) + ".sha256", manifest)
        invoke("install")
        config = (root / "config.yml").read_bytes()
        for program in ("wivre", "wivre-plugin"):
            assert digest(test / (program + ext)) == digest(tools / (program + ext))
        invoke("install", False)
        invoke("start")
        try:
            pid = int((root / "wivre.pid").read_text())
            invoke("restart")
            assert pid != int((root / "wivre.pid").read_text())
            assert (root / "wivre.db").stat().st_size > 0
        finally:
            invoke("stop")
        assert not (root / "wivre.pid").exists()
        invoke("upgrade")
        assert (tools / ("wivre" + ext + ".previous")).is_file()
        assert (root / "config.yml").read_bytes() == config
        print("PASS checksums, CLI installation, managed start, restart, stop and upgrade")
    finally:
        manifest.unlink(missing_ok=True)


def exercise(archive, ext, sums, test):
    shutil.unpack_archive(str(archive), str(test))
    for file, expected in sums.items():
        assert digest(test / file) == expected
    binary = test / ("wivre" + ext)
    if not ext:
        assert binary.stat().st_mode & stat.S_IXUSR
    check(sys.executable, "-B", "scripts/wivre/acceptance/cli.py", binary)
    tool = test / ("wivre-plugin" + ext)
    example = test / "example"
    check(tool, "init", example, "example.smoke")
    check(tool, "validate", example)
    check(tool, "test", example)
    source = test / "examples/quota-preset"
    package_path = test / "example.wivplug"
    check(tool, "pack", source, package_path)
    check(tool, "verify", package_path, digest(package_path))
    keys = test / "publisher"
    check(tool, "keygen", keys)
    check(tool, "publish", test / "registry", "https://example.invalid/catalog",
          keys / "registry.key", package_path)
    assert (test / "registry/registry.pub").read_bytes() == (keys / "registry.pub").read_bytes()
    assert not (test / "registry/registry.key").exists()
    install_cycle(archive, test, ext)
    print("PASS", archive.name, digest(archive))


def main():
    assert os.environ["GITHUB_REPOSITORY"] == "tinelese/wivre"
    assert os.environ["RUNNER_ENVIRONMENT"] == "github-hosted"
    target = os.environ["TARGET"]
    assert target == command("go", "env", "GOOS") + "-" + command("go", "env", "GOARCH")
    revision = os.environ["GITHUB_SHA"]
    assert revision == command("git", "rev-parse", "HEAD")
    version = Path("internal/build/VERSION").read_text().strip()
    root = Path(os.environ["RUNNER_TEMP"])
    console = restore_web(root)
    out = root / "cli-out"
    out.mkdir()
    name = f"wivre-cli-{version.removeprefix('v')}-{target}"
    with tempfile.TemporaryDirectory(dir=root) as tmp:
        work = Path(tmp) / "kit"
        work.mkdir()
        ext = build(work, target, version, revision, console)
        archive, sums = package(work, out, name, ext)
        exercise(archive, ext, sums, Path(tmp) / "test")


if __name__ == "__main__":
    main()
