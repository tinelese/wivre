"""Exercise candidate transfers with disposable files, never developer profiles."""
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import candidate_parts as parts


class CandidateTransferTest(unittest.TestCase):
    def setUp(self):
        scratch = tempfile.TemporaryDirectory()
        self.addCleanup(scratch.cleanup)
        self.base = Path(scratch.name)
        self.root = self.output("first")
        self.stage = self.base / "stage"
        self.stage.mkdir()
        for file in ("logs/source-check.log", "wivre-notices.json", "web-assets/packed.tar", "web-assets/packed.sha256"):
            self.write(self.root / file)
        self.write(self.root / "logs/private.log")
        self.write(self.root / "unrelated.db")
        parts.prepare(self.root, "web", self.stage)

    def write(self, path, value="fixture"):
        path.parent.mkdir(exist_ok=True, parents=True)
        path.write_text(value)

    def output(self, name):
        root = self.base / name
        self.write(root / "head", "a" * 40 + "\n")
        self.write(root / "results.tsv", name + "\t0\t2s\n")
        return root

    def test_transfer_preserves_proof_and_excludes_working_files(self):
        restored = self.output("worker")
        parts.restore(restored, "web", self.stage)
        self.assertEqual((restored / "web-assets/packed.tar").read_text(), "fixture")
        self.assertFalse((restored / "logs/private.log").exists())
        self.assertFalse((restored / "unrelated.db").exists())

    def test_incomplete_transfer(self):
        manifest = self.stage / "web.json"
        data = json.loads(manifest.read_text())
        data["missing"] = "not present"
        parts.inventory.write_json(manifest, data)
        with self.assertRaisesRegex(ValueError, "Incomplete"):
            parts.restore(self.output("worker"), "web", self.stage)

    def test_mixed_revisions(self):
        restored = self.output("worker")
        self.write(restored / "head", "b" * 40 + "\n")
        with self.assertRaisesRegex(ValueError, "Revision mismatch"):
            parts.restore(restored, "web", self.stage)

    def test_join_preserves_order_and_checks_binary_contents(self):
        def fake_inventory(folder, part):
            names = {}
            for name in parts.BINARIES.get(part, []):
                names[Path(name).name] = {"sha256": parts.digest(folder / name)}
            self.write(folder / "records" / part / "go-binaries.json", json.dumps(names))

        dest = self.output("join")
        parts.restore(dest, "web", self.stage)
        for part in parts.PARTS[1:]:
            root = self.output(part)
            parts.restore(root, "web", self.stage)
            for glob in parts.FILES[part]:
                self.write(root / glob.replace("**/", "").replace("*", "sample"))
            for name in parts.BINARIES.get(part, []):
                self.write(root / name)
            with patch.object(parts, "partial_inventory", fake_inventory):
                parts.prepare(root, part, self.stage)
            parts.restore(dest, part, self.stage)
        parts.merge(dest)
        self.assertEqual(len((dest / "results.tsv").read_text().splitlines()), 4)
        self.write(dest / "wivre", "modified")
        with self.assertRaisesRegex(ValueError, "Mismatched binary"):
            parts.merge(dest)
        self.write(dest / "parts/linux/results.tsv", "first\t0\t2s\n")
        with self.assertRaisesRegex(ValueError, "Duplicate"):
            parts.merge(dest)
        self.write(dest / "parts/linux/results.tsv", "linux\t1\t2s\n")
        with self.assertRaisesRegex(ValueError, "Failed"):
            parts.merge(dest)
