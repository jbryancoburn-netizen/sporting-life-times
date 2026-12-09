import importlib.util
import json
from datetime import date
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest

SCRIPT = Path(__file__).resolve().parents[1] / "scripts/verify-cbb-morning-bracket.py"
spec = importlib.util.spec_from_file_location("morning", SCRIPT)
morning = importlib.util.module_from_spec(spec)
spec.loader.exec_module(morning)


def final(game_id, tipoff, home, away, hs, aws, phase="STATUS_FINAL"):
    return {
        "id": game_id, "date": tipoff, "season": {"year": 2027, "type": 2},
        "status": {"type": {"name": phase, "completed": phase == "STATUS_FINAL"}},
        "competitions": [{"competitors": [
            {"team": {"id": home}, "homeAway": "home", "score": hs},
            {"team": {"id": away}, "homeAway": "away", "score": aws},
        ]}],
    }


class MorningBracketTests(unittest.TestCase):
    def setUp(self):
        self.day = date(2026, 12, 8)
        self.teams = {"10": "10", "20": "20"}
        self.game = {"id": "100", "date": str(self.day), "home_id": "10",
                     "away_id": "20", "home_score": 68, "away_score": 61}
        self.source = {
            "100": final("100", "2026-12-09T03:15:00Z", "10", "20", 68, 61),
        }

    def compare(self, games):
        source = {"season": "2026-27", "gender": "women", "model": "retro-clean-slate",
                  "starting_elo": 1500, "games_played": len(games), "events": games,
                  "rankings": [{"team_id": i, "elo": 1510, "base_elo": 1500} for i in self.teams]}
        return morning.compare(self.day, source, self.source, self.teams, 2, "womens")

    def test_eastern_day_rollover_in_winter_and_daylight_time(self):
        self.assertEqual(morning.eastern_day("2026-12-09T04:59:00Z"), self.day)
        self.assertEqual(morning.eastern_day("2026-12-09T05:00:00Z"), date(2026, 12, 9))
        self.assertEqual(morning.eastern_day("2027-03-16T03:59:00Z"), date(2027, 3, 15))
        self.assertEqual(morning.eastern_day("2027-03-16T04:00:00Z"), date(2027, 3, 16))
        self.assertEqual(morning.eastern_day("2026-12-08"), self.day)

    def test_previous_eastern_slate_checks_score_and_ignores_following_day(self):
        self.source["200"] = final("200", "2026-12-09T05:00:00Z", "10", "20", 72, 62)
        self.assertEqual(self.compare([self.game])["matched"], 1)
        self.assertEqual(self.compare([])["missing"], ["100"])
        self.assertEqual(self.compare([{**self.game, "date": "2026-12-09"}])["eastern_slate"], ["100"])
        self.assertEqual(self.compare([{**self.game, "away_score": 59}])["conflicting"], ["100"])

    def test_preserve_school_verified_correction_but_not_unverified_alteration(self):
        override = {**self.game, "away_score": 60, "score_evidence": "school_verified_score_correction"}
        self.assertEqual(self.compare([override])["official_override"], 1)
        self.assertEqual(self.compare([{**override, "home_id": "20", "away_id": "10"}])["conflicting"], ["100"])

    def test_pending_does_not_pass_but_postponed_and_non_di_do_not_count(self):
        self.source["101"] = final("101", "2026-12-09T02:00:00Z", "10", "20", 0, 0, "STATUS_IN_PROGRESS")
        self.source["102"] = final("102", "2026-12-09T02:00:00Z", "10", "20", 0, 0, "STATUS_POSTPONED")
        self.source["103"] = final("103", "2026-12-09T02:00:00Z", "10", "8954", 68, 65)
        self.assertEqual(self.compare([self.game])["pending"], ["101"])

    def test_genuine_off_day_passes_but_empty_source_against_published_finals_fails(self):
        self.source.clear()
        self.assertEqual(self.compare([])["provider_coverage"], [])
        self.assertEqual(self.compare([self.game])["provider_coverage"],
                         ["No eligible scoreboard games; 1 published D-I finals on 2026-12-08"])

    def test_neutral_site_numerical_identity_is_not_changed_by_audit(self):
        neutral = {**self.game, "neutral": True, "site_verified": True, "venue": "Tournament Arena"}
        before = neutral.copy()
        self.assertEqual(self.compare([neutral])["matched"], 1)
        self.assertEqual(neutral, before)

    def test_actual_publisher_uses_eastern_days_without_rewriting_archive(self):
        root = SCRIPT.parents[1]
        with tempfile.TemporaryDirectory() as tmp:
            run = Path(tmp)
            (run / "scripts").mkdir()
            (run / "data").mkdir()
            shutil.copy(root / "scripts/publish-wbb-retro.js", run / "scripts")
            shutil.copy(root / "mbb-retro.js", run)
            events = [
                {**self.game, "date": "2026-12-09T04:59Z", "neutral": True, "site_verified": True},
                {**self.game, "id": "101", "date": "2026-12-09T05:00Z"},
                {**self.game, "id": "102", "date": "2026-12-10"},
            ]
            files = {
                "teams": {"season": "2026-27", "teams": [
                    {"team_id": str(i), "team": f"Team {i}", "conference": "Conference"}
                    for i in range(1, 364)
                ]},
                "verified-games": {"season": "2026-27", "games": events},
                "pregame": {"predictions": [{"id": "espn:100", "date": "2026-12-08",
                                                "home_id": "10", "away_id": "20",
                                                "captured_at_utc": "2026-12-07T00:00:00Z"}]},
            }
            for name, contents in files.items():
                (run / "data" / f"ncaaw-2026-27-{name}.json").write_text(json.dumps(contents))
            before = {p: p.read_bytes() for p in (run / "data").iterdir()}
            subprocess.run(["node", "scripts/publish-wbb-retro.js"], cwd=run, check=True,
                           capture_output=True, text=True)
            result = json.loads((run / "data/ncaaw-2026-27-retro-primary.json").read_text())
            self.assertEqual(result["as_of"], "2026-12-10")
            self.assertEqual([g["id"] for g in result["events"]], ["100", "101", "102"])
            self.assertEqual([g["date"] for g in result["events"]],
                             ["2026-12-08", "2026-12-09", "2026-12-10"])
            self.assertEqual(result["events"][0]["home_score"], 68)
            self.assertEqual(result["events"][0]["away_score"], 61)
            self.assertTrue(result["events"][0]["site_verified"])
            self.assertTrue(result["events"][0]["neutral"])
            self.assertTrue(all(p.read_bytes() == data for p, data in before.items()))


if __name__ == "__main__":
    unittest.main()
