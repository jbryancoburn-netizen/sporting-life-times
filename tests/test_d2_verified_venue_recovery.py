import unittest

from scripts.d2_verified_schedule_recovery import reconcile_verified_gaps
from scripts.d2_verified_venue_recovery import apply_reviewed_site_roles, apply_verified_venue_batch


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

    def test_reviewed_replacement_requires_exact_prior_value_and_two_box_hosts(self):
        self.row.update(replace_venue="Pioneer Field · St. Louis, MO",
                        source_url="https://sample.edu/sports/mens-basketball/stats/2026-2027/team/boxscore/123")
        old = dict(self.game, venue=self.row["replace_venue"], elo_eligible=True)
        self.assertEqual(self.apply(dict(old)), {"rejected": 1})
        self.row["corroborating_source_url"] = "https://sample.edu/boxscore.aspx?id=123&path=mbball"
        self.assertEqual(self.apply(dict(old)), {"rejected": 1})
        self.row["corroborating_source_url"] = "https://opponent.edu/boxscore.aspx?id=456&path=mbball"
        self.assertEqual(self.apply(dict(old, venue="Different gym")), {"changed_since_review": 1})
        self.assertEqual(self.apply(dict(old, away_score=88)), {"rejected": 1})
        self.assertEqual(self.apply(old), {"official_final_box": 1})
        self.assertEqual(old["venue"], self.row["venue"])
        self.assertEqual(old["prior_venue_as_reported"], self.row["replace_venue"])
        self.assertTrue(old["elo_eligible"])
        self.assertEqual(self.apply(old), {"already_named": 1})

    def test_ut_dallas_calendar_requires_exact_home_date_and_authoritative_facility(self):
        self.game.update(home="university-of-texas-at-dallas", status="scheduled")
        self.row.update(home=self.game["home"], kind="official_utd_calendar_event",
                        source_role="home", source_school=self.game["home"],
                        date_as_posted=self.game["date"], venue="UTD Activity Center (Main Gym) · Richardson, TX",
                        venue_city="Richardson, TX",
                        source_url="https://calendar.utdallas.edu/event/comet-womensmens-basketball-2149",
                        facility_verification_url="https://utdcomets.com/sports/2025/7/14/utd-activity-center.aspx")
        self.assertEqual(self.apply(dict(self.game)), {"official_utd_calendar_event": 1})
        self.assertEqual(self.apply(dict(self.game, neutral=True)), {"rejected": 1})
        self.row["date_as_posted"] = "2026-11-04"
        self.assertEqual(self.apply(dict(self.game)), {"rejected": 1})

    def test_reviewed_recap_requires_allowed_provider_and_exact_bound_result(self):
        self.game.update(source_url="https://www.ncaa.com/game/6655544")
        self.row.update(kind="official_final_recap", published_neutral=False,
                        fixture_result_url=self.game["source_url"],
                        source_url="https://wscwildcats.com/news/2026/11/3/reviewed-game.aspx")
        self.assertEqual(self.apply(dict(self.game)), {"official_final_recap": 1})
        self.assertEqual(self.apply(dict(self.game, home_score=1)), {"rejected": 1})
        self.assertEqual(self.apply(dict(self.game, source_url="https://example.com/game/6655544")), {"rejected": 1})
        self.row["source_url"]="https://example.com/news/fake.aspx"
        self.assertEqual(self.apply(dict(self.game)), {"rejected": 1})

    def test_reviewed_neutral_needs_independent_exact_game_and_never_fills_a_guessed_arena(self):
        game=dict(self.game)
        proof={**self.game, "neutral_evidence_status":"double-explicit",
               "independent_sources":["https://school.edu/schedule","https://opponent.edu/schedule"]}
        reg={"season":"2026-27","reviewed_roles":{"men":{game["id"]:proof}}}
        self.assertEqual(apply_reviewed_site_roles("men",[dict(game, home_score=101)],reg),0)
        self.assertEqual(apply_reviewed_site_roles("men",[dict(game, conference_game=True)],reg),0)
        self.assertEqual(apply_reviewed_site_roles("men",[game,dict(game, id="alias")],reg),0)
        self.assertEqual(apply_reviewed_site_roles("men",[game],reg),1)
        self.assertTrue(game["neutral"])
        self.assertNotIn("venue",game)
        self.assertEqual(game["away_score"],self.game["away_score"])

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
