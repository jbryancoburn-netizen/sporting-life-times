import copy
import json
import unittest
from pathlib import Path

from scripts.build_d3_official_schedules import combine, REVIEWED_LANDMARK_PDF

ROOT = Path(__file__).resolve().parents[1]


class TwoOfficialLandmarkTeams(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.review = json.loads((ROOT / "data/d3-reviewed-landmark-site-fixtures-2026-27.json").read_text())

    def test_only_exact_reviewed_matches_supersede_the_old_league_pdf_on_corroboration(self):
        sources = []
        for proof in self.review:
            opponent = proof["opponent_schedule_observation"]
            old = {**opponent, "source_url": REVIEWED_LANDMARK_PDF, "source_kind": "official_conference",
                   "home_org_id": opponent["away_org_id"], "away_org_id": opponent["home_org_id"]}
            sources.extend([old, opponent])
        before, conflicts = combine("men", [sources])
        self.assertEqual((len(before), len(conflicts)), (0, len(self.review)))
        afterward, held = combine("men", [sources], self.review)
        self.assertEqual((len(afterward), len(held)), (len(self.review), 0))
        self.assertEqual({a["source_verification"] for a in afterward}, {"reciprocal"})
        self.assertTrue(all(REVIEWED_LANDMARK_PDF not in a["official_schedule_sources"] for a in afterward))
        self.assertEqual(combine("women", [sources], self.review)[0], [])
        self.assertEqual(combine("men", [[]], self.review)[0], [])

    def test_never_overwrites_changed_school_claim_or_other_source(self):
        proof = self.review[0]
        live = proof["opponent_schedule_observation"]
        bad_orientation = {"home_org_id": live["away_org_id"], "away_org_id": live["home_org_id"]}
        old = {**live, **bad_orientation, "source_url": REVIEWED_LANDMARK_PDF, "source_kind": "official_conference"}
        self.assertEqual(len(combine("men", [[old]], self.review)[0]), 1)  # no current conflict to adjudicate
        for other in ({**live, "tipoff_as_posted": "6:00 PM ET"},
                      {**live, **bad_orientation, "source_url": "https://official-league.example/calendar"}):
            fixtures, conflicts = combine("men", [[old, live, other]], self.review)
            self.assertEqual(len(fixtures), 0)
            self.assertEqual(len(conflicts), 1)

    def test_exact_counterpart_clock_formats_resolve_but_do_not_guess_timing(self):
        # The raw formatting is from the respective current school grids;
        # the reviewed iCal evidence writes the same time with explicit ET.
        for proof, school_format in zip(self.review,
                                       ("4:00 PM", "4 p.m.", "4:00 p.m.", "4:00 PM", "7 p.m.")):
            current_source = next(url for url in proof["prior_published_source_conflict"]["source_urls"]
                                  if url != REVIEWED_LANDMARK_PDF)
            live = {**proof["opponent_schedule_observation"], "tipoff_as_posted": school_format,
                    "source_url": current_source}
            old = {**live, "source_url": REVIEWED_LANDMARK_PDF, "source_kind": "official_conference",
                   "home_org_id": live["away_org_id"], "away_org_id": live["home_org_id"],
                   "tipoff_as_posted": ""}
            self.assertEqual(combine("men", [[old, live]], [proof])[0][0]["source_verification"],
                             "reciprocal")
            for disputed in ("6:00 PM", "6 p.m. ET", "4:00 PM CT", "04:00 PM EDT", "4:99 PM", "TBA"):
                self.assertEqual(combine("men", [[old, {**live, "tipoff_as_posted": disputed}]],
                                         [proof])[0], [])
            self.assertEqual(combine("men", [[old, {**live, "source_url":
                "https://not-the-reviewed-school.example/sports/mens-basketball/schedule/2026-27"}]],
                [proof])[0], [])

    def test_same_calendar_time_and_date_keep_source_provenance(self):
        proof = copy.deepcopy(self.review[0])
        live = proof["opponent_schedule_observation"]
        old = {**live, "home_org_id": live["away_org_id"], "away_org_id": live["home_org_id"],
               "source_url": REVIEWED_LANDMARK_PDF, "source_kind": "official_conference"}
        proof["school_calendar_observation"]["date"] = "2026-12-06"
        self.assertEqual(combine("men", [[old, live]], [proof])[0], [])


class ExactLandmarkPalestra(unittest.TestCase):
    def test_neutral_admin_away_requires_both_dated_school_courts_and_organizer(self):
        proof = json.loads((ROOT / "data/d3-reviewed-landmark-palestra-2026-27.json").read_text())
        base = dict(date="2027-01-10", away_org_id=685, home_org_id=633,
                    source_kind="official_school", tipoff_as_posted="7:30 PM",
                    venue="The Palestra", venue_location="Philadelphia, PA",
                    network_as_posted="", radio_as_posted="", tournament="")
        scranton = dict(base, neutral=True, source_owner_org_id=633,
                        source_url=proof["participating_programs"]["633"]["schedule"])
        susq = dict(base, neutral=False, source_owner_org_id=685,
                    source_url=proof["participating_programs"]["685"]["schedule"])
        fixtures, conflicts = combine("men", [[scranton, susq]], reviewed_palestra=proof)
        self.assertFalse(conflicts)
        self.assertEqual(len(fixtures), 1)
        fixture = fixtures[0]
        self.assertEqual(set((fixture["away_org_id"], fixture["home_org_id"])), {633, 685})
        self.assertTrue(fixture["neutral"])
        self.assertEqual(fixture["venue"], "The Palestra")
        self.assertEqual(fixture["tipoff_as_posted"], "7:30 PM ET")
        self.assertEqual(fixture["source_verification"], "reciprocal")
        self.assertEqual(len(fixture["official_schedule_sources"]), 4)

        for bad_susq in ({**susq, "venue": "Houts Gym", "venue_location": "Selinsgrove, PA"},
                         {**susq, "tipoff_as_posted": "6:00 PM"},
                         {**susq, "source_url": "https://not-school.example/schedule"}):
            fixtures, conflicts = combine("men", [[scranton, bad_susq]], reviewed_palestra=proof)
            self.assertFalse(fixtures)
            self.assertEqual(len(conflicts), 1)
        self.assertFalse(combine("women", [[scranton, susq]], reviewed_palestra=proof)[0])
        self.assertFalse(combine("men", [[scranton, susq]],
                                 reviewed_palestra={**proof, "venue_host_source_url": ""})[0])


if __name__ == "__main__":
    unittest.main()
