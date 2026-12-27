#!/usr/bin/env python3
"""Overlay modernc's amd64 lstat path with Android-permitted newfstatat."""

import json
import sys
from pathlib import Path


def main():
    if len(sys.argv) != 3:
        raise SystemExit("usage: patch-modernc-android-libc.py SOURCE OVERLAY_DIR")
    source_path = Path(sys.argv[1]).resolve()
    overlay_dir = Path(sys.argv[2]).resolve()
    source = source_path.read_text()

    old = "ret = int32(X__syscall2(tls, int64(SYS_lstat), int64(path), int64(bp)))"
    new = (
        "ret = int32(X__syscall4(tls, int64(SYS_newfstatat), "
        "int64(fd), int64(path), int64(bp), int64(flag)))"
    )
    if source.count(old) != 1:
        raise SystemExit(
            f"expected exactly one modernc amd64 lstat syscall in {source_path}"
        )

    overlay_dir.mkdir(parents=True, exist_ok=True)
    patched_path = overlay_dir / source_path.name
    patched_path.write_text(source.replace(old, new))
    overlay_path = overlay_dir / "overlay.json"
    overlay_path.write_text(
        json.dumps({"Replace": {str(source_path): str(patched_path)}}) + "\n"
    )
    print(f"Android amd64 VFS overlay prepared for {source_path}")


if __name__ == "__main__":
    main()
