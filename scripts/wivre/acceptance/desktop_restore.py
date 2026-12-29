"""Exercise two owner-built desktop packages in disposable, separate user profiles."""
from contextlib import closing
import filecmp
import hashlib
import json
import os
from pathlib import Path
import shutil
import sqlite3
import subprocess
import sys
import tarfile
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


def install(kit, apps, home, label):
    if sys.platform == "win32":
        directory = apps / "Wivre"
        setup = next(kit.glob("*.exe"))
        # NSIS needs the destination as its final, unquoted argument.
        cmd = subprocess.list2cmdline([str(setup), "/S"]) + " /D=" + str(directory)
        subprocess.run(cmd, check=True, timeout=150)
        require((directory / "Uninstall.exe").is_file(), "Missing NSIS uninstaller")
        app = directory / "Wivre.exe"
        with zipfile.ZipFile(next(kit.glob("*portable.zip"))) as z:
            for name in ("Wivre.exe", "icon.png", "tray-template.png", "tray.png"):
                with z.open(name) as src:
                    require(digest(directory / name) == stream_digest(src), "Installed file differs from portable package")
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
    lines = (data / "config.yml").read_text().splitlines()
    dsn, = [json.loads(line.split(": ", 1)[1]) for line in lines if line.startswith("  dsn: ")]
    log, = [json.loads(line.split(": ", 1)[1]) for line in lines if line.startswith("    path: ")]
    require(dsn.partition("?")[0] == "file:" + (data / "wivre.db").as_posix(), "Wrong database location")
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


def rehearse(temp, kit, previous, report, passed, launch, show_launcher):
    root = temp / "wivre-profile-recovery"
    root.mkdir(mode=0o700)
    home = root / "Original user"
    restored_home = root / "Recovered user"
    apps = root / "Applications"
    snapshot = root / "Consistent backup"
    for path in (home, restored_home, apps):
        path.mkdir(mode=0o700)
    original, restored = profile(home), profile(restored_home)
    require(not original.exists() and not restored.exists(), "Only use disposable empty profiles")
    if sys.platform == "win32":
        for path in (original, restored):
            path.parent.mkdir()
    app = install(previous or kit, apps, home, "First")
    initial_hash = digest(app)
    identity = launch(app, home, original)
    config_paths(original)
    fixture(original, None, "Before update")
    backup(original, snapshot)
    snapshot_hash = digest(snapshot / "wivre.db")
    passed("Created a local gateway, set a synthetic project description and made a consistent SQLite backup")
    if previous:
        updated = install(kit, apps, home, "Next")
        require(updated == app and digest(updated) != initial_hash, "Expected a different build in the same location")
        report["previousExecutableSHA256"] = initial_hash
    report["executableSHA256"] = digest(app)
    if sys.platform == "win32":
        chooser = root / "Empty launcher profile"
        chooser.mkdir(mode=0o700)
        show_launcher(app, chooser, profile(chooser))
        passed("Rendered both actions in the updated chooser without starting the gateway")
    require(launch(app, home, original, capture=True) == identity, "Gateway identity changed on reopening")
    config_paths(original)
    require(filecmp.cmp(snapshot / "owner.secret", original / "owner.secret", shallow=False), "Owner file changed")
    fixture(original, "Before update", "After update")
    passed("Changed the installed build and retained identity, owner file and project" if previous
           else "Reopened the installed build and retained identity, owner file and project")
    original_hash = digest(original / "wivre.db")

    # The original default config has absolute paths. Retain it in the
    # snapshot and allow Wivre to create a fresh default in the new home.
    restored.mkdir(parents=True, mode=0o700)
    for name in ("owner.secret", "wivre.db"):
        shutil.copy2(snapshot / name, restored / name)
    require(not (restored / "config.yml").exists(), "Do not use absolute paths from the original profile")
    if sys.platform == "linux":
        app = install(kit, apps, restored_home, "Restored")
        require(digest(app) == report["executableSHA256"], "Wrong binary under the new home")
    require(launch(app, restored_home, restored) == identity, "Backup lost its original instance ID")
    config_paths(restored)
    require(filecmp.cmp(snapshot / "owner.secret", restored / "owner.secret", shallow=False), "Owner file was replaced")
    fixture(restored, "Before update", "Restored copy")
    passed("Opened the pre-update backup in another home with independent SQLite and log paths")
    require(launch(app, restored_home, restored) == identity, "Restored instance changed after restart")
    fixture(restored, "Restored copy")
    require(digest(original / "wivre.db") == original_hash, "Recovery modified the original main file")
    require(digest(snapshot / "wivre.db") == snapshot_hash, "Recovery modified the backup")
    fixture(original, "After update")
    report["restored"] = True
    report["differentBuild"] = bool(previous)
    passed("Restarted the restored copy, verified separate writes and preserved original and backup file digests")
    return app
