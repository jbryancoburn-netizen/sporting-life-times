import copy
import datetime as dt
import unittest

from scripts.d2_retro_efficiency import enrich, match

NOW = dt.datetime.fromisoformat("2026-12-04T15:00:00-05:00")
ALIAS = {"season":"2026-27","men":{},"women":{}}


def totals(points):
    return {"teamStats":{"points":str(points),"fieldGoalsAttempted":"60","freeThrowsAttempted":"18",
        "offensiveRebounds":"12","turnovers":"14","freeThrowsMade":"12","threePointsMade":str(points%2),
        "fieldGoalsMade":str((points-12)//2)}}


def box(g, *, gender="men", reverse=False):
    return {"contestId":g["ncaa_id"],"division":2,"status":"F","sportCode":"MBB" if gender=="men" else "WBB",
            "teams":[{"teamId":g["away"],"seoname":g["away"],"isHome":reverse},
                     {"teamId":g["home"],"seoname":g["home"],"isHome":not reverse}],
            "teamBoxscore":[{"teamId":g["away"],**totals(g["away_score"])},
                            {"teamId":g["home"],**totals(g["home_score"])}]}


def game(i, away, home, day=1, **kwargs):
    return {"id":str(7000000+i),"ncaa_id":str(7000000+i),"away":away,"home":home,"date":f"2026-12-{day:02}",
            "away_score":66,"home_score":77,"status":"final","verified":True,"elo_eligible":True,"neutral":False,**kwargs}


def data(rows, *, gender="men"):
    ids=sorted({g[s] for g in rows for s in ("away","home")})
    return {"division":"II","gender":gender,"season":"2026-27","games":rows,
            "teams":[{"id":k,"slug":k,"elo":1500+int(k[1:])} for k in ids]}


class D2Efficiency(unittest.TestCase):
    def test_exact_score_and_edition_and_neutral_orientation(self):
        g=game(1,"t0","t1",neutral=True)
        keys=["t0","t1"]
        raw=box(g,reverse=True)
        self.assertAlmostEqual(match(raw,g["ncaa_id"],g,keys,"men"),70.55)
        self.assertIsNone(match(raw,g["ncaa_id"],g,keys,"women"))
        self.assertIsNone(match(raw,g["ncaa_id"],dict(g,neutral=False),keys,"men"))
        self.assertIsNone(match(raw,g["ncaa_id"],g,["bad",keys[1]],"men"))
        self.assertIsNone(match(raw,g["ncaa_id"],dict(g,home_score=78),keys,"men"))
        raw["teamBoxscore"][1]["teamStats"]["turnovers"]=None
        self.assertIsNone(match(raw,g["ncaa_id"],g,keys,"men"))

    def test_distinguishes_team_rating_coverage_from_national_ranks(self):
        rows=[game(j*5+i,f"t{j}",f"t{(j+i+1)%32}") for j in range(32) for i in range(3)]
        d=data(rows)
        responses={g["ncaa_id"]:box(g) for g in rows}
        model,cache=enrich(d,ALIAS,NOW,200,fetch=responses.get)
        self.assertTrue(model["national_ranks"])
        self.assertEqual(model["rated_teams"],32)
        self.assertEqual(model["verified_boxes"],96)
        self.assertTrue(all("offense_rank" in row and "defense_rank" in row for row in model["teams"]))
        # If only one team's neighborhood is sampled, numbers may appear
        # but no national label or rank number may be assigned.
        all_model,_=enrich(d,ALIAS,NOW,200,fetch=lambda cid:responses.get(cid) if int(cid)%10>=5 else None)
        self.assertFalse(all_model["national_ranks"])
        self.assertTrue(all("offense_rank" not in row for row in all_model["teams"]))
        self.assertTrue(all(t["elo"]==1500+int(t["id"][1:]) for t in d["teams"]))
        d["efficiency_box_cache"]=cache
        replay,after=enrich(d,ALIAS,NOW,0,fetch=lambda _:self.fail("hit network"))
        self.assertEqual(model,replay)
        self.assertEqual(cache,after)

    def test_revised_score_invalidates_cache_and_duplicate_contest_is_excluded(self):
        rows=[game(i,"t0","t1",day=i) for i in (1,2,3)]
        d=data(rows)
        responses={g["ncaa_id"]:box(g) for g in rows}
        model,d["efficiency_box_cache"]=enrich(d,ALIAS,NOW,3,fetch=responses.get)
        self.assertEqual(model["rated_teams"],2)
        revised=copy.deepcopy(d)
        revised["games"][0]["home_score"]+=1
        model,_=enrich(revised,ALIAS,NOW,0)
        self.assertEqual(model["verified_boxes"],2)
        self.assertEqual(model["rated_teams"],0)
        d["games"][0]["ncaa_id"]=d["games"][1]["ncaa_id"]
        model,_=enrich(d,ALIAS,NOW,0)
        self.assertEqual(model["verified_boxes"],1)
