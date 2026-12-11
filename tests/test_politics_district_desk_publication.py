import importlib.util
import json
import tempfile
import unittest
from pathlib import Path

spec=importlib.util.spec_from_file_location("publication",Path(__file__).resolve().parents[1]/"scripts"/"verify_congress_publication.py")
publication=importlib.util.module_from_spec(spec)
spec.loader.exec_module(publication)

class DeskPublicationTest(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.base=Path(self.temp.name)
        self.write(publication.DISTRICT_PROFILES,{"schema":1,"districts":["IN-03"]})
        self.profile="data/politics-district-profiles/in-03.json"
        self.write(self.profile,{"schema":1,"id":"IN-03","desks":["decisions"]})
        self.shard="data/politics-district-desks/in-03-decisions.json"
        self.event={"body":"County Commissioners","jurisdiction":"Huntington County","title":"Consider a proposed land-use ordinance",
                    "date":"2026-12-14","status":"Agenda posted","href":"https://county.example/agenda","source":"County Agenda"}
        self.desk={"schema":1,"district":"IN-03","checked":"2026-12-11","rows":[self.event]}
        self.write(self.shard,self.desk)
    def write(self,name,obj):
        (self.base/name).parent.mkdir(parents=True,exist_ok=True)
        (self.base/name).write_text(json.dumps(obj))
    def test_includes_pilot_assets_in_exact_public_checks(self):
        found=publication.check_district_desks(self.base,{"IN-03"})
        self.assertEqual(set(found),{publication.DISTRICT_PROFILES,self.shard,self.profile})
    def test_missing_desk_asset_fails_stage(self):
        (self.base/self.shard).unlink()
        with self.assertRaises(FileNotFoundError):
            publication.check_district_desks(self.base,{"IN-03"})
    def test_rejects_wrong_district_and_unsafe_links(self):
        self.desk["district"]="IN-02"
        self.write(self.shard,self.desk)
        with self.assertRaisesRegex(ValueError,"Missing verified"):
            publication.check_district_desks(self.base,{"IN-03"})
        self.desk["district"]="IN-03"
        self.event["href"]="https://user@county.example/agenda"
        self.write(self.shard,self.desk)
        with self.assertRaisesRegex(ValueError,"original HTTPS"):
            publication.check_district_desks(self.base,{"IN-03"})
    def test_rejects_repeated_story_links(self):
        self.desk["rows"]=[self.event,self.event]
        self.write(self.shard,self.desk)
        with self.assertRaisesRegex(ValueError,"Duplicate item"):
            publication.check_district_desks(self.base,{"IN-03"})
