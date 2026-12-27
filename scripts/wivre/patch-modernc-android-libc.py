#!/usr/bin/env python3
"""Patch modernc's Android amd64 VFS copy to use the permitted fstatat syscall."""

import sys
from pathlib import Path


def main():
    if len(sys.argv) != 2:
        raise SystemExit("usage: patch-modernc-android-libc.py COPIED_SOURCE")
    source_path = Path(sys.argv[1]).resolve()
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

    source_path.write_text(source.replace(old, new))
    print(f"Android amd64 VFS patched in temporary module copy: {source_path}")


if __name__ == "__main__":
    main()
