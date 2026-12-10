import copy
from datetime import datetime, timezone
import json
from pathlib import Path
import unittest

from scripts.d2_elo_chronology import game_sort_key
from scripts.d2_mens_retro_forecasts import VERSION, publish, tipoff
from scripts.d2_verified_records import record_results
from scripts.d2_verified_site_orientation import (
    FINAL_BOX_URLS, FINAL_ID, TAG, UPCOMING_ID, apply_orientation, reorient_archived_box, reviewed_school_box_source,
)

NOW = datetime(2026,12,10,1,tzinfo=timezone.utc)
ROOT = Path(__file__).resolve().parents[1]
EVIDENCE = json.loads((ROOT/"data/d2-exact-home-away-review-2026-27.json").read_text())
# Keep this fixture suite scoped to its two original CIAA reviews.
EVIDENCE["fixtures"] = {i:EVIDENCE["fixtures"][i] for i in (FINAL_ID,UPCOMING_ID)}
VUU = "virginia-union"
WSSU = "winston-salem-state"
BOX_URL = next(url for url in FINAL_BOX_URLS if "vuusports" in url)


def game(id_, *, corrected=False):
    p = EVIDENCE["fixtures"][id_]
    a,h = (p["away"],p["home"]) if corrected else (p["home"],p["away"])
    row = dict(id=id_,date=p["date"],status=p["status"],start_time=p["start_time"],neutral=False,
        away=a,home=h,verified=True,elo_eligible=True,away_score=p.get("points",{}).get(a),
        home_score=p.get("points",{}).get(h),venue_source_url="https://theciaa.com/check.csv",
        source_url="https://www.ncaa.com/game/6664847" if id_==FINAL_ID else p["away_source_url"],
        venue=p["venue"] if id_==FINAL_ID or corrected else p["accepted_prior_venues"][0])
    if id_ == FINAL_ID:
        row.update(ncaa_id=id_,conference_game=True,conference_game_sources=["https://theciaa.com/"])
    return row


def saved(g, capture):
    return {"model":VERSION,"away":g["away"],"home":g["home"],"neutral":False,
            "tipoff":tipoff(g).isoformat(),"captured_at":capture.isoformat(),"home_win_pct":55.5,"home_margin":2.5}


class SiteOrientationTest(unittest.TestCase):
    def test_points_records_chronology_and_evidence(self):
        final = game(FINAL_ID)
        next_game = game(UPCOMING_ID)
        examples={r["id"]:r for r in (final,next_game)}
        teams={name:{"id":name} for name in (VUU,WSSU)}
        prior = copy.deepcopy(list(examples.values()))
        winloss = record_results(teams,examples.values())
        chronology = sorted(examples.values(),key=game_sort_key)
        before = [game_sort_key(g) for g in chronology]
        result=apply_orientation("men",examples,prior,EVIDENCE,NOW)
        self.assertEqual(result,{"corrected_orientation":2})
        self.assertEqual((final["away"],final["home"],final["away_score"],final["home_score"]),
                         (VUU,WSSU,65,36))
        self.assertEqual((next_game["away"],next_game["home"],next_game["start_time"],next_game["venue"]),
                         (WSSU,VUU,"7:30 PM ET","Barco-Stevens Hall · Richmond, VA"))
        self.assertEqual(record_results(teams,examples.values()),winloss)
        self.assertEqual(final["conference_game_sources"],prior[0]["conference_game_sources"])
        self.assertEqual((final["conference_game"],final["ncaa_id"]),(True,FINAL_ID))
        self.assertNotIn("conference_game",next_game)
        self.assertEqual([game_sort_key(g) for g in chronology],before)
        self.assertEqual(set(examples),{FINAL_ID,UPCOMING_ID})
        self.assertEqual([g["source_url"] for g in chronology],[g["source_url"] for g in prior])
        self.assertEqual(next_game["site_orientation_correction"]["prior_site_as_reported"]["venue"],prior[1]["venue"])
        self.assertEqual(apply_orientation("men",examples,prior,EVIDENCE,NOW),{"already_correct":2})

    def test_rolling_forecast_rekeys_without_reusing_old_receipt(self):
        old = game(UPCOMING_ID)
        old["retro_mens_pick"] = saved(old,NOW)
        new = copy.deepcopy(old)
        ledger={UPCOMING_ID:new}
        self.assertEqual(apply_orientation("men",ledger,[old],EVIDENCE,NOW).get("corrected_orientation"),1)
        self.assertNotIn("retro_mens_pick",new)
        teams={name:{"id":name} for name in (VUU,WSSU)}
        publish(ledger,teams,{"games":[old]},NOW,20,65)
        self.assertEqual(new["retro_mens_pick"]["home"],VUU)
        self.assertNotEqual(new["retro_mens_pick"],old["retro_mens_pick"])
        self.assertEqual(new["retro_mens_pick"]["tipoff"],old["retro_mens_pick"]["tipoff"])
        self.assertEqual(old["retro_mens_pick"]["home"],WSSU)
        before=copy.deepcopy(new)
        self.assertEqual(apply_orientation("men",ledger,[new],EVIDENCE,tipoff(new)).get("already_correct"),1)
        self.assertEqual(new,before)

    def test_hold_if_frozen_or_input_conflicts_or_other_edition(self):
        before=game(FINAL_ID)
        before["retro_mens_pick"]=saved(before,datetime(2026,11,21,12,tzinfo=timezone.utc))
        final=copy.deepcopy(before)
        self.assertEqual(apply_orientation("men",{FINAL_ID:final},[before],EVIDENCE,NOW).get("protected_pick_identity"),1)
        self.assertEqual(final,before)
        next_game=game(UPCOMING_ID)
        self.assertEqual(apply_orientation("men",{UPCOMING_ID:next_game},[],EVIDENCE,tipoff(next_game)).get("already_at_tip_or_unexpected_score"),1)
        self.assertEqual(apply_orientation("women",{FINAL_ID:final},[],EVIDENCE,NOW),{})
        for bad,reason in [
            (dict(game(FINAL_ID),away_score=35),"score_or_ncaa_conflict"),
            (dict(game(FINAL_ID),ncaa_id="1"),"score_or_ncaa_conflict"),
            (dict(game(UPCOMING_ID),start_time="5:30 PM ET"),"status_or_tip_conflict"),
            (dict(game(FINAL_ID),neutral=True),"status_or_tip_conflict"),
            (dict(game(FINAL_ID),venue="Third Place"),"unknown_prior_venue"),
        ]:
            original=copy.deepcopy(bad)
            self.assertEqual(apply_orientation("men",{bad["id"]:bad},[],EVIDENCE,NOW).get(reason),1)
            self.assertEqual(bad,original)
        dup=dict(game(FINAL_ID),id="duplicate")
        self.assertEqual(apply_orientation("men",{FINAL_ID:game(FINAL_ID),"duplicate":dup},[],EVIDENCE,NOW).get("identity_conflict"),1)

    def test_full_archive_remaps_without_mutating_school_evidence(self):
        g=game(FINAL_ID)
        box={**g,"source_type":"school","official_url":BOX_URL,
             "away_stats":{"points":36},"home_stats":{"points":65},
             "away_players":[{"name":"Rams","points":36}],"home_players":[{"name":"Panthers","points":65}]}
        source={"url":BOX_URL,"away_name":"Winston-Salem","home_name":"Virginia Union"}
        self.assertIs(reorient_archived_box(g,box),box)
        apply_orientation("men",{FINAL_ID:g},[],EVIDENCE,NOW)
        corrected=reorient_archived_box(g,box)
        self.assertEqual(corrected["away_players"],box["home_players"])
        self.assertEqual(corrected["home_players"],box["away_players"])
        self.assertEqual(corrected["away_stats"],box["home_stats"])
        self.assertEqual(corrected["official_url"],box["official_url"])
        self.assertEqual((box["away"],box["home"],box["away_score"],box["home_score"]),(WSSU,VUU,36,65))
        self.assertEqual(reviewed_school_box_source(g,source)["away_name"],"Virginia Union")
        self.assertEqual(source["away_name"],"Winston-Salem")
        unrelated=dict(g,id="6667793")
        self.assertIs(reorient_archived_box(unrelated,box),box)


if __name__=="__main__":
    unittest.main()
