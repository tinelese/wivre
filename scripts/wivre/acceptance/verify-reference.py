#!/usr/bin/env python3
"""Verify the minimal API comparison tree without using repository history."""
from pathlib import Path
from hashlib import sha256
import sys

baseline = "6a11623f8f9b77339b3a3f7154dc701bec9448fe"
expected = "46070a5e652adce17169ffa27d0a6098c446d6494c6255fa6fa14b9ffe95360b"
directory = Path(sys.argv[1]).resolve()
digest = sha256()
count = 0
for file in sorted(directory.rglob("*"), key=lambda file: file.as_posix()):
    if file.is_symlink():
        raise SystemExit(f"Unexpected symlink at {file}")
    if file.is_dir():
        continue
    if not file.is_file():
        raise SystemExit(f"Unexpected file type at {file}")
    name = file.relative_to(directory).as_posix()
    digest.update(f"{sha256(file.read_bytes()).hexdigest()}  {name}\n".encode())
    count += 1
if digest.hexdigest() != expected:
    raise SystemExit(f"Reference inputs differ from {baseline}. Check the clean file selection.")
print(count, "files match", baseline)
