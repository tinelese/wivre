#!/usr/bin/env python3
"""Patch modernc's Android amd64 VFS copy to use the permitted fstatat syscall."""

import sys
from pathlib import Path


def main():
    if len(sys.argv) != 2:
        raise SystemExit("usage: patch-modernc-android-libc.py COPIED_SOURCE")
    source_path = Path(sys.argv[1]).resolve()
    source = source_path.read_text()

    old_calls = (
        "ret = int32(X__syscall2(tls, int64(SYS_lstat), int64(path), int64(bp)))",
        "ret = int32(X__syscall2(tls, int64(SYS_stat), int64(path), int64(bp)))",
    )
    new_call = (
        "ret = int32(X__syscall4(tls, int64(SYS_newfstatat), "
        "int64(fd), int64(path), int64(bp), int64(flag)))"
    )
    for old in old_calls:
        if source.count(old) != 1:
            raise SystemExit(
                f"expected exactly one modernc amd64 VFS call {old!r} in {source_path}"
            )
        source = source.replace(old, new_call)

    source_path.write_text(source)
    print(f"Android amd64 VFS patched in temporary module copy: {source_path}")


if __name__ == "__main__":
    main()
