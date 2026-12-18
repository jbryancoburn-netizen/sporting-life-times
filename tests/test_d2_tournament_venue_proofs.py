import copy
import json
from pathlib import Path
import unittest

from scripts.d2_tournament_venue_proofs import patch_tournament_sites


class TournamentProofTest(unittest.TestCase):
    def setUp(self):
        self.g={"id":"a","date":"2026-12-19","away":"angelo","home":"uccs",
                "status":"scheduled","neutral":False,"venue":""}
        self.r={**self.g,"date":"2026-12-18","old_date":"2026-12-19",
                "arena":"South Point Arena","city":"Las Vegas, NV","neutral":True,
                "tournament":"Holiday Hoops","start_time":"2:15 PM ET",
                "source_url":"https://www.sporttours.net/d2-basketball",
                "corroborating_urls":["https://angelosports.com/sports/mens-basketball/schedule/2026-27",
                                      "https://gomountainlions.com/sports/mens-basketball/schedule/2026-27"]}
    def check(self, g, others=None):
        return patch_tournament_sites("men", {"a":g,**(others or {})},
                                      {"season":"2026-27","men":[self.r]})

    def test_moved_neutral_game_uses_two_school_tipoff(self):
        g=dict(self.g)
        self.assertEqual(self.check(g),{"dates_corrected":1,"site_roles_corrected":1,"venues_confirmed":1})
        self.assertEqual((g["venue"],g["date"],g["start_time"],g["neutral"]),
                         ("South Point Arena · Las Vegas, NV","2026-12-18","2:15 PM ET",True))

    def test_never_mutates_final_or_named_venue_conflict(self):
        self.assertEqual(self.check(dict(self.g,status="final")),{})
        g=dict(self.g,venue="Different known fieldhouse · Las Vegas, NV")
        self.assertEqual(self.check(g),{"held_conflicts":1})
        self.assertEqual(g["date"],"2026-12-19")

    def test_holds_duplicate_or_insufficient_date_sources(self):
        self.assertEqual(self.check(dict(self.g),{"b":dict(self.g,id="b",date=self.r["date"])}),
                         {"held_conflicts":1})
        self.r["corroborating_urls"].pop()
        self.assertEqual(self.check(dict(self.g)),{"held_conflicts":1})


class ExactNeutralProofTest(unittest.TestCase):
    def setUp(self):
        self.evidence = json.loads(
            (Path(__file__).resolve().parents[1] / "data/d2-tournament-venue-proofs-2026-27.json").read_text()
        )
        self.rows = {gender: {r["id"]: r for r in self.evidence[gender]
                              if r.get("proof_type") == "exact_neutral_event"}
                     for gender in ("men", "women")}

    def fixture(self, row, **changes):
        return {**{k: row[k] for k in ("id", "date", "away", "home")},
                "venue": "", "neutral": False, "status": "scheduled",
                "start_time": "3:37 PM ET", "away_score": None, "home_score": None,
                "retro_mens_pick": {"home_win_pct": 58.1}, **changes}

    def patch(self, gender, row, fixture, others=None):
        return patch_tournament_sites(gender, {row["id"]: fixture, **(others or {})},
                                      {"season": "2026-27", gender: [row]})

    def test_registered_fixtures_apply_without_retiming_or_changing_results(self):
        self.assertEqual([len(self.rows[g]) for g in ("men","women")], [8, 6])
        for gender, cases in self.rows.items():
            for row in cases.values():
                with self.subTest(gender=gender, game=row["id"]):
                    fixture = self.fixture(row)
                    before = copy.deepcopy(fixture)
                    counts = self.patch(gender, row, fixture)
                    for key in ("id", "date", "away", "home", "start_time", "status", "away_score",
                                "home_score", "retro_mens_pick"):
                        self.assertEqual(fixture[key], before[key])
                    self.assertEqual(counts.get("venues_confirmed"), 1)
                    self.assertEqual(fixture["venue"], f'{row["arena"]} · {row["city"]}')
                    self.assertEqual(fixture["venue_source_url"], row["source_url"])
                    self.assertEqual(fixture["neutral"], bool(row.get("neutral_participant_proofs")))
                    self.assertNotIn("venues_confirmed", self.patch(gender, row, fixture))

    def test_allowlist_checks_exact_source_path_arena_and_corroborator(self):
        row = self.rows["men"]["6676993"]
        changes = [
            {"source_url": row["source_url"] + "&wrong=1"},
            {"source_url": "https://saintleolions.com/"},
            {"corroborating_urls": ["https://example.org/game"]},
            {"city": "Tampa, FL"},
            {"arena": "Another University Gym"},
        ]
        for change in changes:
            with self.subTest(change=change):
                fixture = self.fixture(row)
                self.assertEqual(self.patch("men", {**row, **change}, fixture), {})
                self.assertEqual(fixture["venue"], "")
                self.assertFalse(fixture["neutral"])

    def test_requires_two_exact_independent_participants_to_change_role(self):
        row = copy.deepcopy(self.rows["men"]["6676993"])
        row["neutral_participant_proofs"][row["away"]]["opponent"] = "other"
        fixture = self.fixture(row)
        self.assertEqual(self.patch("men", row, fixture),
                         {"venues_confirmed": 1, "site_roles_held": 1})
        self.assertFalse(fixture["neutral"])
        self.assertNotIn("neutral_source_urls", fixture)

    def test_holds_nonidentical_duplicate_completed_and_better_source(self):
        row = self.rows["women"]["6659068"]
        self.assertEqual(self.patch("women", row, self.fixture(row, date="2026-12-19")), {})
        self.assertEqual(self.patch("women", row, self.fixture(row, home="other")), {})
        self.assertEqual(self.patch("women", row, self.fixture(row, status="final")), {})
        self.assertEqual(self.patch("women", row, self.fixture(row, conference_game=True)), {})
        self.assertEqual(self.patch("women", row, self.fixture(row, away_score=17)), {})
        self.assertEqual(self.patch("women", row, self.fixture(row, venue="Another Gym · Miami, FL")),
                         {"held_conflicts": 1})
        self.assertEqual(self.patch("women", row, self.fixture(row), {
            "other": self.fixture(row, id="other", away=row["home"], home=row["away"]),
        }), {"held_conflicts": 1})

class TampaNeutralProofTest(unittest.TestCase):
    def setUp(self):
        self.g = dict(id="6676206", ncaa_id="6676206", date="2026-12-19", away="eckerd",
                      home="northwood", status="scheduled", neutral=False,
                      start_time="6:30 PM ET", venue="", elo_eligible=True,
                      source_url="https://www.ncaa.com/game/6676206")
        self.original = dict(away="eckerd", home="northwood", neutral=False,
                             tipoff="2026-12-19T23:30:00+00:00", model="d2-men-retro-v1",
                             home_win_pct=48.6, home_margin=-0.5,
                             captured_at="2026-12-17T06:01:05.149375+00:00")

    def apply(self, rows, gender="men"):
        return patch_tournament_sites(gender, rows, {"season":"2026-27"})

    def test_corrects_neutral_in_replay_without_inventing_court_or_changing_final(self):
        g = {**self.g, "status":"final", "away_score":70, "home_score":66}
        self.assertEqual(self.apply({g["id"]:g}).get("site_roles_corrected"), 1)
        self.assertTrue(g["neutral"])
        self.assertEqual((g["venue"],g["venue_city"]), ("","Tampa, FL"))
        self.assertEqual((g["away_score"],g["home_score"]), (70,66))
        self.assertEqual(len(g["neutral_source_urls"]), 2)

    def test_does_not_change_wrong_fixtures(self):
        for wrong in ({"date":"2026-12-18"}, {"home":"other"}, {"ncaa_id":"other"},
                      {"status":"postponed"}, {"venue_city":"Miami, FL"}, {"conference_game":True}):
            g = {**self.g, **wrong}
            self.apply({g["id"]:g})
            self.assertFalse(g["neutral"])
        self.apply({self.g["id"]:self.g,"dup":{**self.g,"id":"dup"}})
        self.apply({self.g["id"]:self.g}, "women")
        self.assertFalse(self.g["neutral"])

    def test_carries_exact_old_forecast_without_generating_replacement(self):
        from datetime import datetime
        from scripts.d2_mens_retro_forecasts import publish
        h = self.g["id"]
        g = {**self.g}
        self.apply({h:g})
        teams = {"eckerd":{}, "northwood":{}}
        publish({h:g}, teams, {"games":[{**self.g,"retro_mens_pick":self.original}]},
                datetime.fromisoformat("2026-12-18T20:00:00+00:00"), 20, 65)
        self.assertEqual(g["retro_mens_prior_site_pick"], self.original)
        self.assertNotIn("retro_mens_pick",g)
        final = {**self.g,"status":"final","away_score":70,"home_score":68}
        self.apply({h:final})
        publish({h:final}, teams, {"games":[g]}, datetime.fromisoformat("2026-12-20T03:00:00+00:00"), 20, 65)
        self.assertEqual(final["retro_mens_prior_site_pick"], self.original)
        self.assertNotIn("retro_mens_pick",final)


if __name__ == "__main__":
    unittest.main()
