import unittest
from datetime import date
from scripts.d2_cross_division_games import collect
from scripts.d2_verified_records import record_results
from scripts.d2_puerto_rico_recovery import load_teams, apply_games

class OutsideDivisionTests(unittest.TestCase):
    def setUp(self):
        self.teams={"barry":{"d2_confirmed":True}}
        self.today=date(2026,12,9)
        self.a={
            "id":"6678883","away":"outside-webber","home":"barry","date":"2026-11-28",
            "status":"final","away_score":79,"home_score":85,"exhibition":False,"neutral":False,
            "official_url":"https://school.example/schedule","corroboration_url":"https://league.example/result",
            "box_url":"https://school.example/box"}
        self.e={"season":"2026-27","men":{"opponents":[{
            "id":"outside-webber","name":"Webber International","division":"NAIA",
            "official_url":"https://opponent.example/","division_source":"https://naia.example/roster",
        }],"games":[self.a]}}
    def test_record_is_overall_not_elo_or_conference(self):
        teams,games=collect(self.teams,{},self.e,"men",self.today)
        self.assertEqual(list(teams),["outside-webber"])
        self.assertTrue(games[0]["counts_overall"])
        self.assertFalse(games[0]["elo_eligible"])
        self.assertFalse(games[0]["conference_game"])
        self.assertEqual(record_results(self.teams,[],games)[0],{"barry":1})
        self.assertEqual(record_results(self.teams,[],games)[1],{})
        self.a["exhibition"]=True
        _,games=collect(self.teams,{},self.e,"men",self.today)
        self.assertFalse(games[0]["counts_overall"])
        self.assertEqual(record_results(self.teams,[],games)[0],{})
    def test_no_duplicate_wrong_edition_or_unverified_venue(self):
        self.assertEqual(collect(self.teams,{"6678883":self.a},self.e,"men",self.today),({},[]))
        self.assertEqual(collect(self.teams,{},self.e,"women",self.today),({},[]))
        self.a["venue"]="Invented Arena"
        _,games=collect(self.teams,{},self.e,"men",self.today)
        self.assertNotIn("venue",games[0])
    def test_pr_membership_does_not_write_wrong_edition_or_duplicates(self):
        pr={"season":"2026-27","teams":[{"id":"pr-rio-piedras","name":"Río Piedras","ncaa_identity_id":"2247"}],
            "games":[dict(self.a,id="6678420",away="pr-rio-piedras",source_url="https://ncaa.example/event",
                         school_source_url="https://school.example/box")]}
        self.assertEqual(load_teams(self.teams,pr,"women"),0)
        self.assertEqual(load_teams(self.teams,pr,"men"),1)
        self.assertTrue(self.teams["pr-rio-piedras"]["d2_confirmed"])
        games={}
        self.assertEqual(apply_games(self.teams,games,pr,"men",self.today),1)
        self.assertEqual(apply_games(self.teams,games,pr,"men",self.today),0)
        self.assertFalse(games["6678420"]["conference_game"])
        self.assertTrue(games["6678420"]["elo_eligible"])
