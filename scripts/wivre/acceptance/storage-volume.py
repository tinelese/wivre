#!/usr/bin/env python3
"""Exercise the copy CLI on a synthetic, physically populated SQLite database.

Only the tables used by the copy operation are modeled. The gateway-level
compatibility test lives in compare-gateway.mjs and uses the complete schema.
"""
import argparse
import base64
from contextlib import closing
import hashlib
import json
import os
from pathlib import Path
import random
import runpy
import shutil
import sqlite3
import subprocess
import sys
import tempfile
import time

TOOL = Path(__file__).resolve().parents[1] / "storage-copy.py"
GIB = 1024 ** 3
BATCH = 256
SEED = 609241
SCHEMA = """
pragma foreign_keys=ON;
create table plugins(id integer primary key, registry_identity text);
create table projects(id integer primary key);
insert into projects values(1),(2);
create table request_body_chunks(
 id integer primary key, project_id integer references projects(id),
 hash text, encoding integer, data blob, unique(project_id,hash)
);
create table requests(
 id integer primary key, project_id integer references projects(id),
 status text, format text, request_body_chunked integer, request_body text, response_body text
);
create table request_body_chunk_refs(
 id integer primary key, chunk_id integer references request_body_chunks(id),
 request_id integer references requests(id), position integer,
 unique(request_id,position)
);
create index ref_by_chunk on request_body_chunk_refs(chunk_id);
create table usage_logs(
 id integer primary key references requests(id), prompt_tokens integer,
 completion_tokens integer, total_tokens integer
);
"""


def checksum(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def response(n):
    return json.dumps({"id": n, "text": "synthetic answer " * (256 + n % 700)}).encode()


def sequence(rng, n):
    # Fixed-size JSON string segments, including an already packed high
    # entropy chunk and partly repeated tool output with a unique suffix.
    tag = ("%012d" % n).encode()
    yield base64.b64encode(rng.randbytes(48000))
    yield (b"simulated tool output " * 3100)[:63788] + tag
    yield base64.b64encode(rng.randbytes(48000))
    yield base64.b64encode(rng.randbytes(27000)) + (b" note" * 5400) + tag + b'"}]}'


def make_source(source, target, codec):
    rng = random.Random(SEED)
    rows = 0
    chunk_id = 0
    raw_bytes = 0
    expected = hashlib.sha256()

    with closing(sqlite3.connect(source)) as db:
        db.executescript(SCHEMA)
        page_size = db.execute("pragma page_size").fetchone()[0]

        def chunk(owner, raw, packed=False):
            nonlocal chunk_id, raw_bytes
            chunk_id += 1
            raw_bytes += len(raw)
            body = codec.convert(raw, 1) if packed else raw
            assert 0 < len(body) <= 65536
            db.execute("insert into request_body_chunks values(?,?,?,?,?)", (
                chunk_id, owner, hashlib.sha256(raw).hexdigest(), int(packed), body
            ))
            return chunk_id

        prefix = b'{"messages":[{"role":"user","content":"' + b"shared context " * 2800
        # Same initial bytes for two tenants, separate physical chunks.
        for tenant in (1, 2):
            assert chunk(tenant, prefix) == tenant
        while db.execute("pragma page_count").fetchone()[0] * page_size < target:
            with db:
                for _ in range(64):
                    rows += 1
                    owner = 1 + rows % 2
                    parts = list(sequence(rng, rows))
                    raw = prefix + b"".join(parts)
                    if rows <= 2:
                        json.loads(raw)
                    body_digest = hashlib.sha256(raw).hexdigest()
                    expected.update(bytes.fromhex(body_digest))
                    manifest = json.dumps(dict(version=1, chunks=5, size=len(raw), sha256=body_digest))
                    db.execute("insert into requests values(?,?,?,'openai/chat',1,?,?)", (
                        rows, owner, "failed" if rows % 17 == 0 else "completed",
                        manifest, response(rows).decode(),
                    ))
                    ids = [owner] + [chunk(owner, part, i == 2) for i, part in enumerate(parts)]
                    db.executemany(
                        "insert into request_body_chunk_refs(chunk_id,request_id,position) values(?,?,?)",
                        [(ref, rows, pos) for pos, ref in enumerate(ids)],
                    )
                    db.execute("insert into usage_logs values(?,19,2,21)", (rows,))
            if rows % 4096 == 0:
                print("Prepared", rows, "requests", flush=True)
    assert source.stat().st_size >= target
    return dict(rows=rows, chunks=chunk_id, uniqueRawBytes=raw_bytes, orderedDigests=expected.hexdigest())


def verify_copy(path, fixture, codec):
    count = 0
    expected = hashlib.sha256()
    with closing(sqlite3.connect(path.as_uri() + "?mode=ro", uri=True)) as db:
        assert not db.execute("select 1 from sqlite_master where name glob 'wivre_copy_*'").fetchone()
        assert db.execute("select count(*) from projects").fetchone()[0] == 2
        for n, owner, manifest, reply, status in db.execute(
            "select id,project_id,request_body,response_body,status from requests order by id"
        ):
            count += 1
            assert n == count and owner == 1 + n % 2
            assert status == ("failed" if n % 17 == 0 else "completed")
            expected.update(bytes.fromhex(json.loads(manifest)["sha256"]))
            obj = json.loads(reply)
            if n % 17:
                assert obj["codec"] == "zstd"
                packed = obj["data"]
                raw = codec.convert(base64.b64decode(packed + "=" * (-len(packed) % 4), validate=True))
                assert raw == response(n)
            else:
                assert reply.encode() == response(n)
        assert count == fixture["rows"] and expected.hexdigest() == fixture["orderedDigests"]
        totals = db.execute("select sum(prompt_tokens),sum(completion_tokens),sum(total_tokens) from usage_logs")
        assert tuple(totals.fetchone()) == (19 * count, 2 * count, 21 * count)
    return count


def cli(*args):
    result = subprocess.run(
        [sys.executable, "-B", str(TOOL), *map(str, args)], stdout=subprocess.PIPE, check=True, text=True
    )
    return json.loads(result.stdout)


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("report", type=Path)
    p.add_argument("--gib", type=int, choices=[1, 10], default=10)
    args = p.parse_args()
    if not __debug__ or args.report.exists():
        raise SystemExit("Assertions must be enabled and the report path must be new.")
    os.umask(0o077)
    args.report.parent.mkdir(parents=True, exist_ok=True)
    target = args.gib * GIB
    if shutil.disk_usage(args.report.parent).free < 3 * target + 4 * GIB:
        raise SystemExit("Insufficient working space for source, staging and compacted copy")
    codec = runpy.run_path(str(TOOL))["Codec"]()
    elapsed = {}

    def timed(label, fn, *values):
        start = time.monotonic()
        value = fn(*values)
        elapsed[label] = round(time.monotonic() - start, 3)
        print(label, elapsed[label], "seconds", flush=True)
        return value

    with tempfile.TemporaryDirectory(dir=args.report.parent, prefix="disposable-") as folder:
        source, job = Path(folder).resolve() / "source.db", Path(folder).resolve() / "job"
        result = job / "wivre.db"
        fixture = timed("generate", make_source, source, target, codec)
        initial = timed("digestBefore", checksum, source)
        before = timed("inspect", cli, "--inspect", source)
        assert before["mainFileBytes"] >= target and before["reusable"] == 0
        options = ("--batch", BATCH, "--pause-ms", 0)
        first = timed("snapshotAndPause", cli, "--copy", source, "--output", job, "--mode", "space",
                      "--include-responses", *options, "--max-batches", 1)
        assert first["status"] == "paused" and first["cursor"] == BATCH and not result.exists()
        remaining = (fixture["chunks"] + BATCH - 1) // BATCH - 1
        second = timed("resumeToResponses", cli, "--resume", job, *options, "--max-batches", remaining + 1)
        assert second["status"] == "paused" and second["stage"] == "requests"
        assert second["cursor"] == BATCH and not result.exists()
        final = timed("resumeAndVerify", cli, "--resume", job, *options)
        n = fixture["rows"]
        assert final["status"] == "verified" and final["verifiedManifests"] == n
        assert final["verifiedResponses"] == n - n // 17
        assert final["before"]["counts"]["request_body_chunk_refs"] == 5 * n
        assert final["before"]["pages"] == before["mainFileBytes"]
        assert final["after"]["pages"] == result.stat().st_size < source.stat().st_size
        assert json.loads((job / "report.json").read_text()) == final
        replayed = timed("verifyRepliesAndSequence", verify_copy, result, fixture, codec)
        assert timed("digestAfter", checksum, source) == initial
        report = dict(
            fixture="synthetic SQLite subset, not a production or full gateway database",
            seed=SEED, targetBytes=target, generated=fixture, sourceSHA256=initial, sourceUnchanged=True,
            sourceBytes=source.stat().st_size, outputBytes=result.stat().st_size,
            firstPause=first, secondPause=second, repliesChecked=replayed,
            reconciliation=final, seconds=elapsed, sqlite=sqlite3.sqlite_version,
        )
    with args.report.open("x") as out:
        json.dump(report, out, indent=2)
        out.write("\n")


if __name__ == "__main__":
    main()
