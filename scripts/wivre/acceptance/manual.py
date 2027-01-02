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

from deployment_version import IMAGE_VERSION
from wivre_version import VERSION

# Downloads point to the public version while the offline manual follows the candidate.
PUBLISHED_BETA = int(IMAGE_VERSION.split("beta")[-1])

ROOT = Path(__file__).resolve().parents[3]
SAMPLES = ("quota-preset", "temperature-cap", "dsh-session-trace", "event-log", "notes",
           "toolbar-notes", "table-todos", "model-catalog-check", "star-history", "failover-guard")
EXAMPLES = Path("plugins/examples")
READMES = {"en": "README.md",
           **{lang: f"docs/{lang}/README.md" for lang in ("zh", "ja", "ko", "es", "zh-TW", "fr", "ru")}}
LOCALES = tuple(READMES)
SHOWCASE = ("overview", "channels", "usage")
CHANNEL_IMAGES = ("zh-editor-providers-1320", "zh-editor-providers-390", "channel-tool-observations",
                  "probe-concurrency", "probe-prices", "probe-plaza-disabled", "channel-tools-320",
                  "zh-editor-directory-1320", "zh-editor-directory-390", "zh-editor-gateway",
                  "channel-import", "channel-transfer", "channel-routing-1440", "channel-routing-320",
                  "channel-first-1440", "channel-first-320", "editor-flow-checks", "editor-flow-models",
                  "editor-flow-routing", "probe-charge", "price-groups-ambiguous", "probe-concurrency-320", "probe-charge-320")
CHAPTERS = ("index", "install", "cli", "deploy", "clients", "gateway", "operations",
            "extensions", "sdk", "quota", "publishing", "reference", "development")
TOP = (*READMES.values(), ".github/SECURITY.md", "docs/development/BUILDING.md",
       "docs/operations/RECOVERY.md", "docs/operations/STORAGE.md", "docs/releases/CHANGELOG.md",
       "docs/releases/WIVRE-STATUS.md", "docs/legal/MODIFICATIONS.md",
       "android/README.md", "plugins/README.md", "deploy/VPS-LOOPBACK.md", "deploy/helm/README.md")
LINK = re.compile(r'(?:\]\(|(?:srcset|src|href)=")([^)"\s]+)')
FENCE = re.compile(r'^```([\w-]*)[ \t]*\n(.*?)^```[ \t]*$', re.M | re.S)
INLINE = re.compile(r'`([^`\n]+)`')
PROJECT = "https://github.com/tinelese/wivre"
H1 = re.compile(r"^# (.*)$", re.M)



def readme_assets():
    for name in CHANNEL_IMAGES:
        yield Path(f"docs/assets/{name}.png")
    for lang in LOCALES:
        for topic in SHOWCASE:
            for theme in ("light", "dark"):
                yield Path(f"docs/assets/showcase-{lang}-{topic}-{theme}.png")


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
                if (link.startswith(PROJECT + "-recovery")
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


def verify_readmes(primary):
    """Keep every landing page complete, including the warnings next to each action."""
    assert {p.name for p in Path(".").glob("*.md")} == {"AGENTS.md", "README.md"}
    assert READMES["en"] == "README.md"
    # Review terms in context. Punctuation and word order vary across translations.
    # Each row covers signature, debug build, backup and prompt billing.
    terms = {
        "en": ("signature", "debug", "back up", "charges"),
        "zh": ("签名", "调试", "备份", "费用"),
        "ja": ("署名", "デバッグ", "バックアップ", "料金"),
        "ko": ("서명", "디버그", "백업", "요금"),
        "es": ("firma", "depuración", "copia de seguridad", "cargos"),
        "zh-TW": ("簽章", "偵錯", "備份", "費用"),
        "fr": ("signature", "débogage", "sauvegardez", "facturés"),
        "ru": ("подписаны", "отладочную", "резервную копию", "плата"),
    }
    examples = FENCE.findall(Path(READMES["en"]).read_text(encoding="utf-8"))
    assert len(examples) == 1 and examples[0][1].startswith("docker compose up -d --wait\n")
    assert examples[0] in FENCE.findall(primary["deploy"]), "README.md differs from the Compose instructions"
    tag = f"v{IMAGE_VERSION}"
    download = f"{PROJECT}/releases/download/{tag}/"
    packages = {"compose.yaml", f"wivre-manual-{IMAGE_VERSION}.zip",
                f"wivre-desktop-setup-{IMAGE_VERSION}-amd64.exe",
                f"wivre-desktop-{IMAGE_VERSION}-macos-universal.zip",
                f"wivre-desktop-{IMAGE_VERSION}-linux-amd64.tar.gz"}
    captions = set()
    for lang, name in READMES.items():
        path = Path(name)
        body = path.read_text(encoding="utf-8")
        prose = FENCE.sub("", body)
        assert FENCE.findall(body) == examples and "```" not in prose, name
        assert body.startswith('<h1 align="center"><img ') and prose.count(" Wivre</h1>") == 1, name
        assert len(body.splitlines()) <= 60 and not re.search(r"^\|", prose, re.M), name
        assert len(re.findall(r"^## ", prose, re.M)) == 3 and prose.count("<picture>") == 1, name
        assert all(word in prose for word in ("OpenAI", "Anthropic", "Gemini", "Docker Compose", "macOS",
                   "Android", "Windows", "Linux", "CLI", f"Beta {PUBLISHED_BETA}", "`http://127.0.0.1:8090/v1`")), name
        assert "/releases/latest" not in prose and "render.com/deploy" not in prose, name
        links = LINK.findall(prose)
        assert {url for url in links if "/releases/download/" in url} == {download + file for file in packages}, name
        assert links.count(f"{PROJECT}/releases/tag/{tag}") == 2, name
        assert "http://127.0.0.1:8090/" in links, name

        def relative(target):
            return os.path.relpath(target, path.parent)

        for target in ("frontend/public/wivre-mark.png", ".github/SECURITY.md", "docs/releases/CHANGELOG.md",
                       "docs/legal/MODIFICATIONS.md", "NOTICE", "LICENSE"):
            assert relative(target) in links, f"{name} missing {target}"
        for guide in ("index", "cli", "install", "operations", "deploy", "clients", "gateway", "development"):
            assert relative(f"docs/{lang}/{guide}.md") in links, f"{name} missing {guide}"
        catalog = PROJECT + "-plugins"
        translation = "zh" if lang == "zh-TW" else lang
        if lang != "en":
            catalog += "/blob/main/" + READMES[translation]
        picker = re.search(r'<p align="center" class="languages">(.*?)</p>', prose, re.S)
        assert picker and LINK.findall(picker[1]) == [relative(dest) for dest in READMES.values()], name
        code = "zh-CN" if lang == "zh" else lang
        assert f'href="{relative(name)}" lang="{code}" aria-current="true"' in picker[1], name
        issue = next(Path(".github/ISSUE_TEMPLATE").glob(f"??-{translation}*.yml"))
        actions = re.search(r'<p align="center" class="actions">(.*?)</p>', prose)
        assert actions and LINK.findall(actions[1]) == [
            f"{PROJECT}/releases/tag/{tag}", relative(f"docs/{lang}/index.md"), catalog,
            f"{PROJECT}/issues/new?template={issue.name}"], name
        # The Traditional Chinese guide quotes the Simplified Chinese controls.
        chinese = lang in ("zh", "zh-TW")
        locale = Path("frontend/src/locales") / ("zh-CN" if chinese else lang)
        controls = json.loads((locale / "wivre.json").read_text(encoding="utf-8"))
        labels = [controls["wivre." + key] for key in ("upstream", "connect", "requests", "gatewayUsage")]
        labels.append(json.loads((locale / "apikeys.json").read_text(encoding="utf-8"))["apikeys.title"])
        for label in labels:
            literal = f"「{label}」" if chinese else f"**{label}**"
            assert literal in prose, f"{name} missing UI label {literal}"
        notices = re.findall(r"^> (.+)$", prose, re.M)
        assert len(notices) == 1 and "SHA256SUMS" in notices[0], name
        signature, debug, backup, billing = terms[lang]
        assert all(term in notices[0].lower() for term in (signature, debug, backup)), name
        steps = re.findall(r"^(\d+)\. (.+)$", prose, re.M)
        assert [n for n, _ in steps] == ["1", "2", "3"] and billing in steps[2][1].lower(), name
        base = relative(f"docs/assets/showcase-{lang}-overview")
        alt = re.search(r'<img src="' + re.escape(base) + r'-light\.png" alt="([^"]+)"', prose)
        assert alt and alt[1].strip() and alt[1] not in captions, f"{name} missing or duplicated overview description"
        captions.add(alt[1])
        assert f'media="(prefers-color-scheme: dark)" srcset="{base}-dark.png"' in prose, name
    print(f"Verified {len(READMES)} localized homepages with pinned downloads and upgrade notices.")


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
            if not body.startswith(f"**[Wivre]({os.path.relpath(READMES[lang], file.parent)})**"):
                errors.append(f"{file} missing local homepage")
            if name == "gateway":
                for image in CHANNEL_IMAGES:
                    if f"../assets/{image}.png" not in body:
                        errors.append(f"{file} missing channel workflow screenshot: {image}")
                for topic in ("channels", "usage"):
                    for theme in ("light", "dark"):
                        if f"../assets/showcase-{lang}-{topic}-{theme}.png" not in body:
                            errors.append(f"{file} missing {topic} {theme} screenshot")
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
            if name == "install" and f"wivre-desktop-setup-{IMAGE_VERSION}-amd64.exe" not in body:
                errors.append(f"{file} outdated Windows installer")
            if name == "deploy" and f"ghcr.io/tinelese/wivre:{IMAGE_VERSION}" not in body:
                errors.append(f"{file} outdated GHCR image")

    if errors:
        raise ValueError("Guide verification failed\n" + "\n".join(errors))
    verify_readmes(primary)
    images = [f"showcase-{lang}-{topic}" for lang in LOCALES for topic in SHOWCASE]
    for image in images:
        dims = []
        fingerprints = set()
        for theme in ("light", "dark"):
            data = Path(f"docs/assets/{image}-{theme}.png").read_bytes()
            assert data.startswith(b"\x89PNG\r\n\x1a\n"), image
            dims.append(struct.unpack(">II", data[16:24]))
            fingerprints.add(hashlib.sha256(data).digest())
        assert dims[0] == dims[1] and dims[0][0] >= 1024, f"{image} dimensions {dims}"
        assert len(fingerprints) == 2, f"{image} repeats the same image in both themes"
    for file in ["deploy/compose.yaml", "docker-compose.yml"]:
        text = Path(file).read_text()
        assert f"ghcr.io/tinelese/wivre:{IMAGE_VERSION}" in text and "WIVRE_PLUGIN_MARKETS" in text
    assert set(p.relative_to("docs/en") for p in Path("docs/en").rglob("*.md")) == set(
        p.relative_to("docs/zh") for p in Path("docs/zh").rglob("*.md") if p != Path(READMES["zh"]))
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
            target = Path(temp) / (name + ".wivplug")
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
            name = f"./example.provider-{version}.wivplug"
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
    files = pages | set(readme_assets()) | {Path("frontend/tests/fixtures/example.wivchannels"),
                                           Path("internal/server/plugin/uisdk/bridge.d.ts")}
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
        if item.as_posix() in READMES.values():
            source = source.replace(f"{PROJECT}/releases/download/v{IMAGE_VERSION}/compose.yaml",
                                    os.path.relpath("deploy/compose.yaml", item.parent))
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
        {"locales": LOCALES, "chapters": CHAPTERS, "version": VERSION, "readmes": READMES}))
