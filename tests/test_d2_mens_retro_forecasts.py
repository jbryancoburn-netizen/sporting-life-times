import copy
import datetime as dt
import unittest

from scripts.d2_mens_retro_forecasts import publish


class MensRetroForecasts(unittest.TestCase):
    now = dt.datetime.fromisoformat("2026-12-04T20:00:00+00:00")
    teams = {"a": {}, "h": {}, "x": {"not_eligible_for_dii_elo": True}}

    def fixture(self, key="1", **overrides):
        return {"id": key, "date": "2026-12-04", "status": "scheduled",
                "start_time": "4:00 PM ET", "away": "a", "home": "h", "neutral": False,
                "source_url": "https://www.ncaa.com/game/1234", "elo_eligible": True,
                "verified": False, **overrides}

    def run_model(self, *rows, prior=None, now=None):
        return publish({g["id"]:g for g in rows}, self.teams, prior or {},
                       now or self.now, 38, 60)

    def test_official_fixture_is_not_a_verified_final_and_neutral_is_even(self):
        home = self.fixture()
        neutral = self.fixture("2", neutral=True)
        self.run_model(home, neutral)
        self.assertGreater(home["retro_mens_pick"]["home_win_pct"], 50)
        self.assertEqual(neutral["retro_mens_pick"]["home_win_pct"], 50)
        self.assertIsNone(home["retro_mens_pick"]["home_margin"])

    def test_no_pick_for_missing_tip_ineligible_disputed_or_started(self):
        games = [
            self.fixture("1", start_time=""), self.fixture("2", status="cancelled"),
            self.fixture("3", status_detail="SOURCE CONFLICT"), self.fixture("4", home="x"),
            self.fixture("5", exhibition=True), self.fixture("6", start_time="3:00 PM ET"),
            self.fixture("7", source_url="https://example.org/schedule"),
            self.fixture("8", status="live"), self.fixture("9", status="final", verified=True),
            self.fixture("10", neutral=None),
        ]
        self.run_model(*games)
        self.assertTrue(all("retro_mens_pick" not in g for g in games))

    def test_capture_reused_then_frozen_even_if_result_highly_surprising(self):
        original = self.fixture()
        self.run_model(original)
        receipt = original["retro_mens_pick"]
        prior = {"games": [copy.deepcopy(original)]}
        refresh = self.fixture()
        self.run_model(refresh, prior=prior, now=self.now+dt.timedelta(minutes=10))
        self.assertEqual(refresh["retro_mens_pick"], receipt)
        final = self.fixture("canonical", status="final", verified=True, away_score=110,
                             home_score=52, game_id_aliases=["1"])
        self.run_model(final, prior=prior, now=self.now+dt.timedelta(days=1))
        self.assertEqual(final["retro_mens_pick"], receipt)
        final["neutral"] = True
        self.run_model(final, prior=prior, now=self.now+dt.timedelta(days=1))
        self.assertNotIn("retro_mens_pick", final)
        final["neutral"] = False
        final["start_time"] = "5:00 PM ET"
        self.run_model(final, prior=prior, now=self.now+dt.timedelta(days=1))
        self.assertNotIn("retro_mens_pick", final)

    def test_future_and_same_day_finals_do_not_move_current_forecast(self):
        original, comparison = self.fixture(), self.fixture()
        self.run_model(original)
        impossible = [self.fixture(str(i), date=day, status="final", verified=True,
                                   home_score=52, away_score=100)
                      for i, day in enumerate(("2026-12-04", "2026-12-05"), 2)]
        self.run_model(comparison, *impossible)
        self.assertEqual(original["retro_mens_pick"], comparison["retro_mens_pick"])

    def test_margin_requires_walk_forward_value_and_rounds_to_half_point(self):
        finals = [self.fixture(str(i+100), date=(dt.date(2025, 1, 1)+dt.timedelta(days=i)).isoformat(),
                               status="final", verified=True, home_score=80, away_score=60)
                  for i in range(225)]
        fixture = self.fixture()
        model = self.run_model(*finals, fixture)
        self.assertEqual(model["margin_fit_games"], 225)
        self.assertEqual(model["margin_walk_forward_games"], 125)
        self.assertLess(model["margin_mae"], model["even_margin_mae"])
        margin = fixture["retro_mens_pick"]["home_margin"]
        self.assertGreater(margin, 0)
        self.assertEqual(margin*2, round(margin*2))
