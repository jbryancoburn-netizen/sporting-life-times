import json
import unittest
from pathlib import Path

from scripts.d2_verified_venue_recovery import apply_verified_venue_batch, exact


class NorthernMichiganBasketballTickets(unittest.TestCase):
    def test_exact_included_2026_27_doubleheaders_only(self):
        evidence = json.loads((Path(__file__).resolve().parents[1] /
                              "data/d2-nmu-ticket-venues-2026-27.json").read_text())
        for edition, count in (("men", 6), ("women", 7)):
            self.assertEqual(len(evidence[edition]), count)
            for row in evidence[edition].values():
                with self.subTest(game=row["id"], edition=edition):
                    game = {key: row[key] for key in ("id", "date", "away", "home")}
                    game.update(status="scheduled", neutral=False, venue="", start_time="2:34 PM ET")
                    self.assertTrue(exact(game, row, edition))
                    self.assertIsNone(exact(game, row | {"venue": "Berry Events Center · Marquette, MI"}, edition))
                    self.assertIsNone(exact(game, row | {"source_url": row["source_url"].replace("204", "205")}, edition))
                    self.assertIsNone(exact(game | {"neutral": True}, row, edition))
                    self.assertIsNone(exact(game | {"away": "wrong"}, row | {"away": "wrong"}, edition))
                    self.assertEqual(apply_verified_venue_batch(edition, [game], evidence),
                                     {"official_nmu_doubleheader_ticket": 1})
                    self.assertEqual(game["venue"], "Vandament Arena · Marquette, MI")
                    self.assertEqual(game["start_time"], "2:34 PM ET")
