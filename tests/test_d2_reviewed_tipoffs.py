import copy
import datetime as dt
import json
from pathlib import Path
import unittest

from scripts.d2_mens_retro_forecasts import publish
from scripts.d2_verified_schedule_recovery import apply_verified_tipoff_clocks, reconcile_verified_gaps


class ReviewedTipoffs(unittest.TestCase):
    root = Path(__file__).resolve().parents[1]
    evidence = json.loads((root / "data/d2-verified-schedule-recovery-2026-27.json").read_text())
    expected_day = "2026-12-10"
    now = dt.datetime.fromisoformat("2026-12-10T22:00:00+00:00")
    saved = {
        "away": "albany-state", "home": "savannah-state", "neutral": False,
        "tipoff": "2026-12-10T12:30:00+00:00", "model": "d2-men-retro-v1",
        "home_win_pct": 55.8, "home_margin": 2.5, "captured_at": "2026-12-10T00:51:55.291119+00:00",
    }

    def scheduled(self, row):
        return dict(id=row["ncaa_id"], ncaa_id=row["ncaa_id"],
                    **{key: row[key] for key in ("date", "away", "home")},
                    start_time=row["old_tipoff"], verified=False,
                    status="scheduled", away_score=None, home_score=None,
                    neutral=False, elo_eligible=True, source_url=f'https://www.ncaa.com/game/{row["ncaa_id"]}')

    def test_official_times_and_two_participant_gate(self):
        for gender in ("men", "women"):
            for row in self.evidence[gender]["verified_tipoffs"]:
                with self.subTest(id=row["ncaa_id"]):
                    game = self.scheduled(row)
                    bad = {**game, "away": "wrong"}
                    self.assertEqual(apply_verified_tipoff_clocks({bad["id"]: bad}, [row]), 0)
                    duplicate = {**game, "id": "duplicate", "ncaa_id": None}
                    self.assertEqual(apply_verified_tipoff_clocks({game["id"]: game, "duplicate": duplicate}, [row]), 0)
                    mono = {**row, "evidence": [row["evidence"][0]] * 2}
                    self.assertEqual(apply_verified_tipoff_clocks({game["id"]: game}, [mono]), 0)
                    self.assertEqual(apply_verified_tipoff_clocks({game["id"]: game}, [row]), 1)
                    self.assertEqual(game["start_time"], row["tipoff"])
                    self.assertEqual((game["away_score"], game["home_score"]), (None, None))
                    self.assertTrue(game["fixture_verified"])
                    self.assertEqual(apply_verified_tipoff_clocks({game["id"]: game}, [row]), 0)

    def test_retains_exact_historic_receipt_without_creating_later_pick(self):
        row = next(r for r in self.evidence["men"]["verified_tipoffs"] if r["ncaa_id"] == "6678505")
        game = self.scheduled(row)
        prior = {**game, "retro_mens_pick": self.saved}
        games = {game["id"]: game}
        teams = {row[key]: {} for key in ("away", "home")}
        apply_verified_tipoff_clocks(games, [row])
        publish(games, teams, {"games": [prior]}, self.now, 38, 60)
        self.assertEqual(game["retro_mens_pick"], self.saved)
        game.update(status="final", away_score=80, home_score=77, verified=True)
        publish(games, teams, {"games": [prior]}, self.now + dt.timedelta(days=1), 38, 60)
        self.assertEqual(game["retro_mens_pick"], self.saved)
        malicious = {**self.saved, "captured_at": "2026-12-10T13:00:00+00:00"}
        publish(games, teams, {"games": [{**prior, "retro_mens_pick": malicious}]}, self.now + dt.timedelta(days=1), 38, 60)
        self.assertNotIn("retro_mens_pick", game)

    def test_duplicate_alias_requires_verified_matching_final(self):
        row = next(r for r in self.evidence["women"]["updates"] if r.get("replacement") == "6656578")
        pair = {key: row[key] for key in ("away", "home")}
        stale = dict(id=row["id"], date=row["date"], status="scheduled", **pair)
        final = dict(id=row["replacement"], date=row["replacement_date"], status="final",
                     away_score=73, home_score=55, verified=True, **pair)
        games = {g["id"]: copy.deepcopy(g) for g in (stale, final)}
        games[final["id"]]["away_score"] = 74
        reconcile_verified_gaps(games, {"updates": [row]})
        self.assertIn(stale["id"], games)
        games[final["id"]]["away_score"] = 73
        reconcile_verified_gaps(games, {"updates": [row]})
        self.assertNotIn(stale["id"], games)
        self.assertEqual(games[final["id"]]["game_id_aliases"], [stale["id"]])
        self.assertTrue(games[final["id"]]["conference_game"])
        self.assertEqual((games[final["id"]]["away_score"], games[final["id"]]["home_score"]), (73, 55))
