"""Regression tests for source-backed RETRO home-court verification."""
import json
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from mbb_verified_home_sites import apply_verified_home_sites


class VerifiedHomeSiteTests(unittest.TestCase):
    def setUp(self):
        self.fixture = {"date": "2026-11-08", "away_id": "ncaa:2", "home_id": "ncaa:1",
                        "venue_verification": "unverified"}
        self.crosswalk = {"teams": [
            {"id": "ncaa:1", "espn_id": "111"},
            {"id": "ncaa:2", "espn_id": "222"}]}
        self.sites = {"games": {"2026-11-08|222|111": {
            "arena": "The Home Arena", "neutral": False,
            "verification": "exact_official_game_site",
            "source": "https://school.example.edu/schedule"}}, "conflict_keys": []}
        self.registry = {"teams": {"111": {
            "home_arena": "The Home Arena",
            "home_arena_source": "https://school.example.edu/arena"}}}

    def check(self, fixture=None):
        fixtures = [fixture or dict(self.fixture)]
        result = apply_verified_home_sites(fixtures, self.crosswalk, self.sites, self.registry)
        return fixtures[0], result

    def test_verified_exact_match(self):
        g, c = self.check()
        self.assertEqual(g["venue_verification"], "verified_home")
        self.assertEqual(c["verified_home"], 1)
        self.assertEqual(g["venue_evidence_key"], "2026-11-08|222|111")

    def test_official_city_and_state_prefix_match(self):
        self.sites["games"]["2026-11-08|222|111"].update(city="High Point", state="NC")
        self.registry["teams"]["111"]["home_arena"] = "High Point, N.C. The Home Arena"
        self.assertEqual(self.check()[0]["venue_verification"], "verified_home")

    def test_traditional_state_label_in_fixture(self):
        self.sites["games"]["2026-11-08|222|111"].update(city="West Haven", state="Conn")
        self.registry["teams"]["111"]["home_arena"] = "West Haven, Conn. The Home Arena"
        self.assertEqual(self.check()[0]["venue_verification"], "verified_home")

    def test_same_arena_name_in_different_city_fails_closed(self):
        self.sites["games"]["2026-11-08|222|111"].update(city="High Point", state="NC")
        self.registry["teams"]["111"]["home_arena"] = "Greensboro, N.C. The Home Arena"
        self.assertEqual(self.check()[0]["venue_verification"], "unverified")

    def test_same_arena_name_in_different_state_fails_closed(self):
        self.sites["games"]["2026-11-08|222|111"].update(city="Springfield", state="IL")
        self.registry["teams"]["111"]["home_arena"] = "Springfield, MO The Home Arena"
        self.assertEqual(self.check()[0]["venue_verification"], "unverified")

    def test_neutral_never_receives_home_edge(self):
        self.sites["games"]["2026-11-08|222|111"]["neutral"] = True
        g, c = self.check()
        self.assertEqual(g["venue_verification"], "verified_neutral")
        self.assertEqual(c["neutral_site"], 1)

    def test_mismatched_arena_fails_closed(self):
        self.sites["games"]["2026-11-08|222|111"]["arena"] = "Another Arena"
        g, c = self.check()
        self.assertEqual(g["venue_verification"], "unverified")
        self.assertEqual(c["unverified_arena"], 1)

    def test_changed_opponents_fail_closed(self):
        g, c = self.check({**self.fixture, "away_id": "ncaa:999"})
        self.assertEqual(g["venue_verification"], "unverified")

    def test_conflicted_site_fails_closed(self):
        self.sites["conflict_keys"].append("2026-11-08|222|111")
        g, c = self.check()
        self.assertEqual(g["venue_verification"], "unverified")
        self.assertEqual(c["conflicting_site"], 1)

    def test_old_verified_evidence_cleared_after_date_change(self):
        g = {**self.fixture, "date": "2026-11-09",
             "venue_verification": "verified_home",
             "venue_evidence_method": "official_fixture_home_arena_match",
             "venue_source_url": "https://old.example.edu/game",
             "venue_evidence_key": "2026-11-08|222|111"}
        actual, c = self.check(g)
        self.assertEqual(actual["venue_verification"], "unverified")
        self.assertNotIn("venue_source_url", actual)
        self.assertEqual(c["old_evidence_cleared"], 1)

    def test_separately_verified_manual_site_preserved(self):
        g = {**self.fixture, "venue_verification": "verified_neutral",
             "venue_source_url": "https://other.example.edu/fixture"}
        actual, c = self.check(g)
        self.assertEqual(actual["venue_verification"], "verified_neutral")
        self.assertEqual(c["unchanged_manual"], 1)

    def test_unverified_source_url_is_rejected(self):
        self.sites["games"]["2026-11-08|222|111"]["source"] = "http://not-verified.test"
        actual, _ = self.check()
        self.assertEqual(actual["venue_verification"], "unverified")

    def test_idempotent_on_same_verified_fixture(self):
        first, c1 = self.check()
        second, c2 = self.check(first)
        self.assertEqual(first, second)
        self.assertEqual(c1["verified_home"], c2["verified_home"])

    def test_real_pretipoff_evidence_survives_a_forecast_refresh(self):
        data = Path(__file__).resolve().parents[1] / "data"
        def load(name):
            return json.loads((data / name).read_text())
        fixtures = load("ncaam-2026-27-upcoming-forecasts.json")["games"]
        archive = load("retro-pregame-archive-2026-27.json")["predictions"]
        crosswalk = load("ncaam-2026-27-espn-team-crosswalk.json")
        for event_id, arena, site_key in [
            ("espn:401921883", "The Barn by Blue Cross and Blue Shield of Minnesota", "2026-12-08|356|135"),
            ("espn:401917563", "Jenny Craig Pavilion", "2026-12-08|30|301"),
        ]:
            with self.subTest(event=event_id):
                game = next(row for row in fixtures if row["id"] == event_id).copy()
                args = (crosswalk, {"games": {}}, {}, archive)
                apply_verified_home_sites([game], *args)
                self.assertEqual(game["venue_verification"], "verified_home")
                self.assertEqual(game["venue_arena"], arena)
                self.assertTrue(game["venue_source_url"].startswith("https://"))
                verified = game.copy()
                apply_verified_home_sites([game], *args)
                self.assertEqual(game, verified)
                game["date"] = "2026-12-09"
                apply_verified_home_sites([game], *args)
                self.assertEqual(game["venue_verification"], "unverified")
                self.assertNotIn("venue_source_url", game)
                game = verified.copy()
                site = {"neutral": True, "arena": "New Neutral Arena", "source": "https://school.example.edu/correction",
                        "verification": "exact_official_game_site"}
                apply_verified_home_sites([game], crosswalk, {"games": {site_key: site}}, {}, archive)
                self.assertEqual(game["venue_verification"], "verified_neutral")
                self.assertEqual(game["venue_arena"], "New Neutral Arena")
                apply_verified_home_sites([game], crosswalk, {"conflict_keys": [site_key]}, {}, archive)
                self.assertEqual(game["venue_verification"], "unverified")
                self.assertNotIn("venue_source_url", game)


if __name__ == "__main__":
    unittest.main()
