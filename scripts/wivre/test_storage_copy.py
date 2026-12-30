"""Exercise snapshot consistency and interruption recovery with synthetic data."""

from pathlib import Path
from tempfile import TemporaryDirectory
import fcntl
import hashlib
import os
import sqlite3
import subprocess
import sys
import unittest
import json

tool = Path(__file__).with_name("storage-copy.py")


class StorageCopy(unittest.TestCase):
    def setUp(self):
        self.temp = TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.src = Path(self.temp.name) / "source.db"
        self.dest = self.src.parent / "job"
        self.db = sqlite3.connect(self.src)
        self.addCleanup(self.db.close)
        self.db.executescript("""
          pragma journal_mode=WAL;
          create table plugins(id integer primary key, registry_identity text);
          create table request_body_chunks(id integer primary key,project_id integer,hash text,encoding integer,data blob);
          create table request_body_chunk_refs(id integer primary key,chunk_id integer);
          create table usage_logs(id integer primary key,prompt_tokens integer,completion_tokens integer,total_tokens integer);
          insert into usage_logs values(1,104,19,123);
        """)
        for i in range(1, 51):
            raw = (
                os.urandom(16384)
                if i % 5 == 0
                else (b'{"role":"user","content":"synthetic request"}\n' * 500 + str(i).encode())
            )
            self.db.execute(
                "insert into request_body_chunks values(?,?,?,?,?)",
                (i, 1 + i % 2, hashlib.sha256(raw).hexdigest(), 0, raw),
            )
            self.db.execute("insert into request_body_chunk_refs values(?,?)", (i, i))
        self.db.commit()

    def run_cli(self, *args, fail=False):
        result = subprocess.run(
            [sys.executable, str(tool), *map(str, args)], capture_output=True, text=True, timeout=30
        )
        if fail:
            self.assertNotEqual(result.returncode, 0)
            return result.stderr
        self.assertEqual(result.returncode, 0, result.stderr)
        return json.loads(result.stdout)

    def test_wal_resume_and_reopen(self):
        snap = self.run_cli("--inspect", self.src)
        self.assertEqual(snap["tokens"], [104, 19, 123])
        progress = self.run_cli(
            "--copy", self.src, "--output", self.dest, "--batch", 6, "--max-batches", 1, "--mode", "space"
        )
        self.assertEqual(progress["cursor"], 6)
        self.assertFalse((self.dest / "wivre.db").exists())
        self.db.execute("insert into usage_logs values(2,2,3,5)")
        self.db.commit()
        finished = self.run_cli("--resume", self.dest, "--batch", 6)
        self.assertEqual(finished["status"], "verified")
        self.assertEqual(finished["after"]["tokens"], snap["tokens"])
        self.assertEqual(finished["changes"], 40)
        self.assertLess(finished["after"]["stored"], snap["stored"])
        self.assertEqual(self.db.execute("select sum(encoding) from request_body_chunks").fetchone()[0], 0)
        self.assertEqual(self.run_cli("--inspect", self.src)["tokens"], [106, 22, 128])
        self.run_cli("--resume", self.dest, fail=True)
        self.run_cli("--copy", self.src, "--output", self.dest, fail=True)
        second = self.run_cli("--copy", self.dest / "wivre.db", "--output", self.src.parent / "again")
        self.assertEqual(second["after"]["counts"], snap["counts"])
        self.assertEqual(second["changes"], 0)

    def test_skip_live_and_realtime_metadata(self):
        self.db.execute(
            "create table requests(id integer primary key,status text,format text,response_body text)"
        )
        body = json.dumps({"audit": "live" * 5000})
        self.db.executemany(
            "insert into requests values(?,?,?,?)",
            [
                (1, "completed", "openai/realtime", body),
                (2, "processing", "openai/chat_completions", body),
                (3, "failed", "anthropic/messages", body),
                (4, "completed", "anthropic/messages", body),
            ],
        )
        self.db.commit()
        result = self.run_cli(
            "--copy", self.src, "--output", self.dest, "--include-responses", "--mode", "space"
        )
        self.assertEqual(result["verifiedResponses"], 1)
        final = sqlite3.connect(self.dest / "wivre.db")
        self.addCleanup(final.close)
        self.assertEqual(
            final.execute("select count(*) from requests where id<4 and response_body=?", (body,)).fetchone()[
                0
            ],
            3,
        )

    def test_response_resume_and_reserved_fields(self):
        self.db.executescript(
            "create table requests(id integer primary key,response_body); create table request_executions(id integer primary key,response_body);"
        )
        raw = json.dumps({"message": "Test migration bytes, not actual prompts. " * 500})
        reserved = json.dumps({"_axonhub_payload": "unknown", "contents": "x" * 8000})
        for table in ("requests", "request_executions"):
            for idx, value in enumerate(
                [raw, raw.encode(), reserved, None, "[]", "broken" * 800, raw * 6], start=1
            ):
                self.db.execute(f"insert into {table} values(?,?)", (idx, value))
        self.db.commit()
        paused = self.run_cli(
            "--copy",
            self.src,
            "--output",
            self.dest,
            "--include-responses",
            "--batch",
            10,
            "--max-batches",
            6,
        )
        self.assertEqual(paused["stage"], "requests")
        self.assertEqual(self.db.execute("select response_body from requests where id=1").fetchone()[0], raw)
        done = self.run_cli("--resume", self.dest)
        self.assertEqual(done["verifiedResponses"], 4)
        self.assertGreater(done["responseBytesSaved"], 60000)
        final = sqlite3.connect(self.dest / "wivre.db")
        self.addCleanup(final.close)
        self.assertEqual(
            final.execute("select count(*) from sqlite_master where name like 'wivre_copy_%'").fetchone()[0],
            0,
        )
        for table in ("requests", "request_executions"):
            rows = final.execute(f"select response_body from {table} order by id").fetchall()
            self.assertIsInstance(rows[0][0], str)
            self.assertIsInstance(rows[1][0], bytes)
            self.assertEqual(rows[2][0], reserved)
        again = self.run_cli(
            "--copy", self.dest / "wivre.db", "--output", self.src.parent / "again", "--include-responses"
        )
        self.assertEqual(again["verifiedResponses"], 0)

    def test_refuses_foreign_schema(self):
        self.db.executescript("drop table plugins;create table plugins (id integer primary key);")
        self.assertIn("Wivre backup", self.run_cli("--inspect", self.src, fail=True))
        self.assertIn("Wivre backup", self.run_cli("--copy", self.src, "--output", self.dest, fail=True))
        self.assertFalse((self.dest / "working.db").exists())

    def test_native_wivre_frames(self):
        self.db.execute("create table requests(id integer primary key,response_body text,response_frame blob)")
        body = json.dumps({"message": "Wivre native storage " * 1200})
        self.db.execute("insert into requests values(1,?,null)", (body,))
        self.db.commit()
        result = self.run_cli("--copy", self.src, "--output", self.dest, "--include-responses")
        self.assertEqual(result["verifiedFrames"], 1)
        with sqlite3.connect(self.dest / "wivre.db") as db:
            raw = db.execute("select response_frame from requests").fetchone()[0]
            self.assertEqual(raw[:4], b"WVB2")
            db.execute("update requests set response_frame=?", (raw[:-1],))
        db.close()
        self.run_cli("--copy", self.dest / "wivre.db", "--output", self.src.parent / "damaged", fail=True)

    def test_busy_job(self):
        self.run_cli("--copy", self.src, "--output", self.dest, "--batch", 1, "--max-batches", 1)
        with (self.dest / "ready").open("rb") as marker:
            fcntl.flock(marker.fileno(), fcntl.LOCK_EX)
            self.assertIn("already in progress", self.run_cli("--resume", self.dest, fail=True))
        self.assertEqual(self.run_cli("--resume", self.dest)["status"], "verified")

    def test_reject_misbound_chunks(self):
        self.db.executescript("""
          create table requests(id integer primary key,project_id integer,request_body_chunked integer,request_body text);
          alter table request_body_chunk_refs add column request_id integer;
          alter table request_body_chunk_refs add column position integer;
          insert into requests values(1,1,1,'{"v":2,"c":1,"n":40000,"h":"wrong"}');
          update request_body_chunk_refs set request_id=1,position=0 where id=1;
        """)
        self.assertIn(
            "invalid body reference", self.run_cli("--copy", self.src, "--output", self.dest, fail=True)
        )
        self.assertFalse((self.dest / "wivre.db").exists())

    def test_reject_corruption(self):
        self.db.execute("update request_body_chunks set hash=? where id=4", ("incorrect",))
        self.db.commit()
        self.assertIn("hash mismatch", self.run_cli("--copy", self.src, "--output", self.dest, fail=True))
        self.assertFalse((self.dest / "wivre.db").exists())

    def test_reject_broken_reference(self):
        self.db.execute("delete from request_body_chunks where id=2")
        self.db.commit()
        self.assertIn("orphaned", self.run_cli("--copy", self.src, "--output", self.dest, fail=True))
        self.assertFalse((self.dest / "wivre.db").exists())


if __name__ == "__main__":
    unittest.main()
