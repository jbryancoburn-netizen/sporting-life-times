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


class LegislationDownloadTests(unittest.TestCase):
    URL = 'https://www.govinfo.gov/bulkdata/BILLSTATUS/119/hr/BILLSTATUS-119-hr.zip'

    def setUp(self):
        import subprocess
        from unittest.mock import patch
        self.subprocess = subprocess
        self.patch = patch
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.target = Path(self.temp.name)/'hr.zip'
        self.target.write_bytes(b'previous official file')

    def replies(self, *responses):
        iterator = iter(responses)
        def curl(argv, **kwargs):
            status, target, returncode, body = next(iterator)
            self.assertEqual(argv[:2], ['curl', '-q'])
            self.assertIn('--http1.1', argv)
            self.assertIn('--retry-all-errors', argv)
            self.assertIn('--retry-max-time', argv)
            self.assertNotIn('--location', argv)
            self.assertTrue(kwargs['capture_output'])
            self.assertTrue(kwargs['text'])
            if body is not None:
                Path(argv[argv.index('--output') + 1]).write_bytes(body)
            return self.subprocess.CompletedProcess(argv, returncode, f'{status}\n{target}',
                                                    'stream failed' if returncode else '')
        return self.patch.object(build.subprocess, 'run', side_effect=curl)

    def test_normal_and_same_agency_canonical_redirect(self):
        canonical = self.URL.replace('www.govinfo.gov', 'govinfo.gov')
        with self.replies(('302', canonical, 0, b'redirect'), ('200', '', 0, b'new archive')) as mock:
            self.assertEqual(self.target, build.download(self.URL, self.target))
            self.assertEqual([self.URL, canonical], [c.args[0][-1] for c in mock.call_args_list])
        self.assertEqual(self.target.read_bytes(), b'new archive')
        self.assertEqual(list(self.target.parent.iterdir()), [self.target])

    def test_never_requests_unverified_redirect(self):
        for other in ['https://evil.invalid/new', 'http://www.govinfo.gov/new',
                      'https://www.govinfo.gov@evil.invalid/new', 'https://www.archives.gov/new']:
            with self.subTest(other=other):
                with self.replies(('302', other, 0, b'error page')) as mock:
                    with self.assertRaisesRegex(ValueError, 'unverified redirect'):
                        build.download(self.URL, self.target)
                    self.assertEqual(mock.call_count, 1)
                self.assertEqual(self.target.read_bytes(), b'previous official file')

    def test_keeps_previous_file_on_transfer_or_http_failure(self):
        for status, ret, detail in [('000', 92, 'stream failed'), ('503', 0, 'HTTP 503'), ('206', 0, 'HTTP 206')]:
            with self.subTest(status=status):
                with self.replies((status, '', ret, b'truncated file')):
                    with self.assertRaisesRegex(self.subprocess.CalledProcessError, detail):
                        build.download(self.URL, self.target)
                self.assertEqual(self.target.read_bytes(), b'previous official file')

    def test_ignores_empty_success_and_rejects_unverified_start_url(self):
        with self.replies(('200', '', 0, b'')) as mock:
            with self.assertRaisesRegex(self.subprocess.CalledProcessError, 'no data'):
                build.download(self.URL, self.target)
            with self.assertRaisesRegex(ValueError, 'non-official download URL'):
                build.download('https://www.govinfo.gov.invalid/hr.zip', self.target)
            self.assertEqual(mock.call_count, 1)
        self.assertEqual(self.target.read_bytes(), b'previous official file')

    def test_limits_same_agency_redirect_loops(self):
        replies = [('307', self.URL, 0, b'redirect')]*5
        with self.replies(*replies) as mock:
            with self.assertRaisesRegex(self.subprocess.CalledProcessError, 'too many redirects'):
                build.download(self.URL, self.target)
            self.assertEqual(mock.call_count, 5)
        self.assertEqual(self.target.read_bytes(), b'previous official file')


class LegislationIndexBuildTests(unittest.TestCase):
    def test_major_measure_total_counts_passage_flags_not_sponsor_lists(self):
        import json
        from zipfile import ZipFile
        with tempfile.TemporaryDirectory() as tmp:
            source = Path(tmp)/'sources'
            output = Path(tmp)/'out'
            source.mkdir()
            for kind in build.KINDS:
                with ZipFile(source/f'{kind}.zip', 'w') as archive:
                    for number in (1, 2) if kind == 'hr' else (1,):
                        action = '<actions><item><actionCode>17000</actionCode></item></actions>' if number == 2 else ''
                        archive.writestr(f'BILLSTATUS-119{kind}{number}.xml', f'''
                            <billStatus><bill><number>{number}</number><type>{kind.upper()}</type>
                            <congress>119</congress><title>Example {kind} {number}</title>
                            <introducedDate>2026-01-02</introducedDate>
                            <sponsors><item><bioguideId>A000001</bioguideId>
                            <fullName>Example Sponsor</fullName></item></sponsors>{action}</bill></billStatus>''')
            for year in (2025, 2026):
                (source/f'laws-{year}.xml').write_text('<urlset/>')
            build.build(source, output, allow_partial=True)
            index=json.loads((output/'index.json').read_text())
            house=dict((r[0],r) for r in json.loads((output/'house.json').read_text()))
            self.assertEqual(index['measures'], len(build.KINDS) + 1)
            self.assertEqual(index['majorMeasureCount'], 1)
            self.assertEqual(house['119-hr-1'][4:], [['A000001'], 0])
            self.assertEqual(house['119-hr-2'][4:], [['A000001'], 1])
