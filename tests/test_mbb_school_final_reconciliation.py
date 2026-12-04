import copy
import unittest
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from sync_cbb_final_calendars import MEN_SCHOOL_FINALS, reconcile_school_final


def fixture(event_id):
    day, school_id, rival, label, away_score, home_score = MEN_SCHOOL_FINALS["2450", event_id]
    final = {"id": "espn:" + event_id, "date": day,
             "away_score": away_score, "home_score": home_score}
    school = {"id": "school-row", "date": day + "T12:00:00-05:00",
              "source_game_id": school_id, "neutralSite": False,
              "official_time": "7:30 PM" if rival == "264" else "10:00 PM",
              "site_verified": True, "official_source": True,
              "school_source_url": "https://nsuspartans.com/sports/mens-basketball/schedule/text/2026-27",
              "competitions": [{"venue": {"fullName": "Seattle, WA"}, "competitors": [
                  {"homeAway": "away", "team": {"id": "2450"}},
                  {"homeAway": "home", "team": {"id": "", "displayName": label}},
              ]}]}
    shadow = {"id": event_id, "date": school["date"], "neutralSite": True,
              "date_time_placeholder": True, "retro_verified_final": final["id"],
              "competitions": [{"competitors": [
                  {"team": {"id": rival}, "score": home_score},
                  {"team": {"id": "2450"}, "score": away_score},
              ]}]}
    return school, shadow, final, rival


class SchoolFinalReconciliationTest(unittest.TestCase):
    def test_two_exact_matches_preserve_official_site_tip_and_venue(self):
        for event_id in ("401925898", "401917553"):
            with self.subTest(event_id=event_id):
                school, shadow, final, rival = fixture(event_id)
                tip = school["official_time"]
                events = [school, shadow]
                self.assertTrue(reconcile_school_final(events, final, "2450", rival))
                self.assertEqual(events, [school])
                self.assertEqual(school["id"], event_id)
                self.assertEqual(school["school_schedule_event_id"], "school-row")
                self.assertFalse(school["neutralSite"])
                self.assertEqual(school["official_time"], tip)
                self.assertEqual(school["competitions"][0]["venue"]["fullName"], "Seattle, WA")
                self.assertEqual(school["competitions"][0]["competitors"][1]["team"]["id"], rival)
                self.assertFalse(reconcile_school_final(events, final, "2450", rival))

    def test_mismatched_fixture_is_not_removed(self):
        school, shadow, final, rival = fixture("401925898")
        shadow["competitions"][0]["competitors"][0]["score"] += 1
        events = [school, shadow]
        before = copy.deepcopy(events)
        self.assertFalse(reconcile_school_final(events, final, "2450", rival))
        self.assertEqual(events, before)

    def test_school_import_without_existing_shadow_is_reconciled(self):
        school, _, final, rival = fixture("401917553")
        events = [school]
        self.assertTrue(reconcile_school_final(events, final, "2450", rival))
        self.assertEqual(len(events), 1)
        self.assertEqual(school["id"], "401917553")


if __name__ == "__main__":
    unittest.main()
