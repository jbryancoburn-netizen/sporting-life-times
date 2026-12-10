"""Public dossier data invariants. Run: python -m unittest discover -s tests -p test_politics_congress_dossiers.py"""
import importlib.util
import json
from pathlib import Path
import unittest

ROOT=Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location("builder",ROOT/"scripts/build-politics-congress-dossiers.py")
builder=importlib.util.module_from_spec(spec)
spec.loader.exec_module(builder)

class TestDossiers(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.d=json.loads((ROOT/"data/politics-congress-dossiers.json").read_text())
    def test_seats_and_members(self):
        c=self.d["current"]
        i=self.d["incoming"]
        p=self.d["profiles"]
        for roster in (c,i):
            self.assertEqual(len(roster),541)
            self.assertEqual(sum(row["role"]=="Representative" for row in roster.values()),435)
            self.assertEqual(sum(row["role"]=="Senator" for row in roster.values()),100)
            ids=[row["id"] for row in roster.values() if row["id"]]
            self.assertEqual(len(ids),len(set(ids)))
        for key,row in c.items():
            if row["id"]:
                self.assertEqual(p[row["id"]]["current_seat"],key)
                self.assertTrue(p[row["id"]]["service"]["periods"])
                if row.get("phone"):
                    self.assertRegex(row["phone"],r"^\+1\d{10}$")
            else:
                self.assertEqual(row["status"],"vacant")
        for key,row in i.items():
            if row["id"]:
                self.assertEqual(p[row["id"]]["incoming_seat"],key)
                self.assertNotEqual(row["status"],"sitting",key)
    def test_2026_unexpired_terms(self):
        i=self.d["incoming"]
        self.assertEqual(i["OH-S3"]["class"],"Class III")
        self.assertEqual(i["OH-S3"]["name"],"Sherrod Brown")
        self.assertEqual(i["FL-S3"]["class"],"Class III")
        self.assertEqual(i["FL-S3"]["name"],"Ashley Moody")
        self.assertEqual(i["OK-S2"]["id"],"H001082")
        self.assertEqual(self.d["current"]["OK-01"]["name"],"Mark Tedford")
        self.assertEqual([p["chamber"] for p in self.d["profiles"]["H001082"]["service"]["periods"]],["house","senate"])
        self.assertEqual(self.d["profiles"]["G000608"]["service"]["periods"][0]["start"],"2026-07-14")
    def test_runoff_marker_is_never_a_general_winner(self):
        prior={"LA-05":{"chamber":"house"}}
        overlay={"runoffs":{"LA-05":{"date":"2026-12-12","source":"https://www.sos.la.gov/elections-voting/election-dates"}}}
        raw={"results":[{"state":"LA", "seatNumber":"5", "raceCallStatus":"Runoff","called":False,"type":"Nonpartisan Election","certified":True,
                        "candidates":[{"id":"1","first":"Candidate","last":"One","winner":"X","votes":100,"percent":.45},
                            {"id":"2","first":"Candidate","last":"Two","winner":"X","votes":92,"percent":.41}]}]}
        rows,pending=builder.ap_elections(raw,"house","2026-12-10",prior,{"LA":"Louisiana"},overlay)
        election,winner=rows["LA-05"]
        self.assertIsNone(winner)
        self.assertEqual(election["status"],"runoff")
        self.assertFalse(any(c["winner"] for c in election["candidates"]))
        self.assertEqual(pending["LA-05"]["runoff_date"],"2026-12-12")
    def test_official_election_sources_and_vote_math(self):
        i=self.d["incoming"]
        for key,record in self.d["elections"].items():
            status=record["status"]
            self.assertIn(status,("called","ap-certified","certified","runoff","unresolved"))
            self.assertTrue(builder.url(record["source"]))
            self.assertEqual(sum(c["winner"] for c in record["candidates"]),int(status in ("called","ap-certified","certified")))
            for c in record["candidates"]:
                if c["share"] is not None:
                    self.assertTrue(0<=c["share"]<=100)
        white=self.d["elections"][i["DC-00"]["election_key"]]["candidates"][0]
        self.assertEqual(white["votes"],201900)
        self.assertAlmostEqual(white["share"],87.131,places=3)
        self.assertTrue(all(i[f"{state}-00"]["id"] for state in ["AS","DC","GU","MP","VI","PR"]))
    def test_exact_identity_and_incoming_nominee_boundaries(self):
        i=self.d["incoming"]
        self.assertEqual(i["AK-00"]["id"],"B001323")
        self.assertEqual(i["AR-02"]["id"],"H001072")
        self.assertNotEqual(i["TX-22"]["id"],self.d["current"]["TX-22"]["id"])
        self.assertRegex(i["TX-22"]["id"],r"^[A-Z]\d{6}$|^elect-h-\d+$")
        self.assertTrue(i["TX-22"]["name"].startswith("Trever"))
        self.assertEqual(i["IN-04"]["id"],"B001307")
        self.assertEqual(self.d["current"]["AS-00"]["id"],"R000600")
        self.assertNotIn("AQ-00",self.d["current"])
