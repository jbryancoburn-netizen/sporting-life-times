import copy
import json
import unittest
from datetime import date
from pathlib import Path
from scripts.d2_cross_division_games import collect
from scripts.d2_verified_records import publish_overall_records, record_results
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

    def test_verified_anchorage_evergreen_results_count_only_in_anchorage_overall(self):
        path = Path(__file__).resolve().parents[1] / "data" / "d2-cross-division-2026-27.json"
        evidence = json.loads(path.read_text())
        teams = {"alaska-anchorage": {"d2_confirmed": True, "w": 2, "l": 3, "elo": 1492.0}}
        opponents, results = collect(teams, {}, evidence, "men", self.today)
        self.assertEqual(list(opponents), ["outside-evergreen-state"])
        self.assertEqual(
            [(g["id"], g["date"], g["away"], g["home"], g["away_score"], g["home_score"]) for g in results],
            [
                ("6661835", "2026-11-06", "outside-evergreen-state", "alaska-anchorage", 65, 94),
                ("6661836", "2026-11-07", "outside-evergreen-state", "alaska-anchorage", 72, 88),
            ],
        )
        for result in results:
            self.assertTrue(result["verified"])
            self.assertTrue(result["counts_overall"])
            self.assertFalse(result["elo_eligible"])
            self.assertFalse(result["conference_game"])
            self.assertFalse(result["neutral"])
            self.assertNotEqual(*result["official_schedule_sources"])
        publish_overall_records(teams, [], results)
        self.assertEqual(teams["alaska-anchorage"], {
            "d2_confirmed": True, "w": 2, "l": 3, "elo": 1492.0, "overall_w": 2, "overall_l": 0,
        })
        self.assertEqual(collect(teams, {"source-alias": {"ncaa_id": "6661835"}}, evidence, "men", self.today)[1], results[1:])

    def test_verified_simon_fraser_washington_loss_counts_only_in_sfu_overall(self):
        path = Path(__file__).resolve().parents[1] / "data" / "d2-cross-division-2026-27.json"
        evidence = json.loads(path.read_text())
        evidence["men"]["games"] = [g for g in evidence["men"]["games"] if g["id"] == "6679190"]
        team_id = "simon-fraser-university"
        teams = {team_id: {"d2_confirmed": True, "w": 2, "l": 4, "elo": 1473.8}}
        opponents, results = collect(teams, {}, evidence, "men", self.today)
        self.assertEqual(list(opponents), ["outside-washington"])
        self.assertEqual(len(results), 1)
        result, = results
        self.assertEqual((result["id"], result["date"], result["away"], result["home"]),
                         ("6679190", "2026-11-17", team_id, "outside-washington"))
        self.assertEqual((result["away_score"], result["home_score"]), (59, 96))
        self.assertTrue(result["counts_overall"])
        self.assertFalse(result["elo_eligible"])
        self.assertFalse(result["conference_game"])
        self.assertEqual(collect(teams, {}, evidence, "women", self.today), ({}, []))
        publish_overall_records(teams, [], results)
        self.assertEqual(teams[team_id], {
            "d2_confirmed": True, "w": 2, "l": 4, "elo": 1473.8, "overall_w": 0, "overall_l": 1,
        })

    def test_simon_fraser_verified_wins_complete_overall_not_retro(self):
        path = Path(__file__).resolve().parents[1] / "data" / "d2-cross-division-2026-27.json"
        evidence = json.loads(path.read_text())
        team_id = "simon-fraser-university"
        teams = {team_id: {"d2_confirmed": True, "w": 2, "l": 4, "elo": 1473.8},
                 "azusa-pacific": {"d2_confirmed": False, "not_eligible_for_dii_elo": True}}
        opponents, results = collect(teams, {}, evidence, "men", self.today)
        self.assertEqual({k: v["division"] for k, v in opponents.items()}, {
            "outside-washington": "DI", "outside-azusa-pacific": "DIII",
            "outside-langara-college": "CCAA (Canada)",
        })
        by_id = {g["id"]: g for g in results}
        langara, azusa = by_id["6663503"], by_id["6675044"]
        self.assertEqual((langara["away"], langara["away_score"], langara["home"], langara["home_score"]),
                         ("outside-langara-college", 66, team_id, 109))
        self.assertEqual((azusa["away"], azusa["away_score"], azusa["home"], azusa["home_score"]),
                         (team_id, 74, "outside-azusa-pacific", 66))
        self.assertFalse(langara["neutral"])
        self.assertTrue(azusa["neutral"])
        for game in (langara, azusa):
            self.assertTrue(game["verified"])
            self.assertTrue(game["counts_overall"])
            self.assertFalse(game["elo_eligible"])
            self.assertFalse(game["conference_game"])
            self.assertNotIn("start_time", game)
        self.assertEqual(collect(teams, {"upstream-alias": {"ncaa_id": "6675044"}}, evidence,
                                 "men", self.today)[1], [g for g in results if g["id"] != "6675044"])
        self.assertEqual(collect(teams, {}, evidence, "women", self.today), ({}, []))
        wins, losses = record_results(teams, [], results)
        self.assertEqual(wins, {team_id: 2})
        self.assertEqual(losses, {team_id: 1})
        publish_overall_records(teams, [], results)
        self.assertEqual((teams[team_id]["w"], teams[team_id]["l"], teams[team_id]["elo"]), (2, 4, 1473.8))
        ambiguous = copy.deepcopy(evidence)
        langara_team = next(o for o in ambiguous["men"]["opponents"] if o["id"] == "outside-langara-college")
        langara_team["division"] = "CCAA"
        self.assertNotIn("outside-langara-college", collect(teams, {}, ambiguous, "men", self.today)[0])

    def test_algoma_mens_final_updates_only_lake_superior_state_overall(self):
        path = Path(__file__).resolve().parents[1] / "data" / "d2-cross-division-2026-27.json"
        evidence = json.loads(path.read_text())
        evidence["men"]["games"] = [g for g in evidence["men"]["games"] if g["id"] == "6678988"]
        teams = {"lake-superior-state": {"d2_confirmed": True}}
        today = date(2026, 12, 15)
        opponents, results = collect(teams, {}, evidence, "men", today)
        self.assertEqual(opponents["outside-algoma"]["division"], "U SPORTS (Canada)")
        game, = results
        self.assertEqual((game["id"], game["date"], game["away"], game["home"]),
                         ("6678988", "2026-12-12", "outside-algoma", "lake-superior-state"))
        self.assertEqual((game["start_time"], game["venue"]),
                         ("11:00 AM ET", "Bud Cooper Gymnasium · Sault Ste. Marie, MI"))
        self.assertEqual((game["status"], game["away_score"], game["home_score"]), ("final", 49, 104))
        self.assertIn("id=4872", game["official_box_url"])
        self.assertTrue(game["verified"])
        self.assertTrue(game["nonmember_opponent"])
        self.assertFalse(game["neutral"])
        self.assertFalse(game["elo_eligible"])
        self.assertFalse(game["conference_game"])
        self.assertTrue(game["counts_overall"])
        self.assertFalse(game["exhibition"])
        self.assertEqual(record_results(teams, [], results), ({"lake-superior-state": 1}, {}))
        self.assertEqual(collect(teams, {"official-id-alias": {"ncaa_id": game["id"]}},
                                 evidence, "men", today), ({}, []))
        self.assertEqual(collect(teams, {"existing-date-pair": game}, evidence, "men", today), ({}, []))
        self.assertEqual(collect(teams, {}, evidence, "women", today), ({}, []))
        self.assertEqual(collect(teams, {}, evidence, "men", date(2026, 12, 10)), ({}, []))
        row, = evidence["men"]["games"]
        row["exhibition"] = None
        row["status_note"] = "Classification still pending"
        self.assertEqual(collect(teams, {}, evidence, "men", today), ({}, []))
        row.update(status="scheduled", away_score=None, home_score=None)
        _, unresolved = collect(teams, {}, evidence, "men", today)
        self.assertFalse(unresolved[0]["counts_overall"])
        self.assertTrue(unresolved[0]["score_pending"])

    def test_algoma_womens_final_updates_only_lake_superior_state_overall(self):
        path = Path(__file__).resolve().parents[1] / "data" / "d2-cross-division-2026-27.json"
        evidence = json.loads(path.read_text())
        evidence["women"]["games"] = [g for g in evidence["women"]["games"] if g["id"] == "6663711"]
        lid = "lake-superior-state-university"
        teams = {lid: {"d2_confirmed": True, "w": 3, "l": 3, "elo": 1530.0}}
        opponents, results = collect(teams, {}, evidence, "women", date(2026, 12, 10))
        self.assertEqual(opponents["outside-algoma"]["division"], "U SPORTS (Canada)")
        game, = results
        self.assertEqual((game["id"], game["date"], game["away"], game["home"]),
                         ("6663711", "2026-11-09", "outside-algoma", lid))
        self.assertEqual((game["away_score"], game["home_score"]), (52, 88))
        self.assertEqual((game["start_time"], game["venue"]), ("5:30 PM ET", "Bud Cooper Gymnasium"))
        self.assertTrue(game["official_box_url"].endswith("/4901"))
        self.assertTrue(game["counts_overall"])
        self.assertFalse(game["elo_eligible"])
        self.assertFalse(game["conference_game"])
        self.assertFalse(game["exhibition"])
        self.assertEqual(record_results(teams, [], results), ({lid: 1}, {}))
