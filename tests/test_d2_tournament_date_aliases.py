import json
import unittest
from copy import deepcopy
from scripts import build_d2_basketball as d2


class TournamentCrossDateAliases(unittest.TestCase):
    def setUp(self):
        self.data=json.loads((d2.DATA/"d2-verified-tournaments-2026-27.json").read_text())
        self.evidence=self.data["ncaa_cross_date_aliases"]

    def ledger(self, gender):
        rule=next(r for r in self.evidence if r["gender"]==gender)
        canonical=deepcopy(next(g for g in self.data[gender] if g["id"]==rule["organizer_id"]))
        old_id=rule["ncaa_id"]
        retired={"id":old_id,"ncaa_id":old_id,"source":"NCAA scoreboard",
                 "source_url":"https://www.ncaa.com/game/"+old_id,
                 "date":"2026-11-01","start_time":"1:30 AM ET" if gender=="men" else "1:00 AM ET",
                 "away":canonical["home"],"home":canonical["away"],
                 "away_score":canonical["home_score"],"home_score":canonical["away_score"],
                 "neutral":False,"verified":True,"elo_eligible":True,"status":"final","network":"Verified TV"}
        return rule,canonical,retired,{canonical["id"]:canonical,old_id:retired}

    def test_both_late_hawaii_finals_keep_organizer_id_and_neutral_facts(self):
        for gender in ("men","women"):
            with self.subTest(gender=gender):
                rule,canonical,retired,games=self.ledger(gender)
                self.assertEqual(d2.reconcile_verified_tournament_date_aliases(gender,games,self.evidence),1)
                self.assertEqual(list(games),[rule["organizer_id"]])
                retained=games[rule["organizer_id"]]
                self.assertEqual((retained["date"],retained["neutral"],retained["venue"]),
                                 ("2026-10-31",True,canonical["venue"]))
                self.assertEqual(retained["source_url"],self.data["source_url"])
                self.assertEqual(retained["ncaa_id"],rule["ncaa_id"])
                self.assertEqual(retained["game_id_aliases"],[rule["ncaa_id"]])
                self.assertEqual(retained["official_schedule_sources"],[rule["organizer_url"],retired["source_url"]])
                self.assertEqual(retained["network"],"Verified TV")
                self.assertEqual(retained["start_time_utc"],rule["start_time_utc"])
                self.assertEqual(d2.reconcile_verified_tournament_date_aliases(gender,games,self.evidence),0)

    def test_wont_merge_other_games_conflicts_or_ambiguous_fallback_clock(self):
        for field, bad in [
              ("away","new-team"),("away_score",109),("date","2026-11-02"),
              ("start_time","1:31 AM ET"),("verified",False),("status","scheduled"),
              ("source","ESPN DII scoreboard (canonical DII opponents)"),
              # Same visible 1:30 AM during the second DST fold is a different instant.
              ("start_time_utc","2026-11-01T06:30:00Z"),
        ]:
            with self.subTest(field=field):
                _,_,retired,games=self.ledger("men")
                retired[field]=bad
                before=deepcopy(games)
                self.assertEqual(d2.reconcile_verified_tournament_date_aliases("men",games,self.evidence),0)
                self.assertEqual(games,before)

    def test_gender_mismatch_cannot_merge(self):
        _,_,_,games=self.ledger("men")
        self.assertEqual(d2.reconcile_verified_tournament_date_aliases("women",games,self.evidence),0)


if __name__=="__main__":
    unittest.main()
