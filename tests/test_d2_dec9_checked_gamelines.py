"""Regression coverage for date- and source-bound Dec. 9 DII fixtures."""
from copy import deepcopy
from datetime import date
from pathlib import Path
import json
import unittest

from scripts.d2_cross_division_games import collect
from scripts.d2_verified_records import publish_overall_records
from scripts.d2_verified_schedule_recovery import apply_verified_league_labels

DATA = Path(__file__).resolve().parents[1] / "data"
DAY = "2026-12-09"
TODAY = date(2026, 12, 10)
LEAGUE = json.loads((DATA / "d2-verified-schedule-recovery-2026-27.json").read_text())
OUTSIDE = json.loads((DATA / "d2-cross-division-2026-27.json").read_text())


def sac(exact_alias=True):
    evidence = {
        "conference_labels": [x for x in LEAGUE["men"]["conference_labels"]
                              if x["date"] == DAY and x["league"] == "SAC"]
    }
    games, teams = {}, {}
    for r in evidence["conference_labels"]:
        ident = r.get("ncaa_id", r["id"])
        key = r["id"] if exact_alias else ident
        g = {k: r[k] for k in ("away", "home", "date", "away_score", "home_score")}
        g.update(id=key, ncaa_id=ident, status="final", verified=True,
                 elo_eligible=True, neutral=False, retro_mens_pick={"captured_at": "2026-12-08T22:00:00Z"})
        games[key] = g
        for member in (g["away"], g["home"]):
            teams[member] = {"d2_confirmed": True, "conference": "SAC"}
    return games, teams, evidence


class VerifiedDec9Fixtures(unittest.TestCase):
    def test_exact_league_results_set_only_flags_and_evidence(self):
        for preserve_calendar_key in [True, False]:
            with self.subTest(calendar_key=preserve_calendar_key):
                games, teams, evidence = sac(preserve_calendar_key)
                self.assertEqual(len(games), 5)
                original = deepcopy(games)
                self.assertEqual(apply_verified_league_labels(games, teams, evidence), 5)
                for k, g in games.items():
                    self.assertIs(g["conference_game"], True)
                    self.assertTrue(g["conference_game_sources"][1].startswith("https://thesac.com/boxscore.aspx?"))
                    self.assertEqual({f:v for f,v in g.items() if not f.startswith("conference_game")}, original[k])
                self.assertEqual(apply_verified_league_labels(games, teams, evidence), 0)

    def test_conflict_in_scores_or_duplicate_ncaa_key_does_not_set_label(self):
        games, teams, evidence = sac()
        alias = next(r for r in evidence["conference_labels"] if "ncaa_id" in r)
        games[alias["ncaa_id"]] = dict(games[alias["id"]], id=alias["ncaa_id"])
        games["6665410"]["home_score"] += 1
        self.assertEqual(apply_verified_league_labels(games, teams, evidence), 3)
        for key in (alias["id"], alias["ncaa_id"], "6665410"):
            self.assertNotIn("conference_game", games[key])

    def test_ten_league_rows_cover_two_editions(self):
        for gender, long_name, ids in (
            ("men", "SAC", {"6665410", "6675622", "6675801", "6676035", "6676865"}),
            ("women", "South Atlantic Conference", {"6656424", "6657216", "6657917", "6657942", "6659894"}),
        ):
            fixtures = [x for x in LEAGUE[gender]["conference_labels"]
                        if x["date"] == DAY and x["league"] == long_name]
            self.assertEqual({x.get("ncaa_id", x["id"]) for x in fixtures}, ids)
            self.assertTrue(all(len(x["evidence"]) == 2 for x in fixtures))

    def test_outside_finals_do_not_gain_dii_elo_or_count_exhibitions(self):
        checked = {
            "men": {
                "6652899": ("barry", None), "6675819": ("usc-aiken", "W"),
                "6676328": ("wayne-state-mi", "W"), "6671411": ("indianapolis", "L"),
                "6675715": ("southern-wesleyan", "W"), "6679643": ("western-oregon", "L"),
            },
            "women": {
                "6657194": ("barry-university", "W"),
                "6646108": ("grand-valley-state-university", "L"),
            },
        }
        for gender, fixtures in checked.items():
            with self.subTest(gender=gender):
                teams = {team: {"id": team, "d2_confirmed": True, "w": 0, "l": 0, "elo": 1500}
                         for team, _ in fixtures.values()}
                test_source = deepcopy(OUTSIDE)
                test_source[gender]["games"] = [g for g in test_source[gender]["games"] if g["id"] in fixtures]
                _, games = collect(teams, {}, test_source, gender, TODAY)
                self.assertEqual({g["id"] for g in games}, fixtures.keys())
                for g in games:
                    self.assertEqual(g["status"], "final")
                    self.assertIs(g["elo_eligible"], False)
                    self.assertIs(g["conference_game"], False)
                    self.assertTrue(g["official_box_url"].startswith("https://"))
                    self.assertIs(g["counts_overall"], fixtures[g["id"]][1] in ("W", "L"))
                    self.assertIs(g["exhibition"], g["id"] == "6652899")
                publish_overall_records(teams, [], games)
                for team, expected in fixtures.values():
                    self.assertEqual((teams[team]["overall_w"], teams[team]["overall_l"]),
                                     (int(expected == "W"), int(expected == "L")))
                    self.assertEqual(teams[team]["elo"], 1500)

    def test_outside_duplicate_is_not_inserted_over_official_provider_row(self):
        team = {"id": "barry-university", "d2_confirmed": True}
        canonical = {"6657194": {"id": "6657194", "away": "outside-keiser",
                                "home": team["id"], "date": DAY, "status": "final"}}
        _, games = collect({team["id"]: team}, canonical, OUTSIDE, "women", TODAY)
        self.assertFalse(any(g["id"] == "6657194" for g in games))


if __name__ == "__main__":
    unittest.main()
