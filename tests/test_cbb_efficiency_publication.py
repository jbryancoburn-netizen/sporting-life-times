import importlib.util
import json
import tempfile
import unittest
from pathlib import Path

spec = importlib.util.spec_from_file_location(
    "efficiency_publication", Path(__file__).resolve().parents[1] / "scripts" / "verify_cbb_efficiency_publication.py"
)
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)


class EfficiencyPublicationTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        (self.root / "data").mkdir()
        self.snapshots = {
            gender: {"season": "2026-27", "gender": gender, "teams": [
                {"team_id": "1", "games": 3, "offense_rank": 2, "defense_rank": 1, "adj_o": 112.4, "adj_d": 88.1}
            ]}
            for gender in mod.FILES
        }
        for gender in mod.FILES:
            self.save(gender)

    def save(self, gender):
        (self.root / mod.FILES[gender]).write_text(json.dumps(self.snapshots[gender]), encoding="utf-8")

    def test_both_editions_validate(self):
        mod.verify(self.root)
        mod.verify(self.root, "https://example.test", read_public=lambda _, p, __: self.snapshots[next(g for g in mod.FILES if mod.FILES[g] == p)])

    def test_missing_feed_blocks_stage(self):
        (self.root / mod.FILES["women"]).unlink()
        with self.assertRaises(FileNotFoundError):
            mod.verify(self.root)

    def test_unranked_feed_blocks_stage(self):
        self.snapshots["men"]["teams"][0]["defense_rank"] = None
        self.save("men")
        with self.assertRaisesRegex(ValueError, "No verified offensive and defensive ratings"):
            mod.verify(self.root)

    def test_stale_public_payload_not_success(self):
        def serve(_, path, __):
            gender = next(g for g in mod.FILES if mod.FILES[g] == path)
            return {**self.snapshots[gender], "as_of": "prior"}
        with self.assertRaisesRegex(ValueError, "differs from this deployment"):
            mod.verify(self.root, "https://example.test", attempts=1, read_public=serve)
