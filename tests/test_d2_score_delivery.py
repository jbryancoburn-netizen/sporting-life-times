import unittest
from datetime import date
from scripts.build_d2_basketball import (apply_psac_guest, apply_psac_guest_finals, enforce_dii_elo_member_gate,
    merge_ncaa_contest, normalise_legacy, resolve_psac_guest)


class ScoreDeliveryTests(unittest.TestCase):
    def test_preserves_current_clock_and_ignores_pregame_rollback(self):
        raw = {"gameID": "1234567", "gameState": "live", "currentPeriod": "2nd Half",
               "contestClock": "4:09", "away": {"names": {"short": "Away"}, "score": "50"},
               "home": {"names": {"short": "Home"}, "score": "54"}}
        live, _, _ = normalise_legacy(raw, "2026/12/04", "men")
        games = {}
        merge_ncaa_contest(games, live, "away", "home")
        self.assertEqual((games["1234567"]["period"], games["1234567"]["clock"]), ("2nd Half","4:09"))
        self.assertEqual(merge_ncaa_contest(games, {**live,"status":"scheduled"}, "away","home"), "kept_live")
        merge_ncaa_contest(games, {**live,"away_score": 53, "clock":"3:31"}, "away","home")
        self.assertEqual((games["1234567"]["away_score"],games["1234567"]["clock"]), (53,"3:31"))
        merge_ncaa_contest(games, {**live,"status":"final","away_score":60}, "away","home")
        self.assertNotIn("clock",games["1234567"])

    def test_lackawanna_is_visible_but_not_rated_in_either_edition(self):
        for conference in ("PSAC","Pennsylvania State Athletic Conference"):
            teams = {"clarion":{"id":"clarion","d2_confirmed":True,"conference":conference},
                     "other":{"id":"other","d2_confirmed":True,"conference":"ECC"},
                     "unverified":{"id":"unverified","d2_confirmed":False}}
            apply_psac_guest(teams)
            raw = {"id":"6659439","date":"2026-12-04","source_provider":"NCAA open scoreboard mirror",
                   "status":"final","away_score":47,"home_score":77,"conference_game":True}
            guest={"name":"Lackawanna College"}
            self.assertEqual(resolve_psac_guest(raw,None,"other",guest,{},teams),("lackawanna-college","other"))
            self.assertEqual(resolve_psac_guest(raw,None,"unverified",guest,{},teams),(None,"unverified"))
            self.assertEqual(resolve_psac_guest({**raw,"source_provider":"ESPN"},None,"clarion",guest,{},teams),
                             (None,"clarion"))
            aa,hh=resolve_psac_guest(raw,None,"clarion",guest,{},teams)
            self.assertEqual((aa,hh),("lackawanna-college","clarion"))
            games={}
            merge_ncaa_contest(games,raw,aa,hh)
            enforce_dii_elo_member_gate(games,teams)
            record=games["6659439"]
            self.assertTrue(record["verified"])
            self.assertTrue(record["nonmember_opponent"])
            self.assertFalse(record["elo_eligible"])
            self.assertFalse(record["conference_game"])


    def test_verified_guest_final_recovers_outside_rapid_window_without_overwrite(self):
        guest="lackawanna-college"
        teams={"queens":{"id":"queens","d2_confirmed":True,"conference":"ECC"}}
        apply_psac_guest(teams)
        source="https://lackawannafalcons.com/sports/womens-basketball/stats/2026-2027/queens-college/boxscore/3366"
        row={"date":"2026-12-02","away":"queens","home":guest,"away_score":60,
             "home_score":36,"venue":"Student Union Gymnasium","venue_source_url":source}
        seed={"women":{"6648154":{"url":source,"guest_final":row}}}
        games={}
        self.assertEqual(apply_psac_guest_finals("men",games,teams,date(2026,12,5),seed),0)
        self.assertEqual(apply_psac_guest_finals("women",games,teams,date(2026,12,1),seed),0)
        self.assertEqual(apply_psac_guest_finals("women",games,teams,date(2026,12,5),seed),1)
        enforce_dii_elo_member_gate(games,teams)
        game=games["6648154"]
        self.assertEqual(game["venue_source_url"],source)
        self.assertTrue(game["nonmember_opponent"])
        self.assertFalse(game["elo_eligible"])
        self.assertEqual(apply_psac_guest_finals("women",games,teams,date(2026,12,6),seed),0)
        game["away_score"]=61
        game["venue"]="Alternative school-confirmed venue"
        self.assertEqual(apply_psac_guest_finals("women",games,teams,date(2026,12,6),seed),0)
        self.assertEqual((game["away_score"],game["venue"]),(61,"Alternative school-confirmed venue"))


if __name__ == "__main__":
    unittest.main()
