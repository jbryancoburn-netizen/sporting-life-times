import unittest

from scripts.d2_verified_schedule_recovery import reconcile_verified_gaps
from scripts.d2_verified_venue_recovery import apply_verified_venue_batch


class VenueEvidenceTest(unittest.TestCase):
    def setUp(self):
        self.game = dict(id="6655544", ncaa_id="6655544", date="2026-11-03",
                         away="lincoln-mo", home="missouri-s-t",
                         away_score=60, home_score=88, status="final", neutral=False, verified=True)
        self.row = {**self.game, "venue": "Sample Arena · St. Louis, MO",
                    "venue_city": "St. Louis, MO", "kind": "official_final_box",
                    "source_url": "https://glvcsports.com/boxscore.aspx?path=mbball&id=123"}

    def apply(self, *games):
        return apply_verified_venue_batch("men",list(games),{
            "season":"2026-27", "men":{self.game["id"]:self.row}})

    def test_final_requires_exact_oriented_scores_and_retains_status(self):
        candidate = dict(self.game)
        self.assertEqual(self.apply(candidate), {"official_final_box": 1})
        self.assertEqual(candidate["venue"], self.row["venue"])
        for k,v in self.game.items():
            self.assertEqual(candidate[k],v)
        self.assertEqual(self.apply(dict(self.game, home_score=89)), {"rejected":1})
        self.assertEqual(self.apply(dict(self.game, verified=False)), {"rejected":1})

    def test_duplicate_fixture_and_other_editions_never_get_venue(self):
        other = dict(self.game, id="container-schedule-row")
        self.assertEqual(self.apply(dict(self.game), other),{"ambiguous_fixture":1})
        self.row["source_url"]="https://glvcsports.com/stats.aspx?path=wbb&year=2026"
        self.assertEqual(self.apply(dict(self.game)),{"rejected":1})

    def test_dated_broadcast_requires_independent_facility_and_never_overwrites(self):
        self.row.update(kind="broadcast_event", source_url="https://www.flohoops.com/events/1289-sample",
                        broadcaster_event_id="1289", source_role="away", source_school=self.game["away"])
        self.assertEqual(self.apply(dict(self.game)),{"rejected":1})
        self.row["facility_verification_url"]="https://example.edu/facilities/sample-arena"
        self.assertEqual(self.apply(dict(self.game)),{"broadcast_event":1})
        self.assertEqual(self.apply(dict(self.game,venue="Different confirmed site")),{"already_named":1})
        self.assertEqual(self.apply(dict(self.game,neutral=True)),{"rejected":1})

    def test_wrong_opponent_requires_exact_final_with_independent_evidence(self):
        review={**self.game,"actual_home":"missouri-state-d1",
                "evidence":["https://missouristatebears.com/game-center/8039",
                            "https://lubluetigers.com/sports/mens-basketball/schedule/2026-27"]}
        games={self.game["id"]:self.game}
        self.assertEqual(reconcile_verified_gaps(games,{"false_membership_finals":[review]}),
                         {"false_membership_finals_removed":1})
        self.assertEqual(games,{})
        games={self.game["id"]:self.game}
        self.assertEqual(reconcile_verified_gaps(
            games,{"false_membership_finals":[dict(review,home_score=91)]}),{})
        self.assertTrue(games)


if __name__ == "__main__":
    unittest.main()
