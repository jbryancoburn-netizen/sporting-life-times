import copy
from datetime import datetime, timezone
import json
from pathlib import Path
import unittest
from scripts.d2_mens_retro_forecasts import VERSION, tipoff
from scripts.d2_verified_site_orientation import (
    CLAYTON_FINAL_ID, CLAYTON_REVIEW, TAG, apply_orientation, reorient_archived_box,
)
from scripts.d2_verified_venue_recovery import apply_reviewed_site_roles

ROOT=Path(__file__).resolve().parents[1]
NOW=datetime(2026,12,10,1,tzinfo=timezone.utc)
EVIDENCE=json.loads((ROOT/"data/d2-exact-home-away-review-2026-27.json").read_text())
NEUTRAL=json.loads((ROOT/"data/d2-audited-neutral-finals-2026-27.json").read_text())
P=CLAYTON_REVIEW

def clayton():
    return dict(id=CLAYTON_FINAL_ID,ncaa_id=P["ncaa_id"],date=P["date"],status="final",
                verified=True,elo_eligible=True,away=P["home"],home=P["away"],away_score=82,
                home_score=81,neutral=False,conference_game=False,start_time=P["accepted_prior_start_times"][0],
                venue=P["accepted_prior_venues"][0],source_url=P["away_source_url"])

def points(game):
    return {game[side]:game[side+"_score"] for side in ("away","home")}

def frozen(g):
    return dict(model=VERSION,away=g["away"],home=g["home"],neutral=g["neutral"],
                tipoff=tipoff(g).isoformat(),captured_at="2026-11-19T12:00:00+00:00",
                home_win_pct=60,home_margin=4)

class AuditedSites(unittest.TestCase):
    def test_reversed_final_corrects_site_and_clock_only(self):
        g=clayton()
        rematch={**g,"id":"nov23-rematch","ncaa_id":"different-id","date":"2026-11-23",
                 "home_score":99,"away_score":89}
        prior=copy.deepcopy([g,rematch])
        games={r["id"]:r for r in (g,rematch)}
        self.assertEqual(apply_orientation("men",games,prior,EVIDENCE,NOW)["corrected_orientation"],1)
        self.assertEqual((g["away"],g["home"],g["venue"],g["start_time"]),
                         (P["away"],P["home"],P["venue"],"7:00 PM ET"))
        self.assertEqual(points(g),points(prior[0]))
        self.assertEqual(rematch,prior[1])
        self.assertEqual(len(games),2)
        for key in ("id","ncaa_id","date","source_url","verified","elo_eligible","conference_game","neutral"):
            self.assertEqual(g[key],prior[0][key])
        self.assertEqual(g["site_orientation_correction"]["prior_site_as_reported"]["start_time"],"6:00 PM ET")
        self.assertEqual(g["site_orientation_correction"]["method"],TAG)
        self.assertEqual(apply_orientation("men",games,prior,EVIDENCE,NOW)["already_correct"],1)

    def test_guard_changed_scores_source_and_frozen_picks(self):
        for changed,guard in [({"away_score":83},"score_or_ncaa_conflict"),({"date":"2026-11-23"},"identity_conflict"),
                              ({"ncaa_id":"unrelated"},"score_or_ncaa_conflict"),({"start_time":"5:00 PM ET"},"status_or_tip_conflict")]:
            g={**clayton(),**changed}
            original=copy.deepcopy(g)
            self.assertEqual(apply_orientation("men",{g["id"]:g},[],EVIDENCE,NOW)[guard],1)
            self.assertEqual(g,original)
        g=clayton()
        g["retro_mens_pick"]=frozen(g)
        original=copy.deepcopy(g)
        self.assertEqual(apply_orientation("men",{g["id"]:g},[],EVIDENCE,NOW)["protected_pick_identity"],1)
        self.assertEqual(g,original)

    def test_archive_moves_entire_groups_but_cannot_guess_a_source(self):
        g=clayton()
        box={**g,"source_type":"school","official_url":P["home_source_url"],
             "away_stats":{"points":82,"reb":41},"home_stats":{"points":81,"reb":38},
             "away_players":[{"name":"Clayton player","points":19}],
             "home_players":[{"name":"Anderson player","points":20}]}
        original=copy.deepcopy(box)
        apply_orientation("men",{g["id"]:g},[],EVIDENCE,NOW)
        swapped=reorient_archived_box(g,box)
        self.assertEqual(points(swapped),points(box))
        self.assertEqual(swapped["away_players"],box["home_players"])
        self.assertEqual(swapped["home_players"],box["away_players"])
        self.assertEqual(swapped["away_stats"],box["home_stats"])
        self.assertEqual(swapped["home_stats"],box["away_stats"])
        self.assertEqual(box,original)
        bad={**box,"official_url":"https://example.com/suspect"}
        self.assertIs(reorient_archived_box(g,bad),bad)

    def test_neutral_games_never_change_identity_result_or_frozen_picks(self):
        for edition,rows in NEUTRAL["reviewed_roles"].items():
            for r in rows.values():
                with self.subTest(id=r["id"]):
                    old=dict({k:r[k] for k in ("id","date","away","home","away_score","home_score","status","venue")},
                             verified=True,elo_eligible=True,neutral=False,conference_game=False,start_time="5:00 PM ET")
                    g=copy.deepcopy(old)
                    self.assertEqual(apply_reviewed_site_roles(edition,[g],NEUTRAL),1)
                    self.assertTrue(g["neutral"])
                    for k in old.keys()-{"neutral"}:
                        self.assertEqual(g[k],old[k])
                    self.assertEqual(apply_reviewed_site_roles(edition,[g],NEUTRAL),0)
                    bad={**old,"home_score":old["home_score"]-1}
                    self.assertEqual(apply_reviewed_site_roles(edition,[bad],NEUTRAL),0)
                    self.assertEqual(apply_reviewed_site_roles(edition,[old],NEUTRAL,[{**old,"retro_mens_pick":frozen(old)}]),0)
                    if r["id"]=="6676974":
                        self.assertEqual(g["home_score"],78)
                        self.assertEqual(g["site_review_score_dispute"]["status"],"unresolved")
