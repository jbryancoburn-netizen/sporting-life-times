"""Guard reviewed 2026–27 school additions without inventing DII rated finals."""
import copy
from datetime import date
import json
from pathlib import Path
from unittest import TestCase

from scripts.d2_cross_division_games import collect
from scripts.d2_verified_records import publish_overall_records
from scripts.d2_verified_schedule_recovery import apply_reviewed_school_fixtures

DATA = Path(__file__).resolve().parents[1] / "data"
SCHOOL = json.loads((DATA / "d2-verified-schedule-recovery-2026-27.json").read_text())
OUTSIDE = json.loads((DATA / "d2-cross-division-2026-27.json").read_text())
AS_OF = date(2026, 12, 9)
BOWIE = "d2schoolgrid-2026-women-winston-salem-state-university-2027-02-02-bowie-state-university"
EXPECTED = {
    "men": {"d2outside-2026-men-fort-lauderdale-lynn-1109": ("lynn", 113, 59, None)},
    "women": {
        "d2outside-2026-women-fort-lauderdale-palm-beach-atlantic-1109":
            ("palm-beach-atlantic-university", 119, 26, "5:30 PM ET"),
        "d2outside-2026-women-cheyney-elizabeth-city-state-1114":
            ("elizabeth-city-state-university", 67, 56, "12:00 PM ET"),
    },
}

class BowieAndCountedOutsideFinalsTests(TestCase):
    def test_bowie_adds_once_as_a_verified_league_fixture(self):
        row = next(q for q in SCHOOL["women"]["school_upcoming"] if q["id"] == BOWIE)
        clubs = {a: {"d2_confirmed": True, "conference": row["league"]} for a in (row["away"], row["home"])}
        games = {}
        apply = lambda e: apply_reviewed_school_fixtures(games, clubs, e, AS_OF)
        self.assertEqual(apply({"school_upcoming": [row]})["added"], 1)
        self.assertIs(games[BOWIE]["conference_game"], True)
        self.assertEqual(games[BOWIE]["start_time"], "5:30 PM ET")
        self.assertEqual(games[BOWIE]["venue"], "A.C. Jordan Arena · Bowie, MD")
        self.assertEqual(apply({"school_upcoming": [row]})["matched"], 1)
        self.assertEqual(len(games), 1)
        self.assertFalse(any(q["date"] == "2027-02-11" and row["home"] in (q["away"], q["home"])
                             for q in SCHOOL["women"]["school_upcoming"]))

    def test_three_outside_finals_count_only_in_dii_school_overall_record(self):
        for gender, expected in EXPECTED.items():
            with self.subTest(gender=gender):
                data = copy.deepcopy(OUTSIDE)
                data[gender]["games"] = [q for q in data[gender]["games"] if q["id"] in expected]
                clubs = {q[0]: dict(d2_confirmed=True, w=0, l=0) for q in expected.values()}
                _, final = collect(clubs, {}, data, gender, AS_OF)
                self.assertEqual(set(expected), {q["id"] for q in final})
                publish_overall_records(clubs, (), final)
                for g in final:
                    school, home, away, clock = expected[g["id"]]
                    self.assertEqual((g["home"],g["home_score"],g["away_score"]),(school,home,away))
                    self.assertEqual((g["conference_game"],g["elo_eligible"],g["counts_overall"]),(False,False,True))
                    self.assertEqual(g.get("start_time"), clock)
                    self.assertEqual(clubs[school]["w"],0)
                    self.assertEqual(clubs[school]["overall_w"],1)

    def test_existing_identical_pair_is_not_duplicated_and_unknown_finishes_are_held(self):
        data = copy.deepcopy(OUTSIDE)
        g = "men"
        fixture = next(q for q in data[g]["games"] if q["id"] in EXPECTED[g])
        data[g]["games"] = [fixture]
        teams = {fixture["home"]: dict(d2_confirmed=True)}
        alias = {**fixture, "away":fixture["home"], "home":fixture["away"], "id":"provider-different"}
        self.assertEqual(collect(teams,{alias["id"]:alias},data,g,AS_OF), ({}, []))
        fixture["exhibition"] = None
        self.assertEqual(collect(teams,{},data,g,AS_OF), ({}, []))
