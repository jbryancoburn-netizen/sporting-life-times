import sys
from pathlib import Path
import tempfile
import unittest

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'scripts'))
import build_politics_legislation as build

EXAMPLE='''<billStatus><bill><number>1</number><type>HR</type><congress>119</congress>
<title>An act to test the text source.</title><introducedDate>2025-01-04</introducedDate>
<sponsors><item><bioguideId>A000375</bioguideId><fullName>Rep. Arrington, Jodey C.</fullName></item></sponsors>
<cosponsors><item><bioguideId>G000576</bioguideId><fullName>Rep. Grothman, Glenn</fullName><sponsorshipWithdrawnDate>2025-01-05</sponsorshipWithdrawnDate></item></cosponsors>
<textVersions><item><type>Introduced in House</type><formats>
<item><url>https://www.govinfo.gov/content/pkg/BILLS-119hr1ih/xml/BILLS-119hr1ih.xml</url></item>
<item><url>https://www.govinfo.gov/content/pkg/BILLS-119s1is/xml/BILLS-119s1is.xml</url></item>
<item><url>https://www.govinfo.gov/content/pkg/BILLS-119hr19ih/xml/BILLS-119hr19ih.xml</url></item>
<item><url>https://example.net/content/pkg/BILLS-119hr1eh/xml/BILLS-119hr1eh.xml</url></item>
</formats></item></textVersions>
<cboCostEstimates><item><title>Official report</title><url>https://www.cbo.gov/publication/61461</url></item></cboCostEstimates>
<actions><item><actionDate>2025-01-06</actionDate><text>Passed House.</text><recordedVotes>
<recordedVote><chamber>House</chamber><rollNumber>190</rollNumber><url>https://clerk.house.gov/evs/2025/roll190.xml</url></recordedVote>
<recordedVote><chamber>Senate</chamber><rollNumber>20</rollNumber><url>https://www.senate.gov@example.net/vote</url></recordedVote>
</recordedVotes></item></actions><laws><item><type>Public Law</type><number>119-1</number></item></laws>
<summaries><summary><text>Unwanted summary</text></summary></summaries></bill></billStatus>'''

class LegislationTests(unittest.TestCase):
    def test_exact_sources(self):
        key,data=build.parse(EXAMPLE)
        self.assertEqual(key,'119-hr-1')
        self.assertEqual(data['versions'],[['BILLS-119hr1ih','Introduced in House','']])
        self.assertEqual(data['url'],'https://www.congress.gov/bill/119th-congress/house-bill/1')
        self.assertEqual(data['laws'],[['119-1','pub']])
        self.assertTrue(data['cosponsors'][0][3])
        self.assertEqual(data['actions'][0][2],[['House','190','https://clerk.house.gov/evs/2025/roll190.xml']])
        self.assertNotIn('Unwanted summary',str(data))
    def test_wrong_congress_and_unsupported_kind(self):
        with self.assertRaises(ValueError):
            build.parse(EXAMPLE.replace('<congress>119','<congress>118'))
        with self.assertRaises(ValueError):
            build.parse(EXAMPLE.replace('<type>HR','<type>AMDT'))
    def test_date_and_directory_gap(self):
        with tempfile.TemporaryDirectory() as tmp:
            work=Path(tmp)
            path=work/'hr.html'
            path.write_text('<tr data-name="BILLSTATUS-119hr1.xml" data-date="10-Dec-2026 16:00">')
            self.assertEqual(build.directory_refresh(work,'hr',{'BILLSTATUS-119hr1.xml':'20261209160000'}),['BILLSTATUS-119hr1.xml'])
            self.assertEqual(build.directory_refresh(work,'hr',{'BILLSTATUS-119hr1.xml':'20261210160010'}),[])
            path.write_text('blocked')
            with self.assertRaises(ValueError):build.directory_refresh(work,'hr',{'BILLSTATUS-119hr1.xml':'20261209160000'})
    def test_public_and_private_slip_law_ids(self):
        self.assertTrue(build.LAW.fullmatch('/app/details/PLAW-119pvtl2'))
        self.assertTrue(build.LAW.fullmatch('/app/details/PLAW-119publ21'))
        self.assertFalse(build.LAW.fullmatch('/app/details/PLAW-118publ21'))
        self.assertFalse(build.LAW.fullmatch('/app/details/PLAW-119privl2'))
