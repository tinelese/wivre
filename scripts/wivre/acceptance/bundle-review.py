#!/usr/bin/env python3
"""Collect a review kit from the successful jobs in this checkout."""

import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tarfile
from xml.etree import ElementTree as xml
from zipfile import ZipFile, ZIP_DEFLATED

from manual import copy_manual
from wivre_version import VERSION


def require(ok, message):
    if not ok:
        raise SystemExit(message)


def digest(file):
    with file.open("rb") as source:
        return hashlib.file_digest(source, "sha256").hexdigest()


def one(folder, pattern):
    matches = list(folder.glob(pattern))
    require(len(matches) == 1, f"Expected one {pattern} under {folder.name}")
    return matches[0]


def write_zip(target, base, files):
    items = {}
    with ZipFile(target, "x", compression=ZIP_DEFLATED, compresslevel=2) as out:
        for file in sorted(files):
            if file.is_symlink():
                raise ValueError(f"Unexpected symlink at {file}")
            if file.is_dir():
                continue
            name = file.relative_to(base).as_posix()
            require(file.is_file() and name not in items, f"Bad input {name}")
            out.write(file, name)
            items[name] = (digest(file), file.stat().st_mode & 0o111)
    with ZipFile(target) as check:
        require(
            items and sorted(check.namelist()) == sorted(items), "Incorrect ZIP members"
        )
        for name, (want, mode) in items.items():
            with check.open(name) as stream:
                require(
                    hashlib.file_digest(stream, "sha256").hexdigest() == want,
                    "Incorrect ZIP content",
                )
            require(
                (check.getinfo(name).external_attr >> 16) & 0o111 == mode,
                "Incorrect ZIP mode",
            )


def write_tar(target, base, files):
    items = {}
    with tarfile.open(target, "x:gz", compresslevel=2) as bundle:
        for file in sorted(files):
            require(not file.is_symlink(), f"Unexpected symlink at {file}")
            if file.is_dir():
                continue
            name = file.relative_to(base).as_posix()
            require(file.is_file() and name not in items, f"Bad input {name}")
            bundle.add(file, name, recursive=False)
            items[name] = (digest(file), file.stat().st_mode & 0o111)
    with tarfile.open(target, "r:gz") as check:
        require(
            items and sorted(check.getnames()) == sorted(items), "Incorrect tar members"
        )
        for part in check:
            want, mode = items[part.name]
            with check.extractfile(part) as stream:
                require(
                    hashlib.file_digest(stream, "sha256").hexdigest() == want,
                    "Incorrect tar content",
                )
            require(part.mode & 0o111 == mode, "Incorrect tar mode")


def copy(file, folder, name=None):
    require(
        not file.is_symlink() and file.is_file() and file.stat().st_size > 0,
        f"Missing {file}",
    )
    dest = folder / (name or file.name)
    require(not dest.exists(), f"Repeated artifact {dest.name}")
    dest.parent.mkdir(exist_ok=True, parents=True)
    shutil.copy2(file, dest)
    require(digest(dest) == digest(file), f"Copy differs for {file.name}")
    return dest


root = Path(sys.argv[1]).resolve()
commit = (root / "head").read_text().strip()
require(
    commit == os.environ["GITHUB_SHA"] and re.fullmatch("[0-9a-f]{40}", commit),
    "Wrong revision",
)
require(
    not subprocess.check_output(["git", "status", "--porcelain"]),
    "Commit generated files first",
)
version = VERSION
results = {}
for line in (root / "results.tsv").read_text().splitlines():
    label, status, seconds = line.split("\t")
    require(
        status == "0" and label not in results, f"Unsuccessful or repeated job {label}"
    )
    results[label] = int(seconds.removesuffix("s"))
required = {
    "source-check",
    "web-notices",
    "android-deps",
    "android-tests",
    "apk-layout-arm64-v8a", "apk-layout-x86_64", "apk-layout-armeabi-v7a", "apk-layout-x86",
    "apk-signature-arm64-v8a", "apk-signature-x86_64", "apk-signature-armeabi-v7a", "apk-signature-x86",
    "verify-linux",
    "verify-windows",
    "verify-macos",
    "desktop-install",
    "desktop-local",
    "desktop-remote",
    "cli",
    "mock-provider",
    "sample",
    "workspace",
    "browser",
    "accessibility",
    "route-proof",
    "browser-proof",
    "gallery",
    "plugin-unit",
    "pack-beta9",
    "sdk-bridge", "sdk-browser", "export-unit", "export-pack", "export-browser",
    "registry",
    "catalog-digests",
    "android-build",
    "sse-check",
    "inventory",
    "notice-index",
}
require(required <= results.keys(), "Missing steps " + repr(required - results.keys()))
tests = 0
for junit in (root / "android/tests").glob("TEST-*.xml"):
    suite = xml.parse(junit).getroot()
    require(
        int(suite.get("failures")) == 0 and int(suite.get("errors")) == 0,
        "Unsuccessful Android tests",
    )
    tests += int(suite.get("tests")) - int(suite.get("skipped", "0"))
require(tests > 0, "No Android test results")
android_report = json.loads((root / "logs/android-tests.log").read_text())
require(sum(android_report["unit"].values()) == tests, "Android unit summary differs from JUnit reports")

kit = root / "kit"
kit.mkdir()
info = root / "review"
info.mkdir()
copy_manual(info, commit)
for document in ["MODIFICATIONS.tsv", "scripts/wivre/storage-copy.py"]:
    copy(Path(document), info, document)
for item in sorted((root / "gallery").rglob("*")):
    if item.is_file():
        copy(item, info, item.relative_to(root))
metrics = json.loads((info / "gallery/evidence/browser.json").read_text())
require((info / "gallery/evidence/revision.txt").read_text().strip() == commit, "Gallery revision mismatch")
require(not metrics["errors"] and not metrics["automatedViolations"], "Review did not pass")
repo = "https://github.com/tinelese/wivre"
(info / "ACCEPTANCE.md").write_text(f"""# Wivre {version} · verification kit

[Manual](docs/index.md) · [Gallery](gallery/index.html) · [Commit]({repo}/commit/{commit}) · [Checks]({repo}/actions/runs/{os.environ["GITHUB_RUN_ID"]})

Extract the whole archive before opening the gallery. The interface tests used synthetic data and a local HTTPS provider. The included build completed {metrics["total"]} browser checks and {tests} Android unit tests. Review the [evidence](evidence/build.json) and licenses with the exact release. Back up before an upgrade. The beta has no production publisher signature.

## 评审包

对应[源码提交]({repo}/commit/{commit})与[构建记录]({repo}/actions/runs/{os.environ["GITHUB_RUN_ID"]})。将评审包完整解压，打开[界面图集](gallery/index.html)可离线查看中英文界面、桌面启动及远程实例确认。

## 安装前

Wivre {version} 会在首次启动时检查并升级 Wivre Beta23 和 Beta24 的本机历史。请先保留一致备份，按[恢复指南](RECOVERY.md)操作。升级后不要用旧程序打开新库。Wivre 不再打开 AxonHub 数据库。Android 调试包独立安装，发行包仍需正式签名。文档中的旧版链接用于历史对照，本包对应的版本、文件和摘要以本页与 evidence 目录为准。

## 已随本次构建验证

- Linux 安装、重装和卸载保留测试资料。实际打开本机桌面工作区和隔离的 HTTPS 子路径，核对实例标识与绑定地址。
- 浏览器完成 {metrics["total"]} 次检查，覆盖初次设置、市场、渠道预设、请求、故障恢复、统计和存储。见[场景清单](gallery/evidence/browser.json)与[路由对照](gallery/evidence/routes.tsv)。
- 自动无障碍检查覆盖 {metrics["axeViews"]} 个视图，报告 {metrics["automatedViolations"]} 项违规，{metrics["viewsNeedingReview"]} 个视图仍需人工复核。截图使用合成数据和回环服务。
- 签名插件目录、四个新版包与五个历史包均已核对。模拟供应商实测安装、启用、流式顺序、用量、升级与回退。渠道编辑后使用原凭据完成回环推理。配额扩展在设置和工具栏读取模拟供应商的余额，并识别零余额和失败状态。没有连接计费上游。
- Android 单元测试通过 {tests} 项，检查调试签名和未签名发行包对齐。Windows 对照安装程序和便携包，macOS 验证通用应用的两个架构。

## 复核与恢复

下载目录的 SHA256SUMS 包含各平台产物和本评审压缩包。详见[各项耗时与程序摘要](evidence/build.json)、[组件清单](evidence/components.tsv)和 licenses 目录。请用对应运行记录核对摘要。另行执行的设备、原生系统和迁移演练可从[工作流]({repo}/actions)查询。

此包为预览版本，未签署正式发行凭据。先在新目录试用。详见[恢复指南](RECOVERY.md)与[存储说明](STORAGE.md)。随附 scripts/wivre/storage-copy.py 仅用于已有一致备份的受控副本。请妥善保管原库、外部对象及私钥。
""", encoding="utf-8")
for notice in [
    "LICENSE",
    "NOTICE",
    "frontend/NOTICE",
    "frontend/THIRD-PARTY-NOTICES.md",
    "llm/COPYING",
    "llm/LICENSE",
    "llm/bedrock/NOTICE",
    "plugins/examples/notes/ui/assets/nanoid/LICENSE",
]:
    copy(Path(notice), info / "licenses", notice)
shutil.copytree(root / "inventory", info / "inventory")
for name in ["component-review.json", "components.tsv"]:
    copy(root / "evidence" / name, info / "evidence")
for name in ["source-check", "verify-linux", "verify-windows", "verify-macos"]:
    path = root / "logs" / (name + ".log")
    json.loads(path.read_text())
    copy(path, info / "evidence", name + ".json")
catalog = Path("internal/server/plugin/catalog")
copy(Path("scripts/wivre/acceptance/beta9-packages.sha256"), info / "evidence")
copy(Path("scripts/wivre/acceptance/catalog-revision.txt"), info / "evidence")
copy(Path("scripts/wivre/acceptance/catalog-files.sha256"), info / "evidence")
for name in ["registry.pub", "registry.json", "registry.json.sig"]:
    copy(catalog / name, info / "catalog")
for pkg in sorted((root / "packages").glob("*.axplugin")):
    require(digest(pkg) == digest(catalog / "legacy" / pkg.name), f"Changed package {pkg.name}")
    copy(pkg, info / "catalog/legacy")
for pkg in sorted(catalog.glob("*.wivplug")):
    copy(pkg, info / "catalog")
exporter = "wivre.axonhub-channels-1.0.0.axplugin"
copy(root / exporter, kit)
copy(root / exporter, info / "plugins/migration")
linux = root / "linux-amd64"
windows = root / "windows-amd64"
mac = root / "darwin-universal"
desktop = "wivre-desktop-" + version
for suffix in ["*.deb", "*.rpm", "*.tar.gz", "install.sh"]:
    copy(one(linux, suffix), kit)
copy(one(windows, "*setup*.exe"), kit)
# Tray images are embedded by Go. The PE contains its own application icon.
portable = kit / (desktop + "-windows-amd64-portable.zip")
write_zip(portable, windows, [windows / "Wivre.exe"])
with ZipFile(portable) as archive:
    require(archive.namelist() == ["Wivre.exe"], "Unexpected portable files")
write_zip(kit / (desktop + "-macos-universal.zip"), mac, (mac / "Wivre.app").rglob("*"))
write_tar(
    kit / ("wivre-" + version + "-linux-amd64.tar.gz"),
    root,
    [root / "wivre", root / "wivre-plugin"],
)
for abi in ["arm64-v8a", "x86_64", "armeabi-v7a", "x86"]:
    for build in ["debug", "release-unsigned"]:
        copy(
            root / "android" / ("wivre-" + abi + "-" + build + ".apk"),
            kit,
            f"wivre-{version}-{abi}-{build}.apk",
        )
provenance = {
    "source": commit,
    "registry": (info / "evidence/catalog-revision.txt").read_text().strip(),
    "run": os.environ["GITHUB_RUN_ID"],
    "androidUnitTestsPassed": tests,
    "checkSeconds": results,
    "sha256": {file.name: digest(file) for file in sorted(kit.iterdir())},
}
(info / "evidence/build.json").write_text(json.dumps(provenance, indent=2) + "\n")
write_zip(kit / ("wivre-review-" + version + ".zip"), info, info.rglob("*"))
sums = [digest(file) + "  " + file.name + "\n" for file in sorted(kit.iterdir())]
(kit / "SHA256SUMS").write_text("".join(sums))

# Publish platform and ABI slices as separate GitHub artifacts. Device and
# desktop checks then download only the files they exercise.
publish = root / "publish"
publish.mkdir()
groups = {
    "linux": sorted(
        file.name for file in kit.iterdir()
        if file.name == "install.sh"
        or file.suffix in (".deb", ".rpm")
        or file.name.endswith("-linux-amd64.tar.gz")
    ),
    "windows": sorted(
        file.name for file in kit.iterdir()
        if file.name.endswith(".exe")
        or file.name == desktop + "-windows-amd64-portable.zip"
    ),
    "macos": [desktop + "-macos-universal.zip"],
    "review": ["wivre-review-" + version + ".zip", exporter],
}
for abi in ["arm64-v8a", "x86_64", "armeabi-v7a", "x86"]:
    groups["android-" + abi] = [
        f"wivre-{version}-{abi}-debug.apk",
        f"wivre-{version}-{abi}-release-unsigned.apk",
    ]
for category, names in groups.items():
    require(names and len(names) == len(set(names)), "Empty or repeated " + category + " package")
    folder = publish / category
    folder.mkdir()
    records = []
    for name in names:
        source = kit / name
        copy(source, folder)
        records.append(digest(source) + "  " + name + "\n")
    if category.startswith("android-"):
        abi = category.removeprefix("android-")
        report = {"source": commit, "run": os.environ["GITHUB_RUN_ID"], "version": version,
                  "abi": abi, "unit": android_report["unit"], "packages": {}}
        for variant in ["debug", "release-unsigned"]:
            name = f"wivre-{version}-{abi}-{variant}.apk"
            metadata = android_report["abis"][abi][variant]
            require(metadata["apkBytes"] == (folder / name).stat().st_size, "Mismatched Android APK size")
            report["packages"][variant] = {**metadata, "sha256": provenance["sha256"][name]}
        evidence = folder / "android-evidence.json"
        evidence.write_text(json.dumps(report, indent=2) + "\n")
        records.append(digest(evidence) + "  " + evidence.name + "\n")
    manifest = folder / "SHA256SUMS"
    manifest.write_text("".join(records))
    for line in manifest.read_text().splitlines():
        checksum, name = line.split("  ", 1)
        require(digest(folder / name) == checksum, "Split package checksum mismatch")
    print("Prepared", category, "with", len(names), "packages")
print(len(sums), "assets prepared for review at", commit)
