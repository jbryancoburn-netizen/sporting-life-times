import unittest
from copy import deepcopy
from scripts.d2_school_game_venues import apply_confirmed_neutral_sites, apply_school_venues


class NamedGameVenue(unittest.TestCase):
    def setUp(self):
        self.game = {"id": "6665492", "date": "2026-12-09", "away": "mercy",
                     "home": "adelphi", "status": "scheduled", "neutral": False, "venue": ""}
        self.row = {**self.game, "source_role": "home", "source_school": "adelphi",
                    "source_url": "https://aupanthers.com/sports/mens-basketball/schedule/2026-27?grid=true",
                    "venue_city": "Garden City, NY",
                    "venue": "Center for Recreation and Sport · Garden City, NY"}
        self.e = {"season": "2026-27", "men": {"6665492": self.row}}

    def apply(self, *games):
        return apply_school_venues("men", list(games), self.e)

    def test_exact_venue_only_changes_venue_fields(self):
        game = dict(self.game, start_time="7:00 PM ET")
        original = deepcopy(game)
        self.assertEqual(self.apply(game)["applied"], 1)
        self.assertEqual(game["venue"], self.row["venue"])
        self.assertEqual(game["venue_source_url"], self.row["source_url"])
        for name, value in original.items():
            if name != "venue":
                self.assertEqual(game[name], value)

    def test_road_and_neutral_fixtures(self):
        self.row.update(source_school="mercy", source_role="away")
        self.assertEqual(self.apply(dict(self.game))["applied"], 1)
        self.row.update(source_role="neutral")
        self.assertEqual(self.apply(dict(self.game))["rejected"], 1)
        self.assertEqual(self.apply(dict(self.game, neutral=True))["applied"], 1)

    def test_duplicate_or_changed_fixture_cannot_inherit_venue(self):
        self.assertEqual(self.apply(dict(self.game), dict(self.game, id="new"))["rejected"], 1)
        self.assertEqual(self.apply(dict(self.game, away="changed"))["rejected"], 1)
        self.assertEqual(self.apply(dict(self.game, date="2026-12-10"))["rejected"], 1)
        self.assertEqual(self.apply(dict(self.game, status="postponed"))["rejected"], 1)

    def test_neutral_reclassification_requires_independent_sources(self):
        self.row.update(source_role="neutral")
        self.row["corroborating_schedule_rows"] = [{
            "source_school": "mercy", "source_role": "neutral",
            "source_url": "https://mercyathletics.com/sports/mens-basketball/schedule/2026-27"}]
        correct = dict(self.game)
        self.assertEqual(apply_confirmed_neutral_sites("men", [correct], self.e), 1)
        self.assertTrue(correct["neutral"])
        self.assertEqual(len(correct["neutral_source_urls"]), 2)
        conflict = dict(self.game, venue="Other Arena · Different City, KS")
        self.assertEqual(apply_confirmed_neutral_sites("men", [conflict], self.e), 0)
        self.assertFalse(conflict["neutral"])
        self.row["second_school_neutral_row"] = self.row.pop("corroborating_schedule_rows")[0]
        self.assertEqual(apply_confirmed_neutral_sites("men", [dict(self.game)], self.e), 1)
        self.row["second_school_neutral_row"]["source_url"] = self.row["source_url"]
        self.assertEqual(apply_confirmed_neutral_sites("men", [dict(self.game)], self.e), 0)

    def test_never_overwrite_or_use_team_usual_arena(self):
        self.assertEqual(self.apply(dict(self.game, venue="Verified other arena"))["venue_already_reported"], 1)
        self.row.update(venue="Garden City, NY")
        self.assertEqual(self.apply(dict(self.game, home_venue="Former arena"))["rejected"], 1)
        self.row.update(venue="Testing Arena · Garden City, NY", source_school="some-other-team")
        self.assertEqual(self.apply(dict(self.game))["rejected"], 1)


if __name__ == "__main__":
    unittest.main()
