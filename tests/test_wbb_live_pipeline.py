"""Offline regression coverage for the women-only, bounded scoreboard refresh."""
import importlib.util
import json
import pathlib
import tempfile
import unittest
from unittest.mock import patch

MODULE_PATH=pathlib.Path(__file__).resolve().parents[1]/"scripts"/"wbb-season.py"
spec=importlib.util.spec_from_file_location("wbb_season",MODULE_PATH)
wbb=importlib.util.module_from_spec(spec)
spec.loader.exec_module(wbb)

def event(game_id,day,done=True):
    return {
        "id":str(game_id),
        "date":day+"T19:00:00Z",
        "status":{"type":{"completed":done}},
        "competitions":[{"neutralSite":True,"competitors":[
            {"homeAway":"home","team":{"id":"1"},"score":"75" if done else ""},
            {"homeAway":"away","team":{"id":"2"},"score":"78" if done else ""}]}],
    }

class WomenLiveIngestionTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root=pathlib.Path(self.tmp.name)/"data"
        self.root.mkdir()
        self.original_root=wbb.ROOT
        wbb.ROOT=self.root
        self.addCleanup(setattr,wbb,"ROOT",self.original_root)
        self.teams=[{"team_id":str(i),"team":"School "+str(i),"conference":"Test"} for i in range(1,365) if i!=341][:363]
        # The out-of-division fixture must truly be outside this 363-school roster.
        assert len(self.teams)==363 and "341" not in {t["team_id"] for t in self.teams}
        p=patch.object(wbb,"team_registry",return_value=self.teams)
        p.start()
        self.addCleanup(p.stop)

    def load(self,name):
        return json.loads((self.root/name).read_text())

    def test_missing_neutral_flag_keeps_final_but_leaves_venue_unverified(self):
        raw=event("101","2026-12-09")
        contest=raw["competitions"][0]
        del contest["neutralSite"]
        final=wbb.game(raw)
        self.assertEqual(final["status"],"final")
        self.assertIs(final["site_verified"],False)
        for neutral in (True,False):
            contest["neutralSite"]=neutral
            final=wbb.game(raw)
            self.assertIs(final["site_verified"],True)
            self.assertIs(final["neutral"],neutral)

    def test_refresh_checks_six_dates_and_keeps_prior_finals(self):
        (self.root/"ncaaw-2026-27-verified-games.json").write_text(json.dumps({
            "season":"2026-27","games":[{
                "id":"prior","date":"2026-11-01T17:00Z","home_id":"1","away_id":"2",
                "home_score":90,"away_score":89,"neutral":True,"status":"final",
                "conference_game":False}]}))
        calls=[]
        def dates(day):
            calls.append(day.isoformat())
            if day.isoformat()=="2026-11-05":
                return [event("new-final","2026-11-05")]
            if day.isoformat()=="2026-11-07":
                return [event("future","2026-11-07",done=False)]
            return []
        with patch.object(wbb,"daily",side_effect=dates):
            wbb.live(today=wbb.dt.date(2026,11,5))
        self.assertEqual(calls,["2026-11-02","2026-11-03","2026-11-04",
                                "2026-11-05","2026-11-06","2026-11-07"])
        self.assertEqual(len(self.load("ncaaw-2026-27-verified-games.json")["games"]),2)
        release=self.load("ncaaw-2026-27-games.json")
        self.assertEqual(len(release["upcoming"]),1)
        self.assertEqual(release["fetch_window"],{"from":"2026-11-02","through":"2026-11-07"})

    def test_refresh_revisits_older_final_missing_conference_evidence(self):
        prior=event("101","2026-11-01")
        (self.root/"ncaaw-2026-27-verified-games.json").write_text(json.dumps({
            "season":"2026-27","games":[wbb.game(prior)]}))
        prior["competitions"][0]["conferenceCompetition"]=False
        calls=[]
        def dates(day):
            calls.append(day.isoformat())
            return [prior] if day.isoformat()=="2026-11-01" else []
        with patch.object(wbb,"daily",side_effect=dates):
            wbb.live(today=wbb.dt.date(2026,11,5))
        self.assertEqual(calls,[f"2026-11-0{i}" for i in range(1,8)])
        certified=self.load("ncaaw-2026-27-verified-games.json")["games"]
        self.assertEqual(len(certified),1)
        self.assertIs(certified[0]["conference_game"],False)

    def test_outside_division_final_is_published_and_survives_refresh_without_elo(self):
        outside=event("401927975","2026-11-05")
        competitors=outside["competitions"][0]["competitors"]
        competitors[0]["team"]["displayName"]="Towson Tigers"
        competitors[0]["score"]="92"
        competitors[1]["team"]={"id":"341","displayName":"Frostburg State Bobcats"}
        competitors[1]["score"]="94"
        with patch.object(wbb,"daily",side_effect=lambda day:
                          [outside] if day.isoformat()=="2026-11-05" else []):
            wbb.live(today=wbb.dt.date(2026,11,5))
        release=self.load("ncaaw-2026-27-games.json")
        row=next(g for g in release["finals"] if g["id"]=="401927975")
        self.assertEqual((row["away_id"],row["home_id"]),("341","1"))
        self.assertEqual(row["away_name"],"Frostburg State Bobcats")
        self.assertEqual((row["away_score"],row["home_score"]),(94,92))
        self.assertEqual(self.load("ncaaw-2026-27-verified-games.json")["games"],[])
        with patch.object(wbb,"daily",return_value=[]):
            wbb.live(today=wbb.dt.date(2026,11,5))
        self.assertIn("401927975",
                      {g["id"] for g in self.load("ncaaw-2026-27-games.json")["finals"]})

    def test_merged_scoreboard_includes_games_missing_from_division_one_group(self):
        day=wbb.dt.date(2026,11,5)
        ordinary=event("100","2026-11-05")
        outsider=event("200","2026-11-05")
        urls=[]
        def source(url):
            urls.append(url)
            return {"events":[ordinary]} if "groups=50" in url else {"events":[ordinary,outsider]}
        with patch.object(wbb,"request",side_effect=source):
            results=wbb.daily(day)
        self.assertEqual({g["id"] for g in results},{"100","200"})
        self.assertEqual(len(urls),2)

    def test_future_fixture_outage_does_not_block_todays_final(self):
        def dates(day):
            if day.isoformat()=="2026-11-03":
                raise OSError("future source temporarily unavailable")
            return [event("new-final","2026-11-01")] if day.isoformat()=="2026-11-01" else []
        with patch.object(wbb,"daily",side_effect=dates):
            wbb.live(today=wbb.dt.date(2026,11,1))
        self.assertEqual(len(self.load("ncaaw-2026-27-verified-games.json")["games"]),1)
        self.assertEqual(self.load("ncaaw-2026-27-games.json")["future_fixture_fetch_warnings"][0]["date"],"2026-11-03")

    def test_current_scoreboard_outage_prevents_publishing_incomplete_finals(self):
        def dates(day):
            if day.isoformat()=="2026-11-01":
                raise OSError("current-day source failed")
            return []
        with patch.object(wbb,"daily",side_effect=dates):
            with self.assertRaisesRegex(RuntimeError,"past/current"):
                wbb.live(today=wbb.dt.date(2026,11,1))
        self.assertFalse((self.root/"ncaaw-2026-27-verified-games.json").exists())

    def test_cached_363_team_registry_can_keep_scoring_when_index_is_down(self):
        (self.root/"ncaaw-2026-27-teams.json").write_text(json.dumps({
            "season":"2026-27","teams":self.teams}))
        with patch.object(wbb,"team_registry",side_effect=RuntimeError("team index offline")),patch.object(wbb,"daily",return_value=[]):
            wbb.live(today=wbb.dt.date(2026,11,1))
        self.assertEqual(self.load("ncaaw-2026-27-teams.json")["count"],363)

    def ncaa_feed(self,home,away,checked_at=None,phase="final"):
        return {"ncaa_women_crosscheck":{
            "provider":"NCAA.com via third-party relay",
            "source_url":"https://ncaa-api.henrygd.me/scoreboard/basketball-women/d1/2026/11/01/all-conf",
            "checked_at":checked_at or wbb.dt.datetime.now(wbb.dt.timezone.utc).isoformat(),
            "games":[{"espn_id":"401920983","home_id":"1","away_id":"2",
                      "home_score":home,"away_score":away,"phase":phase}]}}
    
    def test_ncaa_origin_final_can_complete_same_identified_espn_fixture(self):
        (self.root/"mbb-live.json").write_text(json.dumps(self.ncaa_feed(75,78)))
        with patch.object(wbb,"daily",side_effect=lambda day:
                          [event("401920983","2026-11-01",done=False)]
                          if day.isoformat()=="2026-11-01" else []):
            wbb.live(today=wbb.dt.date(2026,11,1))
        row=self.load("ncaaw-2026-27-verified-games.json")["games"][0]
        self.assertEqual((row["home_score"],row["away_score"]),(75,78))
        self.assertEqual(row["score_evidence"],"ncaa_origin_final_espn_fixture")

    def test_independent_final_score_conflict_blocks_elo_publication(self):
        (self.root/"mbb-live.json").write_text(json.dumps(self.ncaa_feed(74,78)))
        with patch.object(wbb,"daily",side_effect=lambda day:
                          [event("401920983","2026-11-01",done=True)]
                          if day.isoformat()=="2026-11-01" else []):
            with self.assertRaisesRegex(RuntimeError,"score disagreement"):
                wbb.live(today=wbb.dt.date(2026,11,1))
        self.assertFalse((self.root/"ncaaw-2026-27-verified-games.json").exists())

    def test_confirmed_ncaa_score_evidence_survives_later_espn_only_refresh(self):
        # The official relay can become unavailable after a score is certified.
        # Re-fetching an unchanged ESPN final must not erase that provenance.
        (self.root/"mbb-live.json").write_text(json.dumps(self.ncaa_feed(75,78)))
        def dates(day):
            return [event("401920983","2026-11-01",done=True)] if day.isoformat()=="2026-11-01" else []
        with patch.object(wbb,"daily",side_effect=dates):
            wbb.live(today=wbb.dt.date(2026,11,1))
            first=self.load("ncaaw-2026-27-verified-games.json")["games"][0]
            self.assertEqual(first["score_evidence"],"espn_and_ncaa_origin")
            (self.root/"mbb-live.json").unlink()
            wbb.live(today=wbb.dt.date(2026,11,1))
        again=self.load("ncaaw-2026-27-verified-games.json")["games"][0]
        self.assertEqual((again["home_score"],again["away_score"]),(75,78))
        self.assertEqual(again["score_evidence"],"espn_and_ncaa_origin")

    def test_stale_ncaa_snapshot_does_not_pretend_to_confirm_a_score(self):
        stale=(wbb.dt.datetime.now(wbb.dt.timezone.utc)-wbb.dt.timedelta(hours=3)).isoformat()
        (self.root/"mbb-live.json").write_text(json.dumps(self.ncaa_feed(75,78,checked_at=stale)))
        with patch.object(wbb,"daily",side_effect=lambda day:
                          [event("401920983","2026-11-01",done=True)]
                          if day.isoformat()=="2026-11-01" else []):
            wbb.live(today=wbb.dt.date(2026,11,1))
        row=self.load("ncaaw-2026-27-verified-games.json")["games"][0]
        self.assertEqual(row["score_evidence"],"espn_only")


    def test_corrected_outside_division_score_does_not_block_di_final(self):
        outsider=event("401922658","2026-11-10")
        outsider["competitions"][0]["competitors"][1]["team"]={
            "id":"341","displayName":"LSU Alexandria Generals"}
        outsider["competitions"][0]["competitors"][0]["score"]="83"
        outsider["competitions"][0]["competitors"][1]["score"]="40"
        stale=wbb.game(outsider)
        stale["home_score"]=84
        stale["score_evidence"]="espn_only"
        (self.root/"ncaaw-2026-27-games.json").write_text(
            json.dumps({"finals":[stale],"upcoming":[]}))
        di=event("401930020","2026-11-10")
        with patch.object(wbb,"daily",side_effect=lambda day:
                          [outsider,di] if day.isoformat()=="2026-11-10" else []):
            wbb.live(today=wbb.dt.date(2026,11,10))
        release=self.load("ncaaw-2026-27-games.json")
        fixed=next(g for g in release["finals"] if g["id"]=="401922658")
        self.assertEqual((fixed["home_score"],fixed["away_score"]),(83,40))
        correction=release["outside_division_score_revisions"][0]
        self.assertEqual((correction["previous_home_score"],correction["revised_home_score"]),(84,83))
        self.assertEqual(len(self.load("ncaaw-2026-27-verified-games.json")["games"]),1)
        self.assertEqual(self.load("ncaaw-2026-27-verified-games.json")["games"][0]["id"],"401930020")

    def test_outside_division_identity_conflict_is_quarantined_not_reassigned(self):
        outsider=event("401922658","2026-11-10")
        outsider["competitions"][0]["competitors"][1]["team"]={"id":"341"}
        old=wbb.game(outsider)
        old["away_id"]="999"
        old["score_evidence"]="espn_only"
        (self.root/"ncaaw-2026-27-games.json").write_text(
            json.dumps({"finals":[old],"upcoming":[]}))
        di=event("401930021","2026-11-10")
        with patch.object(wbb,"daily",side_effect=lambda day:
                          [outsider,di] if day.isoformat()=="2026-11-10" else []):
            wbb.live(today=wbb.dt.date(2026,11,10))
        release=self.load("ncaaw-2026-27-games.json")
        self.assertEqual(
            next(g for g in release["finals"] if g["id"]=="401922658")["away_id"],"999")
        self.assertEqual(release["outside_division_identity_conflicts"][0]["game_id"],
                         "401922658")
        self.assertEqual(len(self.load("ncaaw-2026-27-verified-games.json")["games"]),1)

if __name__=="__main__":
    unittest.main()
