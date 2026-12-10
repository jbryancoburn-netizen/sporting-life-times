"""Keep two independently verified Lackawanna guest finals as overall only."""
from datetime import date
import json
from pathlib import Path
from unittest import TestCase

from scripts.d2_cross_division_games import PROVISIONAL_2026_27, collect
from scripts.d2_verified_records import record_results

OVERLAY = Path(__file__).resolve().parents[1] / "data/d2-cross-division-2026-27.json"
GUEST = "lackawanna-college"
ROBERTS = "roberts-wesleyan-university"
QUEENS = "queens-college-new-york"
EXPECTED = {
    "d2outside-2026-women-lackawanna-roberts-wesleyan-1109":
    ("2026-11-09", ROBERTS, 56, 85, "7:00 PM ET", "Voller Athletic Center · Rochester, NY"),
    "d2outside-2026-women-lackawanna-queens-ny-1118":
    ("2026-11-18", QUEENS, 42, 79, "6:00 PM ET", "South Gym, Fitzgerald Gymnasium · Flushing, NY"),
}


class TestLackawannaGuestHistory(TestCase):
    def setUp(self):
        self.manifest = json.loads(OVERLAY.read_text())
        self.manifest["women"]["games"] = [g for g in self.manifest["women"]["games"] if g["id"] in EXPECTED]
        self.teams = {
            GUEST: dict(d2_confirmed=False, not_eligible_for_dii_elo=True, membership_source=PROVISIONAL_2026_27[GUEST]),
            ROBERTS: dict(d2_confirmed=True), QUEENS: dict(d2_confirmed=True),
        }

    def collect(self, games=None):
        return collect(self.teams, games or {}, self.manifest, "women", date(2026, 12, 9))

    def test_scores_and_sites_without_a_second_lackawanna_identity(self):
        outside_teams, matches = self.collect()
        self.assertEqual(outside_teams, {})
        self.assertEqual({g["id"] for g in matches}, set(EXPECTED))
        for g in matches:
            self.assertEqual(g["away"], GUEST)
            self.assertEqual(tuple(g[key] for key in ("date", "home", "away_score", "home_score", "start_time", "venue")),
                             EXPECTED[g["id"]])
            self.assertIs(g["elo_eligible"], False)
            self.assertIs(g["conference_game"], False)
        w, l = record_results(self.teams, (), matches)
        self.assertEqual(dict(w), {ROBERTS: 1, QUEENS: 1})
        self.assertEqual(dict(l), {})

    def test_december_return_fixture_is_not_deduped_as_november(self):
        rematch = {"id": "6648154", "away": QUEENS, "home": GUEST, "date": "2026-12-02", "status": "final"}
        self.assertEqual(len(self.collect({"6648154": rematch})[1]), 2)

    def test_exact_duplicate_and_noncanonical_membership_are_held(self):
        old = {"id": "other-source", "away": ROBERTS, "home": GUEST, "date": "2026-11-09"}
        self.assertEqual(len(self.collect({"other-source": old})[1]), 1)
        self.teams[GUEST]["membership_source"] = "https://example.com"
        self.assertEqual(self.collect(), ({}, []))
