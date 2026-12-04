import datetime as dt
import json
import tempfile
import unittest
from pathlib import Path

from scripts.d2_verified_boxscores import (
    SEASON, archive_fit, archive_matches, collect, official_box, publish_boxscores,
)
from scripts.build_d2_basketball import normalise_espn_game, quarantine_non_dii_charleston

TODAY = dt.date(2026,12,4)
CROSSWALK = {"season":SEASON,"men":{},"women":{}}


def game(index=1, **kwargs):
    return {"id":f"g{index}","date":f"2026-12-{index:02}", "away":"away","home":"home",
            "away_score":68,"home_score":72, "ncaa_id":str(6666600+index),
            "status":"final","verified":True,"elo_eligible":True,"neutral":False,**kwargs}


def ncaa(g,gender="men",neutral_reverse=False):
    stats=lambda pts:{"points":str(pts),"fieldGoalsMade":"25","fieldGoalsAttempted":"62","freeThrowsMade":"12",
                      "freeThrowsAttempted":"19","threePointsMade":str(pts-62),"threePointsAttempted":"21",
                      "offensiveRebounds":"10","turnovers":"14","totalRebounds":"35"}
    return {"contestId":g["ncaa_id"],"division":2,"sportCode":"MBB" if gender=="men" else "WBB","status":"F",
            "teams":[{"teamId":"18","seoname":"away-slug","isHome":neutral_reverse},
                     {"teamId":"143","seoname":"home-slug","isHome":not neutral_reverse}],
            "teamBoxscore":[{"teamId":"18","teamStats":stats(g["away_score"]),"playerStats":[
                {"id":"1","firstName":"Jordan","lastName":"Player","points":g["away_score"],"minutesPlayed":"25:17"}]},
                {"teamId":143,"teamStats":stats(g["home_score"]),"playerStats":[
                    {"id":22,"firstName":"Alex","lastName":"Player","points":g["home_score"]}]}]}


def ledger(rows,gender="men"):
    return {"division":"II","gender":gender,"season":SEASON,
            "teams":[{"id":"away","slug":"away-slug"},{"id":"home","slug":"home-slug"}],"games":rows}


class VerifiedBoxscores(unittest.TestCase):
    def test_source_validation_separates_team_totals_and_incomplete_players(self):
        g=game(); raw=ncaa(g)
        slugs=["away-slug","home-slug"]
        box=official_box(raw,g["ncaa_id"],g,slugs,"men")
        self.assertEqual(box["away_players"][0]["minutes"],"25:17")
        self.assertNotIn("ast",box["away_stats"])
        self.assertIsNone(official_box(raw,g["ncaa_id"],g,slugs,"women"))
        self.assertIsNone(official_box(raw,g["ncaa_id"],{**g,"away_score":69},slugs,"men"))
        reversed_raw=ncaa(g,neutral_reverse=True)
        self.assertIsNone(official_box(reversed_raw,g["ncaa_id"],g,slugs,"men"))
        self.assertIsNotNone(official_box(reversed_raw,g["ncaa_id"],{**g,"neutral":True},slugs,"men"))
        raw["teamBoxscore"][0]["playerStats"][0]["points"]=67
        self.assertEqual(official_box(raw,g["ncaa_id"],g,slugs,"men")["away_players"],[])

    def test_archive_and_model_share_the_same_verified_possessions(self):
        games=[game(i) for i in range(1,4)]
        index={g["ncaa_id"]:ncaa(g) for g in games}
        d=ledger(games)
        coverage,ratings,boxes,misses=collect(d,CROSSWALK,{},TODAY,fetch=index.get)
        self.assertEqual(coverage["published_boxes"],3)
        self.assertEqual(coverage["complete_player_boxes"],3)
        self.assertEqual(ratings["verified_boxes"],3)
        self.assertEqual(ratings["rated_teams"],2)
        self.assertFalse(ratings["national_ranks"])
        self.assertEqual(misses,{})
        self.assertEqual(ratings,archive_fit(d,games,boxes,TODAY.isoformat()))
        revised={**games[0],"home_score":73}
        self.assertFalse(archive_matches(boxes[games[0]["id"]],revised,revised["ncaa_id"]))
        cover2,rate2,_,_=collect(ledger([revised,*games[1:]]),CROSSWALK,boxes,TODAY,budget=0)
        self.assertEqual(cover2["published_boxes"],2)
        self.assertEqual(rate2["rated_teams"],0)

    def test_missing_team_box_precedes_player_only_retry(self):
        missing, partial = game(1), game(2)
        known = ncaa(partial)
        known["teamBoxscore"][0]["playerStats"] = []
        old = official_box(known, partial["ncaa_id"], partial, ["away-slug","home-slug"], "men")
        calls = []
        def fetch(cid):
            calls.append(cid)
            return ncaa(missing)
        coverage, _, _, _ = collect(ledger([missing,partial]),CROSSWALK,{partial["id"]:old},
                                  TODAY,fetch=fetch,budget=1)
        self.assertEqual(calls,[missing["ncaa_id"]])
        self.assertEqual(coverage["published_boxes"],2)
        self.assertEqual(coverage["complete_player_boxes"],1)
        self.assertEqual(coverage["unavailable"],{})

    def test_daily_shards_and_local_school_source_gate(self):
        g=game()
        with tempfile.TemporaryDirectory() as location:
            path=Path(location)/"d2-men-2026-27.json"
            path.write_text(json.dumps(ledger([g])))
            report,_=publish_boxscores(path,CROSSWALK,dt.datetime(2026,12,4),budget=1,duration=5,
                                       fetch=lambda _:ncaa(g))
            self.assertEqual(report["published_boxes"],1)
            date=Path(location)/"d2-boxscores/men/2026-12-01.json"
            public=json.loads(date.read_text())
            self.assertEqual((public["division"],public["gender"],public["date"]),("II","men",g["date"]))
            self.assertEqual(list(public["games"]),[g["id"]])
        fallback={**official_box(ncaa(g),g["ncaa_id"],g,["away-slug","home-slug"],"men"),
                  "source_type":"school","official_url":"https://university.example/boxscore"}
        missing={**g,"ncaa_id":None}
        coverage,ratings,_,_=collect(ledger([missing]),CROSSWALK,{},TODAY,fetch=lambda _:None,
                                      school_sources={g["id"]:{"url":fallback["official_url"]}},
                                      school_fetch=lambda *args:fallback)
        self.assertEqual(coverage["published_boxes"],1)
        self.assertEqual(ratings["verified_boxes"],1)

    def test_known_di_charleston_is_not_west_virginia_charleston(self):
        old={"espn-d2-401931655":{"home":"charleston","provider_game_id":"401931655"},
             "valid":{"home":"charleston","provider_game_id":"different"}}
        self.assertEqual(len(quarantine_non_dii_charleston(old,"men")),1)
        self.assertEqual(set(old),{"valid"})
        self.assertIsNone(normalise_espn_game({"id":"401926813"},"2026-11-06","men"))

    def test_score_repair_requires_exact_reversal_and_two_independent_schools(self):
        from scripts.d2_verified_boxscores import reconcile_verified_scores
        g=game()
        fix={k:g[k] for k in ("date","away","home","ncaa_id")}
        fix.update(prior=[68,72],official=[72,68],
                   evidence=["https://away.example/boxscore","https://home.example/boxscore"])
        evidence={"season":SEASON,"score_corrections":{"men":{g["id"]:fix}}}
        games={g["id"]:{**g}}
        self.assertEqual(reconcile_verified_scores(games,evidence,"women"),0)
        self.assertEqual(reconcile_verified_scores(games,evidence,"men"),1)
        self.assertEqual((games[g["id"]]["away_score"],games[g["id"]]["home_score"]),(72,68))
        self.assertEqual(reconcile_verified_scores(games,evidence,"men"),0)
        self.assertEqual(reconcile_verified_scores({g["id"]:{**g,"away_score":58}},evidence,"men"),0)
        fix["evidence"]=["https://away.example/1","https://away.example/2"]
        self.assertEqual(reconcile_verified_scores({g["id"]:{**g}},evidence,"men"),0)
