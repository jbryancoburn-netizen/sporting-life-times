"""Regression checks for attached Court Desk transcript revisions."""
import copy
import json
from pathlib import Path
import sys
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT/'scripts'))
from check_scotus_transcript_pins import inspect_pins

DATA = ROOT/'data'


def load(name):
    return json.loads((DATA/name).read_text(encoding='utf-8'))


class TranscriptReviewTests(unittest.TestCase):
    def setUp(self):
        self.term = load('scotus-term-2026.json')
        self.guides = load('scotus-case-guides.json')
        self.refs = [load(path.name) for path in DATA.glob('scotus-*-transcript-references.json')]
        self.grand = next(row for row in self.refs if row.get('caseId') == '25-965')

    def test_current_grand_pdf_indexes_every_published_anchor(self):
        self.assertEqual(inspect_pins(self.term, self.guides, self.refs), [])
        self.assertRegex(self.grand['transcriptSha256'], r'^[a-f0-9]{64}$')
        questions = [p for j in self.grand['justices'] for p in j['questionLinks']]
        bench = [p for j in self.grand['justices'] for p in j['references']]
        counsel = [p for c in self.grand['counselAuthorities'] for p in c['transcriptLinks']]
        self.assertEqual((len(questions), len(bench), len(counsel)), (28, 6, 18))
        reviewed = self.grand['transcriptUrl']
        for pin in questions + bench + counsel:
            printed = pin['transcriptPrintedPage']
            self.assertEqual(printed + 1, pin['transcriptPdfPage'])
            self.assertIn(printed, range(4, 84))
            if 'url' in pin:
                self.assertEqual(pin['url'], f'{reviewed}#page={printed+1}')
            if 'pinpointOfficialUrl' in pin:
                self.assertIn('#page=', pin['pinpointOfficialUrl'])
        self.assertEqual(questions[0]['transcriptPrintedPage'], 22)
        self.assertTrue(questions[0]['title'].startswith('22:25–23:19:'))
        thomas = next(x for x in self.grand['justices'] if 'Thomas' in x['name'])
        self.assertEqual(thomas['references'][0]['lines'], '18–19')
        guide = self.guides['cases']['25-965']['transcript_guide']
        self.assertIn('printed p. 61, line 20', guide[2]['title'])
        self.assertEqual(guide[2]['url'], reviewed+'#page=62')

    def test_index_only_pdf_change_must_flag_pinpoint_review(self):
        current = copy.deepcopy(self.term)
        row = next(r for r in current['cases'] if r['id'] == '25-965')
        row['links']['transcript'] = self.grand['transcriptUrl'].replace('.pdf', '_revision.pdf')
        notices = inspect_pins(current, self.guides, self.refs)
        self.assertEqual(len(notices), 1)
        self.assertIn('25-965: official transcript URL changed', notices[0])

    def test_pdf_hash_and_link_mismatches_are_independent(self):
        changed = copy.deepcopy(self.guides)
        changed['cases']['25-965']['transcript_guide'][2]['url'] = self.grand['transcriptUrl'].replace('.pdf', '_stale.pdf')+'#page=62'
        notices = inspect_pins(self.term, changed, self.refs, fetch_hash=lambda _: 'b'*64)
        self.assertEqual(len(notices), 2)
        self.assertIn('different transcript', notices[0])
        self.assertIn('content changed at the same URL', notices[1])
        self.assertEqual(inspect_pins(self.term, self.guides, self.refs,
                                     fetch_hash=lambda _: self.grand['transcriptSha256']), [])


if __name__ == '__main__':
    unittest.main()
