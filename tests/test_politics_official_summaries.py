import importlib.util
from pathlib import Path
from xml.etree import ElementTree as ET
import unittest

path = Path(__file__).resolve().parents[1] / "scripts" / "build_politics_legislation.py"
spec = importlib.util.spec_from_file_location("leg", path)
leg = importlib.util.module_from_spec(spec)
spec.loader.exec_module(leg)

class BillSummaryTest(unittest.TestCase):
    def test_later_legislative_stage_not_latest_edit(self):
        bill = ET.fromstring("""<bill><summaries>
            <summary><versionCode>00</versionCode><actionDate>2025-02-01</actionDate>
              <actionDesc>Introduced in House</actionDesc><updateDate>2026-06-05</updateDate><text><![CDATA[<p>Old summary</p>]]></text></summary>
            <summary><versionCode>49</versionCode><actionDate>2025-06-02</actionDate>
              <actionDesc>Public Law</actionDesc><updateDate>2025-06-05</updateDate><text><![CDATA[<p>Official <strong>text</strong>.</p><script>discard</script><p>Next &#8212; still official.</p>]]></text></summary>
            </summaries></bill>""")
        self.assertEqual(leg.official_summary(bill), {
            "date":"2025-06-02", "stage":"Public Law",
            "paragraphs":["Official text.", "Next — still official."]})

    def test_no_placeholder_summary(self):
        self.assertIsNone(leg.official_summary(ET.fromstring("<bill/>")))

    def test_cloture_is_not_passage(self):
        def bill(code):
            return ET.fromstring(f"<bill><actions><item><actionCode>{code}</actionCode><text>Vote</text></item></actions></bill>")
        self.assertFalse(leg.has_final_passage(bill("H1L220")))
        self.assertTrue(leg.has_final_passage(bill("8000")))
        self.assertTrue(leg.has_final_passage(bill("17000")))

if __name__=="__main__":
    unittest.main()
