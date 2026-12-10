import datetime
import importlib.util
from pathlib import Path
import json
import unittest

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("vote_history", ROOT / "scripts/refresh_politics_vote_history.py")
v = importlib.util.module_from_spec(spec)
spec.loader.exec_module(v)


HOUSE_XML = b"""<rollcall-vote><vote-metadata><congress>119</congress><session>2nd</session><rollcall-num>346</rollcall-num><action-date>9-Dec-2026</action-date>
<vote-question>On Motion to Suspend the Rules and Pass</vote-question><vote-desc>Stop Insider Trading Act</vote-desc><legis-num>H R 11235</legis-num><vote-result>Passed</vote-result>
<vote-totals><totals-by-vote><yea-total>296</yea-total><nay-total>126</nay-total></totals-by-vote></vote-totals>
</vote-metadata><vote-data><recorded-vote><legislator name-id="G000576">Grothman</legislator><vote>Yea</vote></recorded-vote>
<recorded-vote><legislator name-id="A000001">Test</legislator><vote>Not Voting</vote></recorded-vote></vote-data></rollcall-vote>"""
SENATE_XML = b"""<roll_call_vote><congress>119</congress><session>2</session><vote_number>300</vote_number><vote_date>December 9, 2026,  05:48 PM</vote_date>
<vote_question_text>On Cloture on the Motion to Proceed H.R. 2913</vote_question_text><vote_title>Motion to Invoke Cloture on the Motion to Proceed to H.R. 2913</vote_title>
<vote_result>Cloture on the Motion to Proceed Rejected</vote_result><document><document_congress>119</document_congress><document_type>H.R.</document_type><document_number>2913</document_number><document_name>H.R. 2913</document_name></document>
<members><member><lis_member_id>S354</lis_member_id><member_full>Baldwin (D-WI)</member_full><state>WI</state><vote_cast>Nay</vote_cast></member>
<member><lis_member_id>S440</lis_member_id><member_full>Armstrong (R-OK)</member_full><state>OK</state><vote_cast>Not Voting</vote_cast></member>
<member><lis_member_id>S441</lis_member_id><member_full>Graham (R-SC)</member_full><state>SC</state><vote_cast>Yea</vote_cast></member>
<member><lis_member_id>S422</lis_member_id><member_full>Unmatched (R-WV)</member_full><state>WV</state><vote_cast>Yea</vote_cast></member></members></roll_call_vote>"""


class VoteHistoryTests(unittest.TestCase):
    def test_preserve_exact_house_vote_and_bill(self):
        row = v.parse_roll("house",119,2,346,HOUSE_XML,{})
        self.assertEqual(("Yea","Not Voting"), (row["cast"]["G000576"],row["cast"]["A000001"]))
        self.assertEqual((296,126), (row["tally"]["yea"],row["tally"]["nay"]))
        self.assertEqual("119-hr-11235",row["bill"])
        self.assertEqual("2026-12-09",row["date"])
        with self.assertRaisesRegex(ValueError,"mismatched"):
            v.parse_roll("house",119,2,345,HOUSE_XML,{})

    def test_distinguish_ids_and_term_dates(self):
        historical = json.loads((ROOT/"data/politics-vote-history-senate-ids.json").read_text())
        ids = {r["lis"]:r for r in historical} | {"S354":{"state":"WI","bioguide":"B001230"}}
        row = v.parse_roll("senate",119,2,300,SENATE_XML,ids)
        self.assertEqual("Nay",row["cast"]["B001230"])
        self.assertEqual("Yea",row["cast"]["G000608"])
        self.assertNotIn("G000359",row["cast"])
        self.assertNotIn("A000383",row["cast"])
        self.assertIn("outside verified",row["unmapped"]["S440"])
        self.assertIn("S422",row["unmapped"])
        self.assertEqual("119-hr-2913",row["bill"])

    def test_recorded_not_voting_is_not_a_missing_cast(self):
        first = v.parse_roll("house",119,2,346,HOUSE_XML,{})
        second = first | {"number":347,"cast":{"G000576":"Yea"}}
        shard = v.repack("house",119,2,[first,second])
        at = shard["voter_ids"].index("A000001")
        self.assertEqual(".",shard["votes"][0]["cast"][at])
        self.assertEqual("Not Voting",shard["codes"][shard["votes"][1]["cast"][at]])
        self.assertNotIn("S440",shard["voter_ids"])

    def test_rollover_is_noon_eastern(self):
        self.assertEqual(119,v.congress_now(datetime.datetime(2027,1,3,11,59)))
        self.assertEqual(120,v.congress_now(datetime.datetime(2027,1,3,12)))
        self.assertEqual(2027,v.year_of(120,1))
        self.assertEqual(2024,v.year_of(118,2))

    def test_house_index_archives_correct_year(self):
        raw = b"""<A href="ROLL_300.asp">Roll Calls 300 Thru 346</A>
<a href="https://clerk.house.gov/cgi-bin/vote.asp?year=2026&rollnumber=346">346</a>
<a href="https://clerk.house.gov/cgi-bin/vote.asp?year=2025&rollnumber=100">100</a>"""
        h = v.HouseIndex(raw,2026)
        self.assertEqual({"ROLL_300.asp"},h.parts)
        self.assertEqual({346},h.rolls)

    def test_shipped_known_examples(self):
        records, meta = v.stored_files(ROOT/"data/politics-vote-history")
        if not meta:
            self.skipTest("no shipped local archive seed")
        if ("house",119,2,346) in records:
            self.assertEqual("Yea",records[("house",119,2,346)]["cast"]["G000576"])
        if ("senate",119,2,300) in records:
            self.assertEqual("Nay",records[("senate",119,2,300)]["cast"]["B001230"])


if __name__ == "__main__":
    unittest.main()
