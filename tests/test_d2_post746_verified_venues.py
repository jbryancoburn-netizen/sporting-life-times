"""Exact and fail-closed regression tests for independently checked DII venues."""
from copy import deepcopy
import json
import os
from pathlib import Path
import sys
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
from d2_verified_venue_recovery import apply_verified_venue_batch, exact

BATCH = json.loads((ROOT / "data/d2-post746-verified-venues-2026-27.json").read_text())
VENUE_FIELDS = {"venue", "venue_city", "venue_source_url", "venue_method", "venue_facility_source_url", "venue_corroboration_url"}


def fixture(row, **overrides):
    return dict(id=row["id"], date=row["date"], away=row["away"], home=row["home"],
                venue="", neutral=row["source_role"] == "neutral", status="scheduled",
                start_time="10:30 PM ET", away_score=None, home_score=None, conference_game=False,
                pred_home_pct=43.1, retro_mens_pick={"archived": True, "home_win_pct": 41.9},
                **overrides)


class ReviewedVenueBatch(unittest.TestCase):
    def test_update_is_additive_only(self):
        for edition, count in [("men", 4), ("women", 5)]:
            rows = list(BATCH[edition].values())
            games = [fixture(row) for row in rows]
            before = deepcopy(games)
            summary = apply_verified_venue_batch(edition, games, BATCH)
            self.assertEqual(sum(summary.values()), count)
            for row, previous, updated in zip(rows, before, games):
                self.assertEqual(updated["venue"], row["venue"])
                self.assertEqual(updated["venue_source_url"], row["source_url"])
                self.assertEqual({k:v for k,v in previous.items() if k not in VENUE_FIELDS},
                                 {k:v for k,v in updated.items() if k not in VENUE_FIELDS})
            self.assertEqual(apply_verified_venue_batch(edition, games, BATCH), {"already_named": count})

    def test_rejects_wrong_date_gender_or_site_role(self):
        for edition in ("men", "women"):
            for row in BATCH[edition].values():
                with self.subTest(edition=edition, contest=row["id"]):
                    out = "men" if edition == "women" else "women"
                    base = fixture(row)
                    self.assertIsNone(exact(base, row, out))
                    self.assertIsNone(exact(dict(base, date="2026-12-21"), row, edition))
                    self.assertIsNone(exact(dict(base, neutral=not base["neutral"]), row, edition))
                    self.assertIsNone(exact(dict(base, status="postponed"), row, edition))
                    self.assertIsNone(exact(base, dict(row, source_url="https://example.org/"), edition))

    def test_prevents_duplicates_and_preserves_existing_alternatives(self):
        row = BATCH["men"]["6675653"]
        g = fixture(row)
        self.assertEqual(apply_verified_venue_batch("men", [g, dict(g, id="alias")], BATCH),
                         {"ambiguous_fixture": 1})
        self.assertEqual(apply_verified_venue_batch("men", [g, dict(g)], BATCH),
                         {"ambiguous_fixture": 2})
        g["venue"] = "A named court already reported · Dahlonega, GA"
        self.assertEqual(apply_verified_venue_batch("men", [g], BATCH), {"already_named": 1})
        self.assertTrue(g["venue"].startswith("A named court"))

    def test_does_not_mutate_final_scores(self):
        for row in BATCH["men"].values():
            g = fixture(row)
            g.update(status="final", away_score=72, home_score=53, verified=True)
            apply_verified_venue_batch("men", [g], BATCH)
            self.assertEqual((g["away"], g["away_score"], g["home"], g["home_score"]),
                             (row["away"],72,row["home"],53))

    @unittest.skipUnless(os.environ.get("D2_VERIFIED_VENUE_LIVE_FIXTURES"), "locally captured live snapshots only")
    def test_replay_public_datasets_keeps_entire_non_venue_data(self):
        box = Path(os.environ["D2_VERIFIED_VENUE_LIVE_FIXTURES"])
        for edition, count in [("men", 4), ("women", 5)]:
            d = json.loads((box / f"live-{edition}.json").read_text())
            rows = d["games"] + d["outside_dii"]["games"]
            before = deepcopy(rows)
            summary = apply_verified_venue_batch(edition, rows, BATCH)
            self.assertEqual(sum(summary.values()), count)
            applied = []
            for a, b in zip(before, rows):
                if a != b:
                    self.assertIn(b["id"], BATCH[edition])
                    self.assertEqual(b["venue"], BATCH[edition][b["id"]]["venue"])
                    self.assertEqual({k:v for k,v in a.items() if k not in VENUE_FIELDS},
                                     {k:v for k,v in b.items() if k not in VENUE_FIELDS})
                    applied.append(b["id"])
            self.assertEqual(len(applied), count)


if __name__ == "__main__":
    unittest.main()
