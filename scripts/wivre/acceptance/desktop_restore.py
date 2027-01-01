"""Exercise two owner-built desktop packages in disposable, separate user profiles."""
from contextlib import closing
import filecmp
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import sqlite3
import subprocess
import sys
import tarfile
from urllib.parse import unquote
import zipfile

from fetch_candidate import digest, require


def profile(home):
    locations = {
        "win32": home / "Roaming" / "Wivre",
        "darwin": home / "Library" / "Application Support" / "Wivre",
        "linux": home / ".config" / "wivre-desktop",
    }
    return locations[sys.platform]


def stream_digest(src):
    h = hashlib.sha256()
    for data in iter(lambda: src.read(1024 * 1024), b""):
        h.update(data)
    return h.hexdigest()


def windows_portable_data(kit):
    if sys.platform != "win32":
        return False
    version = json.loads((kit / "candidate.json").read_text())["version"]
    beta = re.fullmatch(r"1[.]0[.]0-beta([0-9]+)", version)
    return not beta or int(beta[1]) >= 31


def windows_install(kit, directory):
    setup = next(kit.glob("*.exe"))
    # NSIS needs the destination as its final, unquoted argument.
    cmd = subprocess.list2cmdline([str(setup), "/S"]) + " /D=" + str(directory)
    subprocess.run(cmd, check=True, timeout=150)
    require((directory / "Uninstall.exe").is_file(), "Missing NSIS uninstaller")
    app = directory / "Wivre.exe"
    with zipfile.ZipFile(next(kit.glob("*portable.zip"))) as z:
        # Older kits also contain sidecar icons.
        with z.open("Wivre.exe") as src:
            require(digest(app) == stream_digest(src), "Installed file differs from portable package")
    return app


def install(kit, apps, home, label):
    if sys.platform == "win32":
        app = windows_install(kit, apps / "Wivre")
    elif sys.platform == "darwin":
        incoming = apps / label
        incoming.mkdir()
        archive = next(kit.glob("*universal.zip"))
        subprocess.run(["ditto", "-x", "-k", str(archive), str(incoming)], check=True, timeout=130)
        bundle = apps / "Wivre.app"
        if bundle.exists():
            bundle.rename(apps / "Previous.app")
        (incoming / bundle.name).rename(bundle)
        app = bundle / "Contents" / "MacOS" / "Wivre"
        subprocess.run(["plutil", "-lint", str(bundle / "Contents" / "Info.plist")], check=True)
        subprocess.run(["lipo", str(app), "-verify_arch", "arm64", "x86_64"], check=True)
    else:
        require(os.getuid() != 0 and os.environ.get("DISPLAY"), "Use an unprivileged virtual display")
        package = next(kit.glob("*linux-amd64.tar.gz"))
        env = {"HOME": str(home), "PATH": os.environ["PATH"], "XDG_DATA_HOME": str(home / ".local/share")}
        subprocess.run(["sh", str(kit / "install.sh"), str(package)], cwd=home, env=env, check=True, timeout=130)
        app = home / ".local" / "wivre-desktop.app" / "wivre-desktop"
        require((home / ".local/share/applications/wivre-desktop.desktop").is_file(), "Missing desktop entry")
        with tarfile.open(package, "r:gz") as tar, tar.extractfile("wivre-desktop") as src:
            require(digest(app) == stream_digest(src), "Linux installation differs from the archive")
    require(app.is_file() and os.access(app, os.X_OK), "Desktop executable missing")
    return app


def config_paths(data):
    lines = (data / "config.yml").read_text(encoding="utf-8").splitlines()
    dsn, = [json.loads(line.split(": ", 1)[1]) for line in lines if line.startswith("  dsn: ")]
    log, = [json.loads(line.split(": ", 1)[1]) for line in lines if line.startswith("    path: ")]
    database = dsn.partition("?")[0]
    if sys.platform == "win32":
        database = unquote(database)
    require(database == "file:" + (data / "wivre.db").as_posix(), "Wrong database location")
    require(Path(log) == data / "logs" / "wivre.log", "Wrong log location")


def connection(data):
    # Refuse to create a database accidentally if the application used another directory.
    uri = (data / "wivre.db").resolve().as_uri()
    return closing(sqlite3.connect(uri + "?mode=rw", uri=True, timeout=15))


def fixture(data, expected, new_value=None):
    # Only the generated project of this disposable local gateway is touched.
    with connection(data) as db:
        require(db.execute("pragma quick_check").fetchall() == [("ok",)], "Profile integrity check failed")
        row = db.execute("select id, description from projects order by id limit 1").fetchone()
        require(row is not None, "No bootstrap project")
        if expected is not None:
            require(row[1] == expected, "Unexpected project description")
        if new_value is not None:
            with db:
                db.execute("update projects set description=? where id=?", (new_value, row[0]))
            require(db.execute("pragma wal_checkpoint(truncate)").fetchone()[0] == 0, "Fixture still in use")


def backup(data, snapshot):
    snapshot.mkdir(mode=0o700)
    for name in ("owner.secret", "config.yml"):
        shutil.copy2(data / name, snapshot / name)
    with connection(data) as db, closing(sqlite3.connect(snapshot / "wivre.db")) as target:
        db.backup(target)
    (snapshot / "wivre.db").chmod(0o600)


def fingerprint(paths):
    # File digests stay in memory. Never include workspace contents in evidence.
    return {path: digest(path) for path in paths}


def rehearse(temp, kit, previous, report, passed, launch, show_launcher):
    root = temp / "wivre-profile-recovery"
    root.mkdir(mode=0o700)
    home = root / "Original user"
    restored_home = root / "Recovered user"
    apps = root / "Applications"
    snapshot = root / "Consistent backup"
    for path in (home, restored_home, apps):
        path.mkdir(mode=0o700)
    portable = windows_portable_data(kit)
    was_portable = windows_portable_data(previous or kit)
    require(portable or not was_portable, "Cannot roll back to a shared Windows profile")
    app = install(previous or kit, apps, home, "First")
    original = app.parent / "data" if was_portable else profile(home)
    restored = restored_home / "Selected workspace" if portable else profile(restored_home)
    require(not original.exists() and not restored.exists(), "Only use disposable empty profiles")
    initial_hash = digest(app)
    identity = launch(app, home, original)
    config_paths(original)
    fixture(original, None, "Before update")
    backup(original, snapshot)
    snapshot_hash = digest(snapshot / "wivre.db")
    passed("Created a local gateway, set a synthetic project description and made a consistent SQLite backup")
    legacy_files = {}
    markers = {}
    if portable and not was_portable:
        # Both legacy roots belong to the temporary user. Seed recognizable
        # markers after the old executable exits, never in the runner profile.
        browser = home / "Local" / "Wivre" / "WebView2"
        require(browser.is_dir(), "The old browser profile was not isolated")
        bookmark = {"address": "https://migration.invalid/", "instanceId": "7b4f98fe-9a3b-4b5f-9de7-e7e6534d12af"}
        markers = {
            original / "gateways.json": ("gateways.json", json.dumps([bookmark])),
            browser / "wivre-migration-check": ("cache/WebView2/wivre-migration-check", "old browser"),
        }
        for path, (_, body) in markers.items():
            with path.open("x", encoding="utf-8") as output:
                output.write(body)
        legacy_files = fingerprint([*markers, *(original / name for name in ("config.yml", "owner.secret", "wivre.db"))])
        require(not (app.parent / "data").exists(), "The old package unexpectedly used the new profile")
    protected = fingerprint(original / name for name in ("config.yml", "owner.secret", "wivre.db"))
    if previous:
        updated = install(kit, apps, home, "Next")
        require(updated == app and digest(updated) != initial_hash, "Expected a different build in the same location")
        require(fingerprint(protected) == protected, "Installing a new executable changed workspace files")
        report["previousExecutableSHA256"] = initial_hash
    report["executableSHA256"] = digest(app)
    restore_args = {}
    if portable:
        # The new chooser prepares its profile before creating any windows.
        # Give it an explicit, empty destination so it cannot preempt the
        # real first launch and migration of the installed application.
        original = app.parent / "data"
        restore_args = {"data_dir": restored}
        show_launcher(app, restored_home, restored, **restore_args)
        require(fingerprint(protected) == protected, "The isolated chooser touched the original")
        require(original.exists() == was_portable, "The chooser initialized the installed workspace")
        passed("Rendered the updated chooser in a separate Windows data directory without starting a gateway")
    elif sys.platform == "win32":
        chooser = root / "Empty launcher profile"
        chooser.mkdir(mode=0o700)
        show_launcher(app, chooser, profile(chooser))
        passed("Rendered both actions in the updated chooser without starting the gateway")
    require(launch(app, home, original, capture=True) == identity, "Gateway identity changed on reopening")
    if legacy_files:
        require(fingerprint(legacy_files) == legacy_files, "Migration modified the original Windows profile")
        for source, (name, _) in markers.items():
            require(digest(original / name) == legacy_files[source], "Lost a gateway bookmark or WebView profile")
        report["windowsLegacyProfileMigrated"] = True
        passed("Migrated the stopped roaming profile and WebView2 into data while keeping both originals unchanged")
    config_paths(original)
    require(filecmp.cmp(snapshot / "owner.secret", original / "owner.secret", shallow=False), "Owner file changed")
    fixture(original, "Before update", "After update")
    passed("Changed the installed build and retained identity, owner file and project" if previous
           else "Reopened the installed build and retained identity, owner file and project")
    original_hash = digest(original / "wivre.db")

    # The original default config has absolute paths. Retain it in the
    # snapshot and allow Wivre to create a fresh default in the new home.
    if not portable:
        restored.mkdir(parents=True, mode=0o700)
    for name in ("owner.secret", "wivre.db"):
        require(not (restored / name).exists(), "Restore target is not empty")
        shutil.copy2(snapshot / name, restored / name)
    require(not (restored / "config.yml").exists(), "Do not use absolute paths from the original profile")
    if sys.platform == "linux":
        app = install(kit, apps, restored_home, "Restored")
        require(digest(app) == report["executableSHA256"], "Wrong binary under the new home")
    require(launch(app, restored_home, restored, **restore_args) == identity, "Backup lost its original instance ID")
    config_paths(restored)
    require(filecmp.cmp(snapshot / "owner.secret", restored / "owner.secret", shallow=False), "Owner file was replaced")
    fixture(restored, "Before update", "Restored copy")
    passed("Opened the pre-update backup in another home with independent SQLite and log paths")
    require(launch(app, restored_home, restored, **restore_args) == identity, "Restored instance changed after restart")
    fixture(restored, "Restored copy")
    require(digest(original / "wivre.db") == original_hash, "Recovery modified the original main file")
    require(digest(snapshot / "wivre.db") == snapshot_hash, "Recovery modified the backup")
    fixture(original, "After update")
    require(fingerprint(legacy_files) == legacy_files, "Recovery modified the original legacy files")
    report["restored"] = True
    report["differentBuild"] = bool(previous)
    passed("Restarted the restored copy, verified separate writes and preserved original and backup file digests")
    return app, home, identity, legacy_files
