#!/usr/bin/env python3
"""Patch modernc's Android amd64 VFS copy to use the permitted fstatat syscall."""

import sys
from pathlib import Path


def main():
    if len(sys.argv) != 2:
        raise SystemExit("usage: patch-modernc-android-libc.py COPIED_SOURCE")
    source_path = Path(sys.argv[1]).resolve()
    source = source_path.read_text()

    replacements = (
        (
            "ret = int32(X__syscall2(tls, int64(SYS_lstat), int64(path), int64(bp)))",
            "ret = int32(X__syscall4(tls, int64(SYS_newfstatat), "
            "int64(fd), int64(path), int64(bp), int64(flag)))",
            1,
        ),
        (
            "ret = int32(X__syscall2(tls, int64(SYS_stat), int64(path), int64(bp)))",
            "ret = int32(X__syscall4(tls, int64(SYS_newfstatat), "
            "int64(fd), int64(path), int64(bp), int64(flag)))",
            1,
        ),
        (
            "X__syscall1(tls, int64(SYS_unlink), int64(path))",
            "X__syscall3(tls, int64(SYS_unlinkat), int64(-100), int64(path), int64(0))",
            2,
        ),
        (
            "X__syscall1(tls, int64(SYS_unlink), int64(bp))",
            "X__syscall3(tls, int64(SYS_unlinkat), int64(-100), int64(bp), int64(0))",
            1,
        ),
        (
            "X__syscall1(tls, int64(SYS_rmdir), int64(path))",
            "X__syscall3(tls, int64(SYS_unlinkat), int64(-100), int64(path), int64(0x200))",
            2,
        ),
    )
    for old, new, expected_count in replacements:
        actual_count = source.count(old)
        if actual_count != expected_count:
            raise SystemExit(
                f"expected {expected_count} modernc amd64 VFS calls {old!r}, "
                f"found {actual_count} in {source_path}"
            )
        source = source.replace(old, new)

    source_path.write_text(source)
    print(f"Android amd64 VFS patched in temporary module copy: {source_path}")


if __name__ == "__main__":
    main()
