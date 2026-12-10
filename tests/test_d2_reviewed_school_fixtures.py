"""Exact DII school fixtures, duplicate holds, and outside coverage."""
import copy
from datetime import date, datetime, timezone
import json
from pathlib import Path
from unittest import TestCase

from scripts.build_d2_basketball import merge_ncaa_contest
from scripts.d2_cross_division_games import collect
from scripts.d2_mens_retro_forecasts import publish
from scripts.d2_verified_records import publish_overall_records
from scripts.d2_verified_schedule_recovery import apply_reviewed_school_fixtures


DATA = Path(__file__).resolve().parents[1] / "data"
EVIDENCE = json.loads((DATA / "d2-verified-schedule-recovery-2026-27.json").read_text())
OUTSIDE = json.loads((DATA / "d2-cross-division-2026-27.json").read_text())
TODAY = date(2026, 12, 9)


def season_teams(gender):
    teams = {}
    for row in EVIDENCE[gender]["school_upcoming"]:
        for side in ("away", "home"):
            teams[row[side]] = {"id": row[side], "conference": row["league"],
                                "d2_confirmed": True, "w": 0, "l": 0}
    if gender == "women":
        name = "texas-a-m-international-university"
        teams[name] = dict(id=name, conference="Lone Star Conference", d2_confirmed=True)
    return teams


def ncaa_row(game_id, day, away, home):
    return dict(
        id=game_id, ncaa_id=game_id, date=day, status="scheduled", verified=False,
        away=away, home=home, source_url=f"https://www.ncaa.com/game/{game_id}",
        away_score=None, home_score=None, neutral=False, elo_eligible=True,
    )


def lone_star_prior():
    return {
        "6660159": ncaa_row("6660159", "2027-01-28", "sul-ross-state-university",
                            "texas-a-m-international-university"),
        "6659634": ncaa_row("6659634", "2027-01-30", "sul-ross-state-university",
                            "texas-a-m-international-university"),
    }


class ReviewedSchoolFixtureTests(TestCase):
    def apply(self, gender, games, evidence=None, today=TODAY):
        return apply_reviewed_school_fixtures(
            games, season_teams(gender), EVIDENCE[gender] if evidence is None else evidence, today)

    def test_publish_real_games_without_fabricating_ncaa_ids(self):
        for gender in ("men", "women"):
            with self.subTest(gender=gender):
                games = lone_star_prior() if gender == "women" else {}
                keep = copy.deepcopy(games.get("6659634"))
                totals = self.apply(gender, games)
                self.assertEqual(totals["added"], 2)
                self.assertEqual(totals["unsupported_ncaas_removed"], int(gender == "women"))
                self.assertEqual(games.get("6659634"), keep)
                self.assertNotIn("6660159", games)
                for row in EVIDENCE[gender]["school_upcoming"]:
                    new = games[row["id"]]
                    self.assertIs(new["conference_game"], True)
                    self.assertIs(new["elo_eligible"], True)
                    self.assertIsNone(new["away_score"])
                    self.assertIsNone(new["home_score"])
                    self.assertEqual(new["start_time"], row["start_time"])
                    self.assertNotIn("ncaa_id", new)
                    self.assertNotIn("game_id_aliases", new)
                saved = copy.deepcopy(games)
                second = self.apply(gender, games)
                self.assertEqual((second["added"], second["matched"]), (0, 2))
                self.assertEqual(games, saved)

    def test_do_not_quarantine_a_real_final_or_when_the_rematch_is_missing(self):
        for disguise in ("final", "missing_rematch", "different_game", "different_source"):
            with self.subTest(disguise=disguise):
                games = lone_star_prior()
                odd = games["6660159"]
                if disguise == "final":
                    odd.update(status="final", away_score=66, home_score=67)
                elif disguise == "missing_rematch":
                    del games["6659634"]
                elif disguise == "different_game":
                    odd["away"] = "unrelated-school"
                else:
                    odd["source_url"] = "https://school.example/scheduled"
                snapshot = copy.deepcopy(odd)
                totals = self.apply("women", games)
                self.assertEqual((totals["added"], totals["held"]), (1, 1))
                self.assertEqual(games["6660159"], snapshot)
                self.assertNotIn(EVIDENCE["women"]["school_upcoming"][1]["id"], games)

    def test_never_overwrite_duplicate_or_reversed_home_and_away(self):
        row = EVIDENCE["men"]["school_upcoming"][0]
        for flipped in (False, True):
            with self.subTest(flipped=flipped):
                a, h = row["away"], row["home"]
                first = ncaa_row("6660001", row["date"], *( (h, a) if flipped else (a, h) ))
                games = {first["id"]: first}
                if not flipped:
                    games["6660002"] = ncaa_row("6660002", row["date"], a, h)
                self.assertEqual(self.apply("men", games)["held"], 1)
                self.assertNotIn(row["id"], games)
                self.assertIs(first["verified"], False)

    def test_only_add_scheduled_game_to_future_and_require_independent_sites(self):
        evidence = copy.deepcopy(EVIDENCE["men"])
        row = evidence["school_upcoming"][0]
        row["evidence"] = ["https://athletics.example/a", "https://www.athletics.example/b"]
        self.assertEqual(self.apply("men", {}, evidence)["held"], 1)
        self.assertEqual(self.apply("men", {}, today=date(2027, 2, 21))["held"], 2)

    def test_later_ncaa_final_updates_same_game_and_real_pick_is_frozen(self):
        games = {}
        teams = season_teams("men")
        self.apply("men", games)
        row = EVIDENCE["men"]["school_upcoming"][0]
        game = games[row["id"]]
        publish(games, teams, {}, datetime(2026, 12, 10, tzinfo=timezone.utc), 20, 45)
        frozen = copy.deepcopy(game["retro_mens_pick"])
        self.assertGreater(frozen["home_win_pct"], 50)
        pregame = {"games": copy.deepcopy(list(games.values()))}

        later = dict(id="6674123", date=row["date"], status="final",
                     away_score=60, home_score=64, neutral=False)
        self.assertEqual(merge_ncaa_contest(games, later, row["away"], row["home"]), "updated")
        self.assertEqual(len(games), 2)
        self.assertEqual(game["ncaa_id"], "6674123")
        self.assertEqual(game["id"], row["id"])
        self.assertEqual(game["conference_game"], True)
        publish(games, teams, pregame, datetime(2027, 1, 18, tzinfo=timezone.utc), 20, 45)
        self.assertEqual(game["retro_mens_pick"], frozen)

    def test_outside_examples_publish_but_do_not_enter_dii_wl_or_elo(self):
        for gender, game_id, club, opponent, division, expected_wins in (
            ("men", "d2outside-2026-men-miami-middletown-ohio-dominican-1215",
             "ohio-dominican", "outside-miami-middletown", "USCAA", 0),
            ("women", "d2outside-2026-women-cheyney-bluefield-state-1207",
             "bluefield-state-university", "outside-cheyney", "Other", 1),
        ):
            with self.subTest(gender=gender):
                clubs = season_teams(gender)
                opponents, outside = collect(clubs, {}, OUTSIDE, gender, TODAY)
                game = next(row for row in outside if row["id"] == game_id)
                self.assertEqual(opponents[opponent]["division"], division)
                self.assertIs(game["elo_eligible"], False)
                self.assertIs(game["conference_game"], False)
                self.assertNotIn("pred_home_pct", game)
                self.assertNotIn("retro_mens_pick", game)
                publish_overall_records(clubs, [], outside)
                self.assertEqual(clubs[club]["w"], 0)
                self.assertEqual(clubs[club]["overall_w"], expected_wins)
