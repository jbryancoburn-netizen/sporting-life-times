import json
import unittest
from copy import deepcopy
from pathlib import Path

from scripts.d2_verified_venue_recovery import apply_verified_venue_batch, exact


class UcMercedDoubleheaders(unittest.TestCase):
    def test_current_season_ticket_exact_and_never_overwrites_other_game_fields(self):
        evidence = json.loads((Path(__file__).resolve().parents[1] /
                              "data/d2-merced-ticket-venues-2026-27.json").read_text())
        for edition in ("men", "women"):
            self.assertEqual(len(evidence[edition]), 3)
            for row in evidence[edition].values():
                with self.subTest(id=row["id"], edition=edition):
                    game = {k: row[k] for k in ("id", "date", "away", "home")}
                    game.update(status="scheduled", neutral=False, venue="", start_time="1:37 PM ET")
                    self.assertTrue(exact(game, row, edition))
                    self.assertIsNone(exact(game, row | {"source_url": row["source_url"] + "?fake=1"}, edition))
                    self.assertIsNone(exact(game | {"neutral": True}, row, edition))
                    self.assertIsNone(exact(game, row | {"source_role": "away"}, edition))
                    self.assertIsNone(exact(game | {"date":"2026-12-19"}, row | {"date":"2026-12-19"}, edition))
                    out = deepcopy(game)
                    self.assertEqual(apply_verified_venue_batch(edition, [out], evidence), {"official_merced_doubleheader": 1})
                    self.assertEqual(out["venue"], row["venue"])
                    self.assertEqual(out["start_time"], "1:37 PM ET")
                    approved = out | {"venue": "Already reviewed court"}
                    self.assertEqual(apply_verified_venue_batch(edition, [approved], evidence),
                                     {"already_named": 1})
                    self.assertEqual(approved["venue"], "Already reviewed court")
