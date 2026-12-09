import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
from check_scotus_justice_opinions import compare
from refresh_scotus import Document, opinion_rows, opinions, sources


class OpinionWatchTest(unittest.TestCase):
    court = sources(2026)['opinions']
    old = 'https://www.supremecourt.gov/opinions/26pdf/25-6989_old.pdf'
    new = 'https://www.supremecourt.gov/opinions/26pdf/25-6989_new.pdf'
    newer_case = 'https://www.supremecourt.gov/opinions/26pdf/25-459_2d83.pdf'

    def test_uses_exact_pair_and_normalizes_dashes(self):
        doc = Document("""
        <table>
        <tr><td>10/13/26</td><td>25–6989</td><td>
        <a href="https://example.net/opinions/26pdf/25-6989_fake.pdf">Irrelevant</a>
        <a href="/opinions/26pdf/25-6989_old.pdf">Official</a>
        </td></tr>
        </table>""").root
        expected = {'url': self.old, 'date': '2026-10-13', 'title': 'Official'}
        self.assertEqual(opinions(doc, self.court), {'25-6989': expected})
        rows = list(opinion_rows(doc, self.court))
        self.assertEqual(compare(rows + rows, self.snapshot()), ([], 1))

    def test_reports_new_dockets_and_revised_pdf_urls(self):
        rows = [('25-6989', {'url': self.new}), ('25-459', {'url': self.newer_case})]
        self.assertEqual(compare(rows, self.snapshot()), ([
            ('New writing', '25-459', self.newer_case),
            ('PDF changed', '25-6989', self.new),
            ('Prior PDF not on either index', '25-6989', self.old),
        ], 2))

    def test_empty_indexes_do_not_claim_freshness(self):
        with self.assertRaisesRegex(ValueError, 'No recognizable opinion rows'):
            compare([], self.snapshot())

    def snapshot(self):
        return {'cases': [{'docketId': '25-6989', 'opinionUrl': self.old}]}


if __name__ == '__main__':
    unittest.main()
