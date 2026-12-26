#!/usr/bin/env python3
"""Inspect or compact a Wivre/AxonHub SQLite backup without writing to the source."""

from __future__ import annotations

import argparse
import base64
import contextlib
import ctypes
import ctypes.util
import fcntl
import hashlib
import json
import os
from pathlib import Path
import shutil
import sqlite3
import time

MAX = 64 * 1024
TABLES = (
    "projects",
    "users",
    "channels",
    "models",
    "api_keys",
    "requests",
    "request_executions",
    "request_body_chunks",
    "request_body_chunk_refs",
    "plugins",
    "usage_logs",
)
RESERVE = 64 * 1024 * 1024


class Codec:
    def __init__(self):
        self.lib = ctypes.CDLL(ctypes.util.find_library("zstd") or "libzstd.so.1")
        size, ptr, integer = ctypes.c_size_t, ctypes.c_void_p, ctypes.c_int
        for name, args in [
            ("ZSTD_compressBound", [size]),
            ("ZSTD_compress", [ptr, size, ptr, size, integer]),
            ("ZSTD_decompress", [ptr, size, ptr, size]),
            ("ZSTD_isError", [size]),
        ]:
            fn = getattr(self.lib, name)
            fn.argtypes = args
            fn.restype = integer if name == "ZSTD_isError" else size

    def convert(self, data: bytes, level: int = 0) -> bytes:
        n = len(data)
        if not 0 < n <= MAX:
            raise ValueError("invalid chunk size")
        cap = self.lib.ZSTD_compressBound(n) if level else MAX
        out = ctypes.create_string_buffer(cap)
        written = (
            self.lib.ZSTD_compress(out, cap, data, n, level)
            if level
            else self.lib.ZSTD_decompress(out, cap, data, n)
        )
        if self.lib.ZSTD_isError(written) or not written:
            raise ValueError("invalid Zstandard block")
        return out.raw[:written]


def digest(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def readonly(path):
    return sqlite3.connect(path.resolve(strict=True).as_uri() + "?mode=ro", uri=True, timeout=10)


def free_guard(directory, size):
    if shutil.disk_usage(directory).free < size + RESERVE:
        raise OSError("insufficient free space for safe copy")


def summary(db):
    page = db.execute("pragma page_size").fetchone()[0]
    tables = {t for (t,) in db.execute("select name from sqlite_master where type='table'")}
    counts = {t: db.execute(f'select count(*) from "{t}"').fetchone()[0] for t in TABLES if t in tables}
    if not {"request_body_chunks", "request_body_chunk_refs", "usage_logs"} <= counts.keys():
        raise ValueError("unsupported schema, migrate a separate backup with the compatible gateway first")
    tokens = db.execute(
        "select coalesce(sum(prompt_tokens),0),coalesce(sum(completion_tokens),0),coalesce(sum(total_tokens),0) from usage_logs"
    ).fetchone()
    stored = db.execute("select coalesce(sum(length(data)),0) from request_body_chunks").fetchone()[0]
    return dict(
        counts=counts,
        tokens=list(tokens),
        stored=stored,
        pages=page * db.execute("pragma page_count").fetchone()[0],
        reusable=page * db.execute("pragma freelist_count").fetchone()[0],
    )


def inspect(db, source):
    result = summary(db)
    result["mainFileBytes"] = source.stat().st_size
    wal = Path(str(source.resolve()) + "-wal")
    try:
        result["walBytes"] = wal.stat().st_size
    except FileNotFoundError:
        result["walBytes"] = 0
    try:
        sections = db.execute("""
          select case when m.type='index' then 'indexes' else d.name end as section,
                 sum(d.pgsize) as bytes from dbstat d left join sqlite_master m on m.name=d.name
                 group by section order by bytes desc
        """)
        result["allocatedBytes"] = dict(sections)
    except sqlite3.OperationalError as exc:
        if "no such table: dbstat" not in str(exc):
            raise
        result["allocatedBytes"] = None
    return result


def check_manifests(db, codec):
    # Inspect each complete request, including chunk order and tenant ownership.
    validated = 0
    tables = {r[0] for r in db.execute("select name from sqlite_master where type='table'")}
    for table, column in [("requests", "request_id"), ("request_executions", "execution_id")]:
        if table not in tables:
            continue
        if "request_body_chunked" not in {r[1] for r in db.execute(f"pragma table_info({table})")}:
            continue
        for idx, project, manifest in db.execute(
            f"select id, project_id, substr(request_body,1,1024) from {table} where request_body_chunked=1"
        ):
            metadata = json.loads(manifest)
            checksum, size, count = hashlib.sha256(), 0, 0
            rows = db.execute(
                f"""select r.position,c.project_id,c.encoding,substr(c.data,1,?)
                              from request_body_chunk_refs r join request_body_chunks c on c.id=r.chunk_id
                              where r.{column}=? order by r.position""",
                (MAX + 1, idx),
            )
            for position, owner, encoding, data in rows:
                if (
                    position != count
                    or owner != project
                    or not 0 < len(data) <= MAX
                    or encoding not in (0, 1)
                ):
                    raise ValueError(f"invalid body reference in {table} {idx}")
                raw = codec.convert(data) if encoding else data
                checksum.update(raw)
                size += len(raw)
                count += 1
            if (
                not count
                or metadata.get("version") != 1
                or metadata.get("chunks") != count
                or metadata.get("size") != size
                or metadata.get("sha256") != checksum.hexdigest()
            ):
                raise ValueError(f"body manifest mismatch in {table} {idx}")
            validated += 1
    return validated


def check(db):
    if db.execute("pragma integrity_check").fetchone() != ("ok",):
        raise ValueError("SQLite integrity check failed")
    if db.execute("pragma foreign_key_check").fetchone():
        raise ValueError("foreign key violation")
    if db.execute(
        "select 1 from request_body_chunk_refs r left join request_body_chunks c on c.id=r.chunk_id where c.id is null limit 1"
    ).fetchone():
        raise ValueError("orphaned chunk reference")


RESPONSE_TABLES = ("requests", "request_executions")


def response_envelope(raw, codec, level):
    # Same versioned envelope as internal/server/biz/payload_codec.go.
    if b'"_axonhub_payload"' in raw:
        return None
    try:
        payload = json.loads(raw.decode("utf8"))
    except (UnicodeError, ValueError, RecursionError):
        return None
    if not isinstance(payload, (dict, list)) or (isinstance(payload, dict) and "_axonhub_payload" in payload):
        return None
    packed = codec.convert(raw, level)
    if len(packed) * 4 // 3 >= len(raw):
        return None
    envelope = dict(
        _axonhub_payload="axonhub.payload",
        codec="zstd",
        version=1,
        raw_bytes=len(raw),
        sha256=digest(raw),
        data=base64.b64encode(packed).decode("ascii").rstrip("="),
    )
    encoded = json.dumps(envelope, separators=(",", ":")).encode("ascii")
    if len(encoded) * 100 > len(raw) * 97:
        return None
    if codec.convert(packed) != raw:
        raise ValueError("response compression round trip failed")
    return encoded


def response_batch(db, codec, mode, batch):
    threshold = {"space": 4096, "balanced": 16384, "speed": 24576}[mode]
    level = 3 if mode == "space" else 1
    for table in RESPONSE_TABLES:
        row = db.execute(
            "select cursor from wivre_copy_responses where kind=? and done=0", (table,)
        ).fetchone()
        if not row:
            continue
        # Limit by row ID first so pause/resume stays responsive on sparse tables.
        columns = {r[1] for r in db.execute(f"pragma table_info({table})")}
        eligible = []
        if "format" in columns:
            eligible.append("format != 'openai/realtime'")
        if "status" in columns:
            eligible.append("status = 'completed'")
        where = " and ".join(eligible) or "1"
        rows = db.execute(
            f"""select id,typeof(response_body),
            case when {where} and length(cast(response_body as blob)) between ? and ?
                 then cast(response_body as blob) end
            from {table} where id>? order by id limit ?""",
            (threshold, MAX, row[0], batch),
        ).fetchall()
        if not rows:
            db.execute("update wivre_copy_responses set done=1 where kind=?", (table,))
            continue
        for idx, storage, raw in rows:
            if raw is None or storage not in ("text", "blob"):
                continue
            encoded = response_envelope(raw, codec, level)
            if encoded is None:
                continue
            db.execute(
                f"update {table} set response_body=? where id=?",
                (encoded.decode("ascii") if storage == "text" else encoded, idx),
            )
            db.execute(
                "insert into wivre_copy_checks values(?,?,?,?,?)",
                (table, idx, digest(raw), len(raw), len(encoded)),
            )
        cursor = rows[-1][0]
        db.execute("update wivre_copy_responses set cursor=? where kind=?", (cursor, table))
        return table, cursor
    return None


def check_responses(db, codec):
    verified = 0
    saved = 0
    for table in RESPONSE_TABLES:
        for idx, expected, size, packed in db.execute(
            "select id,sha,original,packed from wivre_copy_checks where kind=?", (table,)
        ):
            row = db.execute(
                f"select substr(cast(response_body as blob),1,?) from {table} where id=?", (MAX + 1, idx)
            ).fetchone()
            if not row or not row[0] or len(row[0]) != packed:
                raise ValueError(f"missing or invalid response {table} {idx}")
            envelope = json.loads(row[0])
            data = envelope["data"]
            raw = codec.convert(base64.b64decode(data + "=" * (-len(data) % 4), validate=True))
            if (
                envelope["_axonhub_payload"] != "axonhub.payload"
                or envelope["codec"] != "zstd"
                or envelope["version"] != 1
                or envelope["raw_bytes"] != size
                or len(raw) != size
                or digest(raw) != expected
                or envelope["sha256"] != expected
            ):
                raise ValueError(f"check failed for response {table} {idx}")
            verified += 1
            saved += size - packed
    return verified, saved


def copy(source, folder, mode, include_responses=False):
    folder.mkdir(mode=0o700)
    with contextlib.closing(readonly(source)) as src:
        page = src.execute("pragma page_size").fetchone()[0]
        size = page * src.execute("pragma page_count").fetchone()[0]
        free_guard(folder, 2 * size)
        with contextlib.closing(sqlite3.connect(folder / "working.db")) as dst:
            src.backup(dst, pages=512, sleep=0.05)
            dst.execute("pragma journal_mode=delete")
            check(dst)
            if dst.execute("select 1 from sqlite_master where name glob 'wivre_copy_*'").fetchone():
                raise ValueError("source contains unfinished copy metadata")
            before = summary(dst)
            # The cursor and each batch of changes commit together on the private copy.
            with dst:
                dst.execute(
                    "create table wivre_copy_progress (cursor integer, mode text, snapshot text, changes integer)"
                )
                dst.execute("insert into wivre_copy_progress values(0,?,?,0)", (mode, json.dumps(before)))
                if include_responses:
                    dst.execute(
                        "create table wivre_copy_responses(kind text primary key,cursor integer,done integer)"
                    )
                    dst.execute(
                        "create table wivre_copy_checks(kind text,id integer,sha text,original integer,packed integer,primary key(kind,id)) without rowid"
                    )
                    for table in RESPONSE_TABLES:
                        if "response_body" in {r[1] for r in dst.execute(f"pragma table_info({table})")}:
                            dst.execute("insert into wivre_copy_responses values(?,0,0)", (table,))
    (folder / "ready").write_text("Wivre copy v1\n")


def optimize(folder: Path, batch: int, pause: float, max_batches=0):
    if (
        folder.is_symlink()
        or not folder.is_dir()
        or (folder / "ready").is_symlink()
        or (folder / "ready").read_text() != "Wivre copy v1\n"
    ):
        raise ValueError("unrecognized copy job")
    with (folder / "ready").open("rb") as marker:
        try:
            fcntl.flock(marker.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError as exc:
            raise ValueError("job already in progress") from exc
        return run_job(folder, batch, pause, max_batches)


def run_job(folder, batch, pause, max_batches):
    working, output = folder / "working.db", folder / "wivre.db"
    if (
        os.path.lexists(output)
        or os.path.lexists(folder / "report.json")
        or working.is_symlink()
        or not working.is_file()
        or working.stat().st_nlink != 1
    ):
        raise ValueError("invalid or finished copy job")
    codec = Codec()
    with contextlib.closing(
        sqlite3.connect(working.resolve().as_uri() + "?mode=rw", uri=True, timeout=5)
    ) as db:
        db.execute("pragma trusted_schema=off")
        db.execute("pragma synchronous=full")
        cursor, mode, snapshot, changes = db.execute("select * from wivre_copy_progress").fetchone()
        before = json.loads(snapshot)
        level = {"speed": 0, "balanced": 1, "space": 3}[mode]
        batches = 0
        while True:
            free_guard(folder, batch * MAX * 2)
            with db:
                db.execute("begin immediate")
                rows = db.execute(
                    "select id,hash,encoding,substr(data,1,?) from request_body_chunks where id>? order by id limit ?",
                    (MAX + 1, cursor, batch),
                ).fetchall()
                if not rows:
                    break
                for idx, expected, encoding, data in rows:
                    if encoding not in (0, 1) or not 0 < len(data) <= MAX:
                        raise ValueError(f"invalid chunk {idx}")
                    raw = codec.convert(data) if encoding else data
                    if digest(raw) != expected:
                        raise ValueError(f"chunk {idx} hash mismatch")
                    if level:
                        encoded = codec.convert(raw, level)
                        # Keep the old form if recompression would not save at least 3%.
                        if len(encoded) * 100 <= len(data) * 97:
                            if codec.convert(encoded) != raw:
                                raise ValueError(f"round trip failed for {idx}")
                            db.execute(
                                "update request_body_chunks set data=?, encoding=1 where id=?", (encoded, idx)
                            )
                            changes += 1
                    cursor = idx
                db.execute("update wivre_copy_progress set cursor=?, changes=?", (cursor, changes))
            batches += 1
            if max_batches and batches >= max_batches:
                return dict(status="paused", cursor=cursor, changes=changes)
            if pause:
                time.sleep(pause)
        response_mode = bool(
            db.execute("select 1 from sqlite_master where name='wivre_copy_responses'").fetchone()
        )
        verified_responses, saved_responses = 0, 0
        while response_mode:
            free_guard(folder, batch * MAX * 2)
            with db:
                db.execute("begin immediate")
                step = response_batch(db, codec, mode, batch)
            if not step:
                break
            batches += 1
            if max_batches and batches >= max_batches:
                return dict(status="paused", stage=step[0], cursor=step[1], changes=changes)
            if pause:
                time.sleep(pause)
        free_guard(folder, working.stat().st_size)
        candidate = folder / ("candidate-" + os.urandom(8).hex() + ".db")
        db.execute("vacuum into ?", (str(candidate),))
        with contextlib.closing(sqlite3.connect(candidate)) as final:
            final.execute("pragma trusted_schema=off")
            with final:
                final.execute("begin immediate")
                if response_mode:
                    verified_responses, saved_responses = check_responses(final, codec)
                    final.execute("drop table wivre_copy_responses")
                    final.execute("drop table wivre_copy_checks")
                final.execute("drop table wivre_copy_progress")
            check(final)
            after = summary(final)
            if any(before[k] != after[k] for k in ["counts", "tokens"]) or after["stored"] > before["stored"]:
                raise ValueError("copy failed reconciliation")
            for idx, expected, encoding, data in final.execute(
                "select id,hash,encoding,substr(data,1,?) from request_body_chunks", (MAX + 1,)
            ):
                if (
                    encoding not in (0, 1)
                    or not 0 < len(data) <= MAX
                    or digest(codec.convert(data) if encoding else data) != expected
                ):
                    raise ValueError(f"final digest failed for {idx}")
            manifests = check_manifests(final, codec)
        os.link(candidate, output)
        candidate.unlink()
        result = dict(
            status="verified",
            mode=mode,
            verifiedManifests=manifests,
            verifiedResponses=verified_responses,
            responseBytesSaved=saved_responses,
            before=before,
            after=after,
            changes=changes,
        )
        with (folder / "report.json").open("x") as report:
            report.write(json.dumps(result, indent=2) + "\n")
        return result


def main():
    p = argparse.ArgumentParser(description=__doc__)
    group = p.add_mutually_exclusive_group(required=True)
    group.add_argument("--inspect", type=Path, metavar="DB")
    group.add_argument("--copy", type=Path, metavar="DB")
    group.add_argument("--resume", type=Path, metavar="JOB")
    p.add_argument("--output", type=Path, metavar="NEW_JOB_DIR")
    p.add_argument("--mode", choices=["speed", "balanced", "space"], default="balanced")
    p.add_argument(
        "--include-responses",
        action="store_true",
        help="also re-encode eligible inline response bodies on the copy",
    )
    p.add_argument("--batch", type=int, default=64)
    p.add_argument("--pause-ms", type=int, default=20)
    p.add_argument("--max-batches", type=int, default=0)
    args = p.parse_args()
    if not (1 <= args.batch <= 512 and args.pause_ms >= 0 and args.max_batches >= 0):
        p.error("invalid batch or pause")
    if bool(args.output) != bool(args.copy):
        p.error("--output requires --copy and vice versa")
    os.umask(0o077)
    if args.inspect:
        with contextlib.closing(readonly(args.inspect)) as src:
            src.execute("begin")
            print(json.dumps(inspect(src, args.inspect), indent=2))
        return
    if args.include_responses and not args.copy:
        p.error("--include-responses is set when starting a copy")
    if args.copy:
        copy(args.copy, args.output, args.mode, args.include_responses)
    print(
        json.dumps(
            optimize(args.output or args.resume, args.batch, args.pause_ms / 1000, args.max_batches), indent=2
        )
    )


if __name__ == "__main__":
    main()
