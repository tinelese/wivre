#!/usr/bin/env python3
"""Generate a download table using the exact asset names in a Wivre release.

Use --assets-file release.json for an offline preview. A live edit requires
--apply. The caller supplies --public-image only after an anonymous pull.
"""

import argparse
import json
from pathlib import Path
import re
import subprocess
import sys
from urllib.parse import quote

START = "<!-- wivre-downloads -->"
END = "<!-- /wivre-downloads -->"
LANGUAGES = (
    ("en", "English", "README.md"), ("zh", "简体中文", "docs/zh/README.md"),
    ("ja", "日本語", "docs/ja/README.md"), ("ko", "한국어", "docs/ko/README.md"),
    ("es", "Español", "docs/es/README.md"), ("zh-TW", "繁體中文", "docs/zh-TW/README.md"),
    ("fr", "Français", "docs/fr/README.md"), ("ru", "Русский", "docs/ru/README.md"),
)


def download_section(repo, tag, names, public_image=False, digest=None):
    version = tag.removeprefix("v")
    base = f"https://github.com/{repo}"
    source = base + "/blob/" + tag
    guide = source + "/docs/en"
    if not {"SHA256SUMS", "provenance.json"} <= set(names):
        raise ValueError("Missing SHA-256 list or provenance")
    names = set(names)
    linked = set()

    def link(title, name):
        if name not in names:
            return ""
        linked.add(name)
        return f"[{title}]({base}/releases/download/{tag}/{quote(name, safe='')})"

    def items(*links):
        return " · ".join(s for s in links if s)

    def row(platform, links):
        return f"| **{platform}** | {links} |" if links else ""

    # Earlier tags shipped translated chapters without all eight landing pages.
    beta = re.fullmatch(r"v1\.0\.0-beta(\d+)", tag)
    previous_layout = beta and int(beta[1]) < 31
    old_android = beta and int(beta[1]) <= 31
    android_variant = "debug" if old_android else "release"
    android_notice = ("Android uses a test certificate with a separate data profile for each beta. " if old_android else
                      "Signed Android releases use io.github.tinelese.wivre. Export your workspace from a previous debug beta before switching. ")
    release_docs = source if previous_layout else source + "/docs/releases"
    pages = []
    for lang, label, page in LANGUAGES:
        path = f"docs/{lang}/index.md" if previous_layout else page
        pages.append(f"[{label}]({source}/{path})")
    heading = " · ".join(pages)
    desktop = f"wivre-desktop-{version}"
    rows = [
        row("Windows x64", items(link("Installer", f"wivre-desktop-setup-{version}-amd64.exe"),
                                 link("Portable ZIP", f"{desktop}-windows-amd64-portable.zip"))),
        row("macOS", link("Universal · Apple silicon and Intel", f"{desktop}-macos-universal.zip")),
        row("Linux x64", items(
            *(link(name.split(".")[-1].upper(), name) for name in sorted(names)
              if name.startswith("wivre-desktop") and name.endswith((".deb", ".rpm"))),
            link("Tarball", f"{desktop}-linux-amd64.tar.gz"), link("Desktop installer script", "install.sh"))),
        row("Android · test APK" if old_android else "Android · signed release", items(*(link(abi, f"wivre-{version}-{abi}-{android_variant}.apk")
                                         for abi in ("arm64-v8a", "armeabi-v7a", "x86_64", "x86")))),
    ]
    for os, label in (("linux", "Linux"), ("darwin", "macOS"), ("windows", "Windows")):
        ext = "zip" if os == "windows" else "tar.gz"
        rows.append(row(f"CLI · {label}", items(*(link(cpu, f"wivre-cli-{version}-{os}-{arch}.{ext}")
                         for cpu, arch in (("x64", "amd64"), ("ARM64", "arm64"))))))
    rows.append(row("Docker · Linux", items(link("Compose", "compose.yaml"),
                *(link(f"Offline {cpu}", f"wivre-container-{version}-linux-{arch}.tar.gz")
                  for cpu, arch in (("x64", "amd64"), ("ARM64", "arm64"))))))
    extra = items(link("Offline manual", f"wivre-manual-{version}.zip"),
                  link("Review kit and notices", f"wivre-review-{version}.zip"),
                  link("Build record", "provenance.json"), link("SHA-256", "SHA256SUMS"))
    available = [entry for entry in rows if entry]
    if not available or not extra:
        raise ValueError("No matching Wivre packages and checksums")
    if linked != names:
        raise ValueError("Unlisted assets: " + ", ".join(sorted(names - linked)))
    body = [
        "**One gateway on desktop, mobile and the command line.** Run it locally or deploy it on a server. "
        f"[Guides]({source}/docs/index.md) · [What changed]({release_docs}/CHANGELOG.md) · "
        f"[Verification scope]({release_docs}/WIVRE-STATUS.md)",
        heading,
        "## Downloads",
        "| Platform | Package |\n|---|---|\n" + "\n".join(available),
        extra,
        "**Back up first.** Keep your previous program and a consistent copy of its data. "
        f"See [recovery]({guide}/operations.md) before opening an earlier Wivre database. "
        "Start with a Wivre database. Import channels from other gateways through the owner console.",
        "Desktop and CLI packages carry no production publisher signature. macOS is not notarized. "
        + android_notice + "Stop any older local gateway first. Verify each download against `SHA256SUMS`.",
        "## Start a gateway",
        f"Extract the [CLI]({guide}/cli.md) for your platform. With `wivre` on `PATH` in a new, private directory, run",
        "```sh\nwivre init\nwivre config validate\nwivre serve\n```",
        "Open the printed address (default <http://127.0.0.1:8090/>) to create the owner. Add a channel. In a second terminal, "
        "set `WIVRE_API_KEY` to a project key. Run `wivre models`, replace `MODEL_ID` in "
        "`wivre ask --model MODEL_ID` and inspect `wivre usage --json`. A prompt may incur charges. "
        f"[Connect a client]({guide}/clients.md) · [Develop an extension]({guide}/extensions.md)",
    ]
    if beta and int(beta[1]) >= 31:
        body.append("If the default port is busy, enter a free port for this launch or type `q` to cancel. "
                    "Pass the new address with `--url` or `WIVRE_URL`. Avoid opening the same database twice.")
    if "compose.yaml" in linked:
        image = "ghcr.io/" + repo.lower()
        offline = any(name.startswith("wivre-container-") for name in linked)
        if public_image:
            body.append(f"**Docker** · `{image}:{version}` supports Linux on x64 and ARM64. "
                        f"Save [compose.yaml]({base}/releases/download/{tag}/compose.yaml) in its own directory "
                        f"and run `docker compose up -d --wait` there. [Deployment guide]({guide}/deploy.md)")
        if offline:
            note = "For an offline install, download `compose.yaml` and the archive for the Docker host. "
            if not public_image:
                note = "The GHCR package is awaiting public access. " + note
            body.append(note + "Replace `ARCH` with `amd64` or `arm64`.\n\n"
                        f"```sh\ndocker load -i wivre-container-{version}-linux-ARCH.tar.gz\n"
                        "docker compose up -d --pull never --wait\n```")
        if digest:
            body.append(f"Multi-platform index · `{image}@{digest}`")
    if "-beta" in tag:
        body.append("Choose **Settings → Version & updates → Include beta releases** for previews. "
                    "On an earlier build, use the download table above if the update feed is unavailable.")
        if beta and int(beta[1]) >= 31:
            body.append("**Windows** · Install this release manually when upgrading from Beta 30 or earlier. "
                        "Keep the program in a writable folder with its `data` directory. "
                        "For later releases, choose **Update Wivre** locally, back up your data and select "
                        f"**Install and restart**. [Windows data and recovery]({guide}/operations.md)")
    return "\n\n".join(body)


def splice(body, section):
    block = f"{START}\n{section}\n{END}"
    if START in body or END in body:
        if body.count(START) != 1 or body.count(END) != 1 or body.index(START) > body.index(END):
            raise ValueError("Ambiguous release notes markers")
        left, tail = body.split(START)
        return (left + block + tail.split(END)[1]).strip() + "\n"
    return (block + "\n\n" + body).strip() + "\n"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--tag", required=True)
    parser.add_argument("--repo", default="tinelese/wivre")
    parser.add_argument("--assets-file", type=Path)
    parser.add_argument("--public-image", action="store_true")
    parser.add_argument("--digest")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--print", action="store_true")
    mode.add_argument("--apply", action="store_true")
    args = parser.parse_args()
    if not re.fullmatch(r"[\w.-]+/[\w.-]+", args.repo) or not re.fullmatch(r"v\d+\.\d+\.\d+(?:-beta\d+)?", args.tag):
        parser.error("Expected owner/name and a Wivre release tag")
    if args.digest and not re.fullmatch("sha256:[a-f0-9]{64}", args.digest):
        parser.error("Invalid index digest")
    if args.public_image and not args.digest:
        parser.error("Supply the digest of the verified public index")
    if args.assets_file:
        if args.apply:
            parser.error("--assets-file is for preview only")
        data = json.loads(args.assets_file.read_text(encoding="utf-8"))
    else:
        data = json.loads(subprocess.check_output(
            ["gh", "release", "view", args.tag, "--repo", args.repo, "--json", "body,assets,tagName"]))
    if isinstance(data, list):
        data = {"assets": data}
    if data.get("tagName", data.get("tag_name", args.tag)) != args.tag:
        parser.error("Release tag mismatch")
    names = [asset["name"] for asset in data["assets"]]
    if len(set(names)) != len(names):
        parser.error("Duplicate asset names")
    section = download_section(args.repo, args.tag, names, args.public_image, args.digest)
    notes = splice(data.get("body") or "", section)
    if args.apply:
        subprocess.run(["gh", "release", "edit", args.tag, "--repo", args.repo, "--notes-file", "-"],
                       input=notes.encode(), check=True)
    else:
        sys.stdout.buffer.write(notes.encode())


if __name__ == "__main__":
    main()
