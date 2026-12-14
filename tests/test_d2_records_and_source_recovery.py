"""Official DII schedule and record integrity regressions."""
from copy import deepcopy
from datetime import date
import unittest
from scripts.d2_verified_records import record_results
from scripts.d2_verified_schedule_recovery import (
    apply_confirmed_schedule_fixtures, apply_verified_league_labels, reconcile_verified_gaps,
    reviewed_ncaa_rollover,
)


class ScheduleAndRecords(unittest.TestCase):
    def setUp(self):
        self.teams = {k: dict(conference="League", d2_confirmed=True) for k in ("a", "h")}
        self.teams["lackawanna-college"] = dict(d2_confirmed=False, not_eligible_for_dii_elo=True)
        self.final = dict(id="school", ncaa_id="6656546", date="2026-12-08", away="a", home="h",
                          away_score=70, home_score=80, status="final", verified=True, elo_eligible=True)
        self.urls = ["https://league.example/game/1", "https://college.example/schedule/1"]

    def test_reviewed_local_date_preserves_exact_ncaa_id_and_frozen_pick(self):
        from scripts.build_d2_basketball import merge_ncaa_contest
        gid = "6665371"
        pick = {"tipoff": "2026-12-12T04:30:00+00:00", "home_margin": 1.5}
        old = dict(id=gid, ncaa_id=gid, away="a", home="h", date="2026-12-11",
                   status="scheduled", verified=False, conference_game=True, retro_mens_pick=pick)
        event = dict(id=gid, date="2026-12-12", status="final", away_score=77, home_score=75,
                     source_provider="NCAA official GraphQL")
        row = dict(away="a", home="h", local_date="2026-12-11", ncaa_date="2026-12-12",
                   official_score=[77, 75], evidence=self.urls)
        games = {gid: old}
        self.assertEqual(merge_ncaa_contest(games, event, "a", "h"), "score_conflict")
        for altered in (dict(event, away_score=79), dict(event, status="live"),
                        dict(event, date="2026-12-13"), dict(event, source_provider="ESPN")):
            self.assertIs(reviewed_ncaa_rollover(altered, old, "a", "h", {gid: row}), altered)
        self.assertIs(reviewed_ncaa_rollover(event, old, "h", "a", {gid: row}), event)
        reviewed = reviewed_ncaa_rollover(event, old, "a", "h", {gid: row})
        self.assertEqual(merge_ncaa_contest(games, reviewed, "a", "h"), "updated")
        self.assertEqual(list(games), [gid])
        self.assertEqual((old["date"], old["away_score"], old["home_score"]), ("2026-12-11", 77, 75))
        self.assertTrue(old["verified"])
        self.assertTrue(old["conference_game"])
        self.assertIs(old["retro_mens_pick"], pick)

    def test_guest_overall_and_no_exhibition_or_unverified_games(self):
        guest = dict(self.final, id="guest", away="lackawanna-college", elo_eligible=False,
                     conference_game=False, nonmember_opponent=True)
        games = [self.final, guest, dict(guest), dict(guest, date="2026-12-09", exhibition=True),
                 dict(guest, date="2026-12-10", verified=False), dict(guest, date="2026-12-11", status="scheduled")]
        w,l = record_results(self.teams, games)
        self.assertEqual(w, {"h": 2})
        self.assertEqual(l, {"a": 1, "lackawanna-college": 1})

    def test_official_league_flag_never_changes_final_or_conflicting_flag(self):
        row = dict(self.final, league="League", evidence=self.urls)
        for variant in (dict(self.final, neutral=True), dict(self.final, away_score=69),
                        dict(self.final, conference_game=False)):
            old = deepcopy(variant)
            self.assertEqual(apply_verified_league_labels({"school": variant}, self.teams, {"conference_labels": [row]}), 0)
            self.assertEqual(old, variant)
        games = {"school": self.final}
        self.assertEqual(apply_verified_league_labels(games, self.teams, {"conference_labels":[row]}),1)
        self.assertTrue(self.final["conference_game"])
        self.assertEqual((self.final["away_score"], self.final["home_score"]), (70,80))

    def test_alias_redirect_keeps_school_final_and_removes_phantom(self):
        stale = dict(self.final, id="6656546", date="2026-12-09", status="scheduled")
        data = {"school": self.final, "6656546": stale}
        evidence = {"aliases":[dict(stale_id="6656546", stale_date="2026-12-09",
           final_id="school", final_date="2026-12-08", official_date="2026-12-08", source=self.urls[0],
           away="a", home="h", keep_ncaa_alias=True)]}
        self.assertEqual(reconcile_verified_gaps(data,evidence)["stale_duplicates_removed"],1)
        self.assertEqual(list(data),["school"])
        self.assertEqual(self.final["game_id_aliases"],["6656546"])

    def test_exact_future_date_correction_and_idempotence(self):
        upcoming=dict(ncaa_id="6656547", date="2027-01-09", old_date="2027-01-10",
                      away="a", home="h", evidence=self.urls, conference_game=True)
        prior=dict(id="old-grid",date="2027-01-10",away="a",home="h",status="scheduled")
        games={"old-grid":prior.copy()}
        args=(games, self.teams, {"upcoming":[upcoming]}, date(2026, 12, 9))
        self.assertEqual(apply_confirmed_schedule_fixtures(*args),{"added":0,"rescheduled":1,"held":0})
        self.assertEqual(apply_confirmed_schedule_fixtures(*args),{"added":0,"rescheduled":0,"held":0})
        self.assertEqual(games["old-grid"]["date"],"2027-01-09")
        self.assertEqual(games["old-grid"]["game_id_aliases"],["6656547"])
        self.assertTrue(games["old-grid"]["conference_game"])
        self.assertEqual(len(games),1)
