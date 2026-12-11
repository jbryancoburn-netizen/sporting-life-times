"""Reviewed Dec. 10 finals and Dec. 11 cross-division fixtures."""
import json
import unittest
from datetime import date
from pathlib import Path

from scripts.d2_cross_division_games import collect
from scripts.d2_verified_records import record_results


FINALS = {
    "men": {
        "6676589": ("missouri-western", 67, 109, True),
        "6662204": ("lincoln-mo", 67, 99, True),
        "6677417": ("san-francisco-state", 59, 96, True),
    },
    "women": {
        "6646015": ("montana-state-university-billings", 53, 90, True),
        "6646911": ("california-state-university-san-marcos", 35, 68, False),
    },
}
FIXTURES = {
    "men": {
        "6665255": ("montana-state-billings", "9:00 PM ET", "Alterowitz Gymnasium"),
        "6679071": ("saint-martin-s", "9:00 PM ET", "Marcus Pavilion"),
    },
    "women": {
        "6659678": ("saint-michael-s-college", "6:00 PM ET", "Ross Sports Center"),
        "6659328": ("rockhurst-university", "6:15 PM ET", "Mason-Halpin Field House"),
        "6649565": ("shippensburg-university-of-pennsylvania", "7:00 PM ET", "UPMC Events Center"),
    },
}


class CrossDivisionDecemberTest(unittest.TestCase):
    def test_compiles_without_entering_retro_or_conference_records(self):
        evidence = json.loads(
            Path("data/d2-cross-division-2026-27.json").read_text()
        )
        for gender in ("men", "women"):
            with self.subTest(gender=gender):
                ids = {v[0] for v in (*FINALS[gender].values(), *FIXTURES[gender].values())}
                teams = {school: {"id": school, "d2_confirmed": True} for school in ids}
                _, outside = collect(teams, {}, evidence, gender, date(2026, 12, 31))
                games = {g["id"]: g for g in outside}
                for ident in set(FINALS[gender]) | set(FIXTURES[gender]):
                    self.assertEqual(sum(g["id"] == ident for g in outside), 1, ident)
                    game = games[ident]
                    self.assertIs(game["elo_eligible"], False)
                    self.assertIs(game["conference_game"], False)
                    self.assertIs(game["nonmember_opponent"], True)
                    self.assertNotIn("pred_home_pct", game)
                    self.assertTrue(game["venue_source_url"].startswith("https://"))
                    self.assertEqual(len(set(game["official_schedule_sources"])), 2)
                for ident, (school, away, home, counts) in FINALS[gender].items():
                    game = games[ident]
                    self.assertEqual(game["date"], "2026-12-10")
                    self.assertEqual(game["status"], "final")
                    self.assertIn(school, (game["away"], game["home"]))
                    self.assertEqual((game["away_score"], game["home_score"]), (away, home))
                    self.assertIs(game["counts_overall"], counts)
                    self.assertTrue(game["official_box_url"].startswith("https://"))
                    w, l = record_results(teams, [], [game])
                    self.assertEqual(w[school] + l[school], int(counts))
                for ident, (school, time, venue) in FIXTURES[gender].items():
                    game = games[ident]
                    self.assertEqual(game["date"], "2026-12-11")
                    self.assertIn(school, (game["away"], game["home"]))
                    self.assertIn(venue, game["venue"])
                    self.assertEqual(game["start_time"], time)
                    if game["status"] == "scheduled":
                        self.assertIs(game["counts_overall"], False)
                        self.assertIsNone(game["away_score"])
                        self.assertIsNone(game["home_score"])
                if gender == "women":
                    self.assertIs(games["6649565"]["exhibition"], True)
                    self.assertIs(games["6649565"]["counts_overall"], False)


if __name__ == "__main__":
    unittest.main()
