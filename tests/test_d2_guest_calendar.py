import datetime as dt
import json
import pathlib
import unittest

from scripts.d2_guest_calendar import GUEST, apply_guest_schedule

ROOT = pathlib.Path(__file__).resolve().parents[1]
EVIDENCE = json.loads((ROOT / "data/d2-lackawanna-calendar-2026-27.json").read_text())


class GuestScheduleTests(unittest.TestCase):
    def setUp(self):
        self.today = dt.date(2026, 12, 8)
        self.games = {}
        self.teams = {GUEST: {"not_eligible_for_dii_elo": True}}
        for gender in ("men", "women"):
            for game in EVIDENCE[gender]:
                for team in (game["home"], game["away"]):
                    if team != GUEST:
                        self.teams[team] = {"d2_confirmed": True}

    def apply(self, gender="men", today=None):
        return apply_guest_schedule(gender, self.games, self.teams, today or self.today, EVIDENCE)

    def test_separate_editions_and_deduplication(self):
        for gender, ident, clock in (("men", "6677691", "3:00 PM ET"),
                                      ("women", "6657471", "1:00 PM ET")):
            self.games.clear()
            self.assertEqual(self.apply(gender)["created"], 20)
            self.assertEqual(self.apply(gender)["created"], 0)
            self.assertEqual(self.games[ident]["start_time"], clock)
            self.assertEqual(self.games[ident]["venue"], "Nelson Field House · Bloomsburg, PA")
            self.assertEqual(len({(g["date"], g["away"], g["home"]) for g in self.games.values()}), 20)
            for game in self.games.values():
                self.assertFalse(game["elo_eligible"])
                self.assertFalse(game["conference_game"])
                self.assertTrue(game["nonmember_opponent"])

    def test_existing_final_preserves_id_scores_and_tip(self):
        self.games["6679010"] = dict(id="6679010", ncaa_id="6679010", date="2026-12-15",
            away=GUEST, home="california-pa", status="final", away_score=52, home_score=79,
            start_time="5:05 PM ET", neutral=False)
        counts = self.apply(today=dt.date(2026, 12, 16))
        self.assertEqual(counts["matched"], 1)
        game = self.games["6679010"]
        self.assertEqual((game["status"], game["away_score"], game["home_score"]), ("final", 52, 79))
        self.assertEqual(game["start_time"], "5:05 PM ET")
        self.assertEqual(game["venue"], "Convocation Center · California, PA")
        self.assertEqual([g for g in self.games.values() if g["date"] == "2026-12-15"], [game])

    def test_does_not_overwrite_bound_ncaa_id_or_recreate_past_games(self):
        self.games["6679010"] = dict(id="6679010", ncaa_id="6679010", date="2026-12-16",
            away=GUEST, home="california-pa", status="scheduled")
        self.assertEqual(self.apply()["held"], 1)
        self.assertEqual(self.games["6679010"]["date"], "2026-12-16")
        self.games.clear()
        self.assertEqual(self.apply(today=dt.date(2027, 3, 1))["created"], 0)

    def test_unknown_venue_stays_blank_and_unrelated_games_are_untouched(self):
        unaffected = dict(id="local", date="2026-12-15", home="gannon", away="kutztown")
        self.games["local"] = unaffected.copy()
        self.apply()
        self.assertEqual(self.games["local"], unaffected)
        shepherd = next(g for g in self.games.values() if g["date"] == "2027-02-20")
        self.assertEqual(shepherd.get("venue"), None)

    def test_no_guests_if_membership_status_changes(self):
        self.teams[GUEST]["not_eligible_for_dii_elo"] = False
        self.assertEqual(self.apply()["created"], 0)


if __name__ == "__main__":
    unittest.main()
