"""Contract tests for the current congressional member records and source linking."""
import importlib.util
import json
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("refresh_member_records", ROOT/"scripts/refresh_member_records.py")
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
DATA = json.loads((ROOT/"data/politics-member-records.json").read_text())


class MemberRecords(unittest.TestCase):
    def test_current_office_coverage(self):
        seats = DATA["house_offices"]
        members = DATA["members"]
        occupied = [v for v in seats.values() if v["member"]]
        self.assertEqual(len(seats), 441)
        self.assertEqual(sum(r["role"] == "Representative" for r in seats.values()), 435)
        self.assertEqual({r["seat"][:2] for r in seats.values() if r["role"] != "Representative"}, module.DELEGATIONS)
        self.assertEqual(seats["PR-00"]["role"], "Resident Commissioner")
        self.assertEqual(seats["AS-00"]["role"], "Delegate")
        self.assertGreaterEqual(len(occupied), 400)
        self.assertEqual({x["member"] for x in occupied}, {v["id"] for v in members.values() if v["chamber"]=="house"})
        self.assertTrue(all(members[o["member"]]["seat"]==o["seat"] for o in occupied))
        self.assertGreaterEqual(sum(m["chamber"]=="senate" for m in members.values()), 90)

    def test_vote_rows_have_exact_chamber_and_identity_columns(self):
        for c, votes in DATA["votes"].items():
            ids = DATA["voter_ids"][c]
            self.assertEqual(len(ids),len(set(ids)))
            self.assertEqual(len(votes), min(module.VOTE_WINDOW, votes[0]["number"]))
            self.assertEqual([v["number"] for v in votes], sorted({r["number"] for r in votes}, reverse=True))
            for row in votes:
                self.assertEqual(len(row["cast"]),len(ids))
                self.assertLessEqual(set(row["cast"]),{".",*DATA["vote_codes"]})
                self.assertGreater(row["number"],0)
                self.assertTrue(row["question"])
                self.assertRegex(row["url"], r"^https://(clerk.house.gov/Votes/[0-9]+|www.senate.gov/legislative/LIS/roll_call_votes/[^ ]+\.htm)$")
            self.assertEqual({i for i,m in DATA["members"].items() if m["chamber"]==c},set(ids))

    def test_bill_refs_are_not_nomination_amendment_or_unknown_numbers(self):
        self.assertEqual(module.bill_slug(119,"H. R. 2913"),"119-hr-2913")
        self.assertEqual(module.bill_slug(119,"S.Con.Res. 40"),"119-sconres-40")
        self.assertEqual(module.bill_slug(119,"H.J. Res. 10"),"119-hjres-10")
        self.assertIsNone(module.bill_slug(119,"PN15"))
        self.assertIsNone(module.bill_slug(119,"S.Amdt. 8"))
        self.assertIsNone(module.bill_slug(119,"House vote 2913"))

    def test_official_identity_bound_vote_fixture(self):
        raw=b"""<roll_call_vote><congress>119</congress><session>2</session><vote_number>300</vote_number>
        <vote_date>December 9, 2026, 05:48 PM</vote_date><vote_question_text>On the Motion to Proceed</vote_question_text>
        <document><document_congress>119</document_congress><document_type>H.R.</document_type><document_number>2913</document_number></document>
        <members><member><lis_member_id>S354</lis_member_id><vote_cast>Nay</vote_cast></member>""" + b"""<member><lis_member_id>S999</lis_member_id><vote_cast>Yea</vote_cast></member>"""*49 + b"</members></roll_call_vote>"
        result = module.vote_row("senate",119,2,2026,300,raw,{"B001230":{}},{"S354":"B001230"})
        self.assertEqual(result["cast"],{"B001230":"Nay"})
        self.assertEqual(result["bill"],"119-hr-2913")
        with self.assertRaises(ValueError):
            module.vote_row("senate",119,2,2026,299,raw,{},{})


if __name__ == "__main__":
    unittest.main()
