"""Historical cross-division rows must not create new members or rated games."""
import copy
from datetime import date
import json
from pathlib import Path
from unittest import TestCase

from scripts.d2_cross_division_games import PROVISIONAL_2026_27, collect
from scripts.d2_verified_records import record_results

DATE = date(2026, 12, 9)
OVERLAY = Path(__file__).resolve().parents[1] / "data/d2-cross-division-2026-27.json"
IDA = "d2outside-2026-women-frostburg-liberty-1102"
IDB = "d2outside-2026-women-texarkana-ut-tyler-1120"
A = "frostburg-state-university"
B = "the-university-of-texas-at-tyler"
C = "texas-a-m-university-texarkana"
SOURCE = PROVISIONAL_2026_27[C]


class TestReviewedOutsideHistory(TestCase):
    def setUp(self):
        self.e = json.loads(OVERLAY.read_text())
        self.e["women"]["games"] = [g for g in self.e["women"]["games"] if g["id"] in (IDA, IDB)]
        self.teams = {A: dict(d2_confirmed=True), B: dict(d2_confirmed=True),
                      C: dict(d2_confirmed=False, not_eligible_for_dii_elo=True, membership_source=SOURCE)}

    def compile(self, core=None):
        return collect(self.teams, core or {}, self.e, "women", DATE)

    def test_real_two_finals_keep_one_canonical_texarkana_and_affect_only_tyler_overall(self):
        people, games = self.compile()
        self.assertEqual(set(people), {"outside-liberty"})
        self.assertEqual(set(g["id"] for g in games), {IDA, IDB})
        f, t = sorted(games, key=lambda r: r["date"])
        self.assertEqual((f["away"], f["home"], f["away_score"], f["home_score"]), (A, "outside-liberty", 30, 73))
        self.assertEqual((t["away"], t["home"], t["away_score"], t["home_score"]), (C, B, 45, 54))
        self.assertTrue(f["exhibition"])
        self.assertFalse(f["counts_overall"])
        self.assertFalse(t["exhibition"])
        self.assertEqual(t["overall_dii_team_id"], B)
        self.assertTrue(t["counts_overall"])
        for g in games:
            self.assertTrue(g["official_box_url"])
            self.assertFalse(g["elo_eligible"])
            self.assertFalse(g["conference_game"])
        w, l = record_results(self.teams, (), games)
        self.assertEqual(dict(w), {B: 1})
        self.assertEqual(dict(l), {})

    def test_canonical_outside_row_never_competes_as_a_second_dii_member(self):
        self.teams[C].update(d2_confirmed=True, not_eligible_for_dii_elo=False)
        self.assertEqual([g["id"] for g in self.compile()[1]], [IDA])

    def test_same_pair_or_inconsistent_membership_source_never_gets_another_card(self):
        found = next(g for g in self.compile()[1] if g["id"] == IDB)
        alias = dict(found, id="different-existing-id", away=B, home=C)
        self.assertEqual([g["id"] for g in self.compile({alias["id"]: alias})[1]], [IDA])
        self.teams[C]["membership_source"] = "https://wrong.example/news"
        self.assertEqual([g["id"] for g in self.compile()[1]], [IDA])

    def test_unverified_record_side_or_faked_elo_eligible_flag_cannot_count(self):
        _, rows = self.compile()
        norm = next(g for g in rows if g["id"] == IDB)
        for mutation in (dict(overall_dii_team_id=C), dict(elo_eligible=True),
                         dict(canonical_provisional_membership_source="https://wrong.example/news"),
                         dict(nonmember_opponent=False)):
            with self.subTest(mutation=mutation):
                altered = {**norm, **mutation}
                self.assertEqual(record_results(self.teams, (), [altered]), ({}, {}))
