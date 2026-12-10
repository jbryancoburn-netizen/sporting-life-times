import copy
import json
import unittest
from pathlib import Path

from scripts.d2_verified_venue_recovery import apply_reviewed_site_roles


class HeartlandNeutralFinalTests(unittest.TestCase):
    def setUp(self):
        self.evidence = json.loads((Path(__file__).resolve().parents[1] / "data" /
                                    "d2-audited-neutral-finals-2026-27.json").read_text())
        self.cases = {
            "6664472": ("2026-11-20", "minnesota-state", "lake-superior-state", 84, 77),
            "6665697": ("2026-11-20", "northern-michigan", "st-cloud-state", 68, 86),
            "6664479": ("2026-11-21", "lake-superior-state", "st-cloud-state", 62, 76),
        }
        self.games = [
            dict(zip(("date", "away", "home", "away_score", "home_score"), case),
                 id=gid, status="final", venue=self.evidence["reviewed_roles"]["men"][gid]["venue"],
                 neutral=False, verified=True, elo_eligible=True, conference_game=False)
            for gid, case in self.cases.items()]

    def test_official_organizer_and_books_preserve_every_contest_fact(self):
        prior = copy.deepcopy(self.games)
        self.assertEqual(apply_reviewed_site_roles("men", self.games, self.evidence), 3)
        for before, g in zip(prior, self.games):
            self.assertTrue(g["neutral"])
            self.assertTrue(g["elo_eligible"])
            self.assertFalse(g["conference_game"])
            self.assertGreaterEqual(len(g["neutral_source_urls"]), 3)
            self.assertTrue(g["neutral_source_url"].startswith("https://justagame.com/"))
            self.assertEqual({k: g[k] for k in before if k != "neutral"},
                             {k: v for k, v in before.items() if k != "neutral"})

    def test_does_not_change_archived_pick_or_accept_conflicting_score(self):
        protected = copy.deepcopy(self.games[0])
        protected["retro_mens_pick"] = {"home_win_percent": 57.9}
        self.games[1]["away_score"] += 1
        self.games[2]["venue"] = "Contesting official venues"
        self.assertEqual(apply_reviewed_site_roles("men", self.games, self.evidence, [protected]), 0)
        self.assertFalse(any(g["neutral"] for g in self.games))

    def test_neutral_guard_not_applied_to_wrong_edition_or_duplicate_pair(self):
        self.assertEqual(apply_reviewed_site_roles("women", self.games, self.evidence), 0)
        self.games.append({**self.games[0], "id": "duplicate-official-alias"})
        self.assertEqual(apply_reviewed_site_roles("men", self.games, self.evidence), 2)
        self.assertFalse(self.games[0]["neutral"])


if __name__ == "__main__":
    unittest.main()
