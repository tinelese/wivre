"""Run only on generated fixtures. No production database paths are accepted."""

import hashlib
import shutil
import sqlite3
import subprocess
import tempfile
import unittest
from pathlib import Path

SCRIPT = Path(__file__).resolve().parents[1] / "cleanup-sqlite.sh"


class CleanupGuard(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory(prefix="wivre-isolated-cleanup-")
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)

    def run_script(self, *args, answer="n"):
        return subprocess.run(
            ["bash", str(SCRIPT), *args],
            cwd=self.root,
            input=answer,
            text=True,
            capture_output=True,
            timeout=15,
            check=False,
        )

    def fixture(self, name, chunked=False):
        file = self.root / name
        with sqlite3.connect(file) as db:
            db.execute("create table requests (id integer primary key, created_at text)")
            db.execute("insert into requests values (1, '2020-01-01')")
            if chunked:
                db.execute("create table request_body_chunk_refs (id integer primary key)")
                db.execute("insert into request_body_chunk_refs values (1)")
        db.close()
        return file

    def test_no_implicit_target(self):
        files = [self.fixture(name) for name in ["axonhub.db", "wivre.db"]]
        before = [hashlib.sha256(f.read_bytes()).digest() for f in files]
        result = self.run_script()
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("Usage:", result.stdout)
        self.assertEqual(before, [hashlib.sha256(f.read_bytes()).digest() for f in files])

    @unittest.skipUnless(shutil.which("sqlite3"), "SQLite CLI unavailable")
    def test_chunked_target_cannot_be_cleaned_with_legacy_sql(self):
        file = self.fixture("chunked.db", True)
        before = file.read_bytes()
        result = self.run_script(file, "0", answer="y")
        self.assertEqual(result.returncode, 2)
        self.assertIn("Chunked database detected", result.stderr)
        self.assertEqual(file.read_bytes(), before)

    @unittest.skipUnless(shutil.which("sqlite3"), "SQLite CLI unavailable")
    def test_declining_cleanup_leaves_legacy_copy_unchanged(self):
        file = self.fixture("legacy.db")
        before = file.read_bytes()
        result = self.run_script(file, "30")
        self.assertEqual(result.returncode, 0)
        self.assertIn("Aborted.", result.stdout)
        self.assertEqual(file.read_bytes(), before)


if __name__ == "__main__":
    unittest.main()
