"""Check the source guides and assemble the same reading set for offline kits."""

import argparse
from collections import Counter
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import struct
import subprocess
import tempfile
import tomllib
import zipfile
from urllib.parse import unquote, urlsplit

from wivre_version import VERSION

ROOT = Path(__file__).resolve().parents[3]
SAMPLES = ("quota-preset", "temperature-cap", "dsh-session-trace", "event-log", "notes",
           "toolbar-notes", "table-todos", "model-catalog-check", "star-history", "failover-guard")
EXAMPLES = Path("plugins/examples")
LOCALES = ("en", "zh", "ja", "ko", "es", "zh-TW", "fr", "ru")
CHAPTERS = ("index", "install", "cli", "deploy", "clients", "gateway", "operations",
            "extensions", "sdk", "quota", "publishing", "reference", "development")
TOP = ("README.md", "README.en-US.md", "README.ja-JP.md", "SECURITY.md", "BUILDING.md",
       "RECOVERY.md", "STORAGE.md", "CHANGELOG.md", "WIVRE-STATUS.md", "MODIFICATIONS.md",
       "android/README.md", "plugins/README.md", "deploy/VPS-LOOPBACK.md", "deploy/helm/README.md")
LINK = re.compile(r'(?:\]\(|(?:srcset|src|href)=")([^)"\s]+)')
FENCE = re.compile(r'^```([\w-]*)[ \t]*\n(.*?)^```[ \t]*$', re.M | re.S)
INLINE = re.compile(r'`([^`\n]+)`')
PROJECT = "https://github.com/tinelese/wivre"
H1 = re.compile(r"^# (.*)$", re.M)


def guides():
    return {path for lang in LOCALES for path in (Path("docs") / lang).rglob("*.md")} | {Path("docs/index.md")}


def check_links(pages):
    errors = []
    count = 0
    for doc in sorted(pages):
        source = FENCE.sub("", doc.read_text(encoding="utf-8"))
        for link in LINK.findall(source):
            parsed = urlsplit(link)
            if parsed.scheme:
                if (link.startswith(("https://github.com/looplj/axonhub/", PROJECT + "-recovery"))
                        or "hub.docker.com/r/looplj" in link):
                    errors.append(f"{doc} links to a previous distribution at {link}")
                continue
            path = (doc.parent / unquote(parsed.path)).resolve() if parsed.path else doc.resolve()
            if not path.is_relative_to(ROOT) or not path.exists():
                errors.append(f"{doc} missing {link}")
            elif parsed.fragment and path.suffix == ".md":
                anchors = {re.sub(r"[^\w -]", "", h.lower()).replace(" ", "-")
                           for h in re.findall(r"^#{1,6} (.*)$", path.read_text(encoding="utf-8"), re.M)}
                if unquote(parsed.fragment) not in anchors:
                    errors.append(f"{doc} missing anchor {link}")
            count += 1
    return count, errors


def verify_manual():
    assert Path.cwd() == ROOT
    pages = guides()
    _, errors = check_links(pages | {Path(p) for p in TOP} | set(EXAMPLES.glob("*/README.md"))
                            | {EXAMPLES / "README.md", Path("scripts/README.md"), Path("scripts/migration/MIGRATION_TEST.md")})
    primary = {}
    totals = Counter()
    for name in CHAPTERS:
        ref = None
        for lang in LOCALES:
            file = Path("docs") / lang / (name + ".md")
            body = file.read_text(encoding="utf-8")
            primary.setdefault(name, body)
            before = FENCE.sub("", body)
            examples = FENCE.findall(body)
            # Preserve URLs, command lines, syntax, field names and identifiers.
            # Inline references may move in the translated sentences.
            inline = Counter(INLINE.findall(before))
            titles = re.findall(r"^#{1,3} ", before, re.M)
            if len(H1.findall(before)) != 1 or any(x in before for x in ("§", "↵", "@@", "{{", "undefined.md", "```")):
                errors.append(f"{file} malformed prose or fence")
            for other in LOCALES:
                if other != lang and f"](../{other}/{name}.md)" not in before:
                    errors.append(f"{file} no same-page link for {other}")
            if ref is None:
                ref = (examples, inline, titles)
                for syntax, snippet in examples:
                    if syntax == "json":
                        json.loads(snippet)
                    elif syntax == "toml":
                        tomllib.loads(snippet)
                    elif syntax == "python":
                        compile(snippet, str(file), "exec")
                    elif syntax in ("sh", "bash"):
                        subprocess.run(["bash", "-n"], input=snippet, text=True, check=True)
                    totals[syntax] += 1
            if examples != ref[0]:
                errors.append(f"{file} changed code example")
            if inline != ref[1]:
                errors.append(f"{file} identifiers missing {ref[1]-inline} extra {inline-ref[1]}")
            if titles != ref[2]:
                errors.append(f"{file} heading hierarchy differs")
            if name == "install" and f"wivre-desktop-setup-{VERSION}-amd64.exe" not in body:
                errors.append(f"{file} outdated Windows installer")
            if name == "deploy" and f"ghcr.io/tinelese/wivre:{VERSION}" not in body:
                errors.append(f"{file} outdated GHCR image")

    if errors:
        raise ValueError("Guide verification failed\n" + "\n".join(errors))
    for topic in ("overview", "usage"):
        dims = []
        for theme in ("light", "dark"):
            data = Path(f"docs/assets/gateway-{topic}-{theme}.png").read_bytes()
            assert data.startswith(b"\x89PNG\r\n\x1a\n")
            dims.append(struct.unpack(">II", data[16:24]))
        assert dims[0] == dims[1] and dims[0][0] >= 1024
    for file in ["deploy/compose.yaml", "docker-compose.yml"]:
        text = Path(file).read_text()
        assert f"ghcr.io/tinelese/wivre:{VERSION}" in text and "WIVRE_PLUGIN_MARKETS" in text
    assert set(p.relative_to("docs/en") for p in Path("docs/en").rglob("*.md")) == set(
        p.relative_to("docs/zh") for p in Path("docs/zh").rglob("*.md"))
    print(f"Verified {len(LOCALES)*len(CHAPTERS)} guide pages and {len(pages)} manual files. Examples {dict(totals)}")
    return primary


def verify_examples(tool, primary):
    quota = json.loads(Path("plugins/examples/quota-preset/manifest.json").read_text())
    mapping, response = [json.loads(text) for lang, text in FENCE.findall(primary["quota"]) if lang == "json"]
    assert mapping == quota["providers"][0]["quota"]
    assert response == json.loads(Path("docs/beta26/quota-response.json").read_text())
    assert response["data"]["remaining"] == 71.25
    code = next(s for lang, s in FENCE.findall(primary["sdk"]) if lang == "js")
    assert code == Path("plugins/examples/temperature-cap/plugin.js").read_text()
    assert {p.parent.name for p in EXAMPLES.glob("*/manifest.json")} == set(SAMPLES)
    with tempfile.TemporaryDirectory() as temp:
        for name in SAMPLES:
            folder = EXAMPLES / name
            target = Path(temp) / (name + ".axplugin")
            subprocess.run([tool, "test", folder], check=True)
            subprocess.run([tool, "pack", folder, target], check=True)
            subprocess.run([tool, "verify", target, hashlib.sha256(target.read_bytes()).hexdigest()], check=True)
    with tempfile.TemporaryDirectory() as temp:
        body = Path(temp) / "work"
        body.mkdir()
        def run(*args):
            subprocess.run([tool, *args], cwd=body, check=True)
        run("init", "./sample", "example.provider")
        path = body / "sample/manifest.json"
        model = json.loads(path.read_text())
        documented = next(json.loads(s) for lang, s in FENCE.findall(primary["extensions"]) if lang == "json")
        assert documented == model, "wivre-plugin init output differs from the tutorial"
        run("validate", "./sample")
        run("test", "./sample")
        archives = []
        for version in ("1.0.0", "1.1.0"):
            if version != model["version"]:
                model["version"] = version
                model["providers"][0]["models"].append("example-model-2")
                path.write_text(json.dumps(model))
            name = f"./example.provider-{version}.axplugin"
            archives.append(name)
            run("pack", "./sample", name)
            run("verify", name, hashlib.sha256((body / name).read_bytes()).hexdigest())
        # The key is disposable and outside the distribution directory.
        run("keygen", "../catalog-keys")
        run("publish", "./release", "https://plugins.example.org/catalog", "../catalog-keys/registry.key", *archives)
        catalog = json.loads((body / "release/registry.json").read_text())
        assert len(catalog["plugins"]) == 1
        assert {v["version"] for v in catalog["plugins"][0]["versions"]} == {"1.0.0", "1.1.0"}
        assert not list((body / "release").rglob("*.key"))
    print("Two-version publishing exercise and quota mapping verified.")


def offline_files():
    pages = guides() | {Path(p) for p in TOP} | {EXAMPLES / "README.md"} | set(EXAMPLES.glob("*/README.md"))
    files = pages | set(Path("docs/assets").glob("gateway-*.png"))
    files.update(Path(p) for p in ("frontend/public/wivre-icon.png", "frontend/public/wivre-mark.png",
                                    "deploy/compose.yaml", "docker-compose.yml",
                                    "deploy/nginx.conf", "deploy/wivre-loopback.service", "config.example.yml",
                                    "LICENSE", "NOTICE", "llm/LICENSE", "llm/COPYING", "llm/bedrock/NOTICE",
                                    "frontend/NOTICE", "frontend/THIRD-PARTY-NOTICES.md"))
    files.update(Path("plugins/examples") / example / filename
                 for example, filename in (("quota-preset", "manifest.json"),
                                           ("temperature-cap", "manifest.json"), ("temperature-cap", "plugin.js")))
    files.update(p for p in Path("deploy/helm").rglob("*") if p.is_file())
    return pages, files


def copy_manual(dest, commit):
    """Keep the kit small. Pin links to source material not shipped in this kit."""
    assert re.fullmatch("[0-9a-f]{40}", commit)
    pages, files = offline_files()
    # Keep demo HTML and scripts out of the book's own browsing context.
    # Extracting the ZIP adds source resources next to the existing READMEs.
    with zipfile.ZipFile(dest / "examples.zip", "x") as samples:
        for name in SAMPLES:
            folder = EXAMPLES / name
            for file in sorted(folder.rglob("*")):
                if not file.is_file() or file in files:
                    continue
                assert not file.is_symlink() and (file.suffix in {".js", ".json", ".css", ".md", ".html", ".svg"}
                                                 or file.name == "LICENSE"), file
                samples.write(file, file.as_posix(), compress_type=zipfile.ZIP_DEFLATED)
    for item in sorted(files):
        target = dest / item
        target.parent.mkdir(parents=True, exist_ok=True)
        assert not target.exists() and not item.is_symlink() and item.is_file(), item
        if item not in pages:
            shutil.copyfile(item, target)
            continue

        def pin(match):
            value = match.group(1)
            parsed = urlsplit(value)
            if parsed.scheme or not parsed.path:
                return match[0]
            path = (item.parent / unquote(parsed.path)).resolve().relative_to(ROOT)
            if path in files:
                return match[0]
            # Use the local README for directory links whenever the book includes it.
            if path / "README.md" in files:
                url = parsed.path.rstrip("/") + "/README.md"
                if parsed.fragment:
                    url += "#" + parsed.fragment
                return match[0].replace(value, url)
            kind = "tree" if path.is_dir() else "blob"
            url = f"{PROJECT}/{kind}/{commit}/{path.as_posix()}"
            if parsed.fragment:
                url += "#" + parsed.fragment
            return match[0].replace(value, url)

        source = item.read_text(encoding="utf-8")
        parts = []
        offset = 0
        for match in FENCE.finditer(source):
            parts.extend([LINK.sub(pin, source[offset:match.start()]), match[0]])
            offset = match.end()
        parts.append(LINK.sub(pin, source[offset:]))
        target.write_text("".join(parts), encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--tool", type=Path, required=True)
    parser.add_argument("--stage", type=Path, required=True)
    args = parser.parse_args()
    assert os.environ.get("GITHUB_ACTIONS") == "true" and os.environ.get("GITHUB_REPOSITORY") == "tinelese/wivre"
    content = verify_manual()
    verify_examples(args.tool.resolve(), content)
    copy_manual(args.stage, os.environ["GITHUB_SHA"])
    # Rehearse the exact offline layout from the guide. Keep packaged source inert in the book.
    with tempfile.TemporaryDirectory() as temp:
        root = Path(temp)
        shutil.copytree(args.stage / EXAMPLES, root / EXAMPLES)
        with zipfile.ZipFile(args.stage / "examples.zip") as samples:
            samples.extractall(root)
        for name in SAMPLES:
            subprocess.run([args.tool.resolve(), "validate", root / EXAMPLES / name], check=True)
    (args.stage.parent / "chapters.json").write_text(json.dumps(
        {"locales": LOCALES, "chapters": CHAPTERS, "version": VERSION}))
