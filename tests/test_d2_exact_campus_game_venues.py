import copy
import json
from pathlib import Path
import unittest

from scripts.d2_verified_venue_recovery import apply_verified_venue_batch

ROOT = Path(__file__).resolve().parents[1]
BATCH = json.loads((ROOT / "data/d2-near-term-campus-venues-2026-27.json").read_text(encoding="utf-8"))


class CampusGameVenueTest(unittest.TestCase):
    def game(self, row):
        return dict(id=row["id"], date=row["date"], away=row["away"], home=row["home"],
                    neutral=False, status="scheduled", away_score=None, home_score=None,
                    start_time="7:30 PM ET", pred_home_pct=57)

    def test_exact_integration_preserves_game_identity_roles_and_model(self):
        self.assertEqual([len(BATCH[k]) for k in ("men", "women")], [20, 14])
        for gender in ("men", "women"):
            games = [self.game(r) for r in BATCH[gender].values()]
            original = copy.deepcopy(games)
            report = apply_verified_venue_batch(gender, games, BATCH)
            self.assertEqual(sum(report.values()), len(games))
            self.assertFalse(report.get("rejected"))
            for g, prior in zip(games, original):
                row = BATCH[gender][g["id"]]
                self.assertEqual(g["venue"], row["venue"])
                self.assertEqual(g["venue_source_url"], row["source_url"])
                self.assertEqual({k: v for k, v in g.items() if not k.startswith("venue")}, prior)

    def test_rejects_other_edition_date_role_venue_and_nonexact_url(self):
        for kind in ("official_winona_campus_event", "official_tampa_athletics_calendar"):
            row = next(row for row in BATCH["men"].values() if row["kind"] == kind)
            mutations = [
                {"date_as_posted": "2027-02-28"},
                {"source_school": row["away"], "source_role": "away"},
                {"venue": "Other Arena · " + row["venue_city"]},
                {"source_url": row["source_url"] + "?unverified=1"},
                {"source_url": "https://another.example/"}, {"date": "2027-02-28"},
            ]
            for changes in mutations:
                game = self.game(row)
                bad = {"season": "2026-27", "men": {row["id"]: {**row, **changes}}}
                self.assertEqual(apply_verified_venue_batch("men", [game], bad), {"rejected": 1})
                self.assertNotIn("venue", game)
            wrong_edition = {"season": "2026-27", "women": {row["id"]: row}}
            self.assertEqual(apply_verified_venue_batch("women", [self.game(row)], wrong_edition), {"rejected": 1})
            self.assertEqual(apply_verified_venue_batch("men", [{**self.game(row), "neutral": True}], BATCH), {"rejected": 1})

    def test_never_replaces_existing_or_ambiguous_game(self):
        row = next(iter(BATCH["men"].values()))
        existing = {**self.game(row), "venue": "Independently verified location"}
        self.assertEqual(apply_verified_venue_batch("men", [existing], BATCH), {"already_named": 1})
        self.assertEqual(existing["venue"], "Independently verified location")
        first, duplicate = self.game(row), {**self.game(row), "id": "another-id"}
        self.assertEqual(apply_verified_venue_batch("men", [first, duplicate], BATCH), {"ambiguous_fixture": 1})
