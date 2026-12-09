import unittest

from scripts.d2_tournament_venue_proofs import patch_tournament_sites


class TournamentProofTest(unittest.TestCase):
    def setUp(self):
        self.g={"id":"a","date":"2026-12-19","away":"angelo","home":"uccs",
                "status":"scheduled","neutral":False,"venue":""}
        self.r={**self.g,"date":"2026-12-18","old_date":"2026-12-19",
                "arena":"South Point Arena","city":"Las Vegas, NV","neutral":True,
                "tournament":"Holiday Hoops","start_time":"2:15 PM ET",
                "source_url":"https://www.sporttours.net/d2-basketball",
                "corroborating_urls":["https://angelosports.com/sports/mens-basketball/schedule/2026-27",
                                      "https://gomountainlions.com/sports/mens-basketball/schedule/2026-27"]}
    def check(self, g, others=None):
        return patch_tournament_sites("men", {"a":g,**(others or {})},
                                      {"season":"2026-27","men":[self.r]})

    def test_moved_neutral_game_uses_two_school_tipoff(self):
        g=dict(self.g)
        self.assertEqual(self.check(g),{"dates_corrected":1,"site_roles_corrected":1,"venues_confirmed":1})
        self.assertEqual((g["venue"],g["date"],g["start_time"],g["neutral"]),
                         ("South Point Arena · Las Vegas, NV","2026-12-18","2:15 PM ET",True))

    def test_never_mutates_final_or_named_venue_conflict(self):
        self.assertEqual(self.check(dict(self.g,status="final")),{})
        g=dict(self.g,venue="Different known fieldhouse · Las Vegas, NV")
        self.assertEqual(self.check(g),{"held_conflicts":1})
        self.assertEqual(g["date"],"2026-12-19")

    def test_holds_duplicate_or_insufficient_date_sources(self):
        self.assertEqual(self.check(dict(self.g),{"b":dict(self.g,id="b",date=self.r["date"])}),
                         {"held_conflicts":1})
        self.r["corroborating_urls"].pop()
        self.assertEqual(self.check(dict(self.g)),{"held_conflicts":1})


if __name__ == "__main__":
    unittest.main()
