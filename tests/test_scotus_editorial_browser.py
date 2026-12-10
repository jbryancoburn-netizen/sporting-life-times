"""Responsive Court Desk checks against a local checkout or supplied Pages URL."""
import argparse
import os
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright


class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def verify(base, screenshots=None, proxy=None):
    with sync_playwright() as pw:
        br = pw.chromium.launch(
            executable_path=os.environ.get(
                'SCOTUS_CHROMIUM',
                '/tmp/chromium' if Path('/tmp/chromium').is_file() else '/usr/bin/chromium',
            ),
            args=['--no-sandbox'],
            **({'proxy': {'server': proxy}} if proxy else {}),
        )
        for width in (320, 390, 768, 1440):
            page = br.new_page(viewport={'width': width, 'height': 950}, has_touch=width < 768)
            errors = []
            page.on('pageerror', lambda e: errors.append(str(e)))

            def assert_layout():
                assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), width
                assert page.locator('link[href*="v=20261210-court-scout-cards"], link[href*="v=20261210-source-files"]').count() >= 1
                assert page.locator('h1:visible').count() == 1

            def capture(name):
                if screenshots and width in (390, 1440):
                    page.screenshot(path=str(screenshots / f'{name}-{width}.png'))

            page.goto(base + '/politics-supreme-court.html')
            page.locator('.case-row').first.wait_for()
            assert_layout()
            totals = page.locator('#term-stats .term-stat strong').all_text_contents()
            assert len(totals) == 5 and sum(int(totals[i]) for i in (0, 1, 4)) == page.locator('.case-row').count()
            assert int(totals[2]) >= 1
            assert page.locator('.case-row .case-card-facts').count() == page.locator('.case-row').count()
            asset = page.request.get(base + '/politics-court-portico.svg')
            assert asset.ok and asset.text().startswith('<svg')
            assert 'politics-court-portico.svg' in page.locator('.hero').evaluate(
                '(el) => getComputedStyle(el, "::before").backgroundImage'
            )
            capture('term-index')
            library = page.locator('#court-document-library')
            library.locator('summary').click()
            library.get_by_label('Find an official document').fill('26-426')
            library.get_by_label('Source type').select_option('transcript')
            original = library.get_by_role('link', name='Open official source')
            assert original.get_attribute('href').endswith('/26-426_g2bh.pdf')
            library.get_by_label('Find an official document').fill('25-1342')
            library.get_by_label('Source type').select_option('order-writing')
            assert original.get_attribute('href').endswith('/25-1342_jbo2.pdf')
            library.get_by_role('link', name='Brown v. United States · No. 25-1342').click()
            assert page.locator('#case-hearing').get_by_role('link', name='Full opinion relating to the order (PDF)').get_attribute('href').endswith('/25-1342_jbo2.pdf')
            assert_layout()
            filings = page.locator('#case-filings')
            filings.get_by_label('Find in this docket').fill('amicus curiae')
            filings.get_by_label('Only entries with documents').check()
            assert filings.locator('li a').count() >= 1
            page.goto(base + '/politics-supreme-court.html')
            page.locator('.case-row').first.wait_for()
            page.get_by_label('Docket view').select_option('certiorari')
            assert page.locator('.case-row').count() >= 7
            assert page.locator('.case-row:not([data-kind="certiorari"])').count() == 0
            page.get_by_label('Docket view').select_option('emergency')
            assert page.locator('.case-row').count() > 0
            assert page.locator('.case-row').count() == page.locator('.case-row .badge.emergency').count()
            page.get_by_label('Docket view').select_option('')
            page.get_by_label('Find a case').fill('26-426')
            assert page.locator('.case-row').count() == 1
            page.get_by_role('link', name='Third-country removals', exact=True).click()
            page.locator('#case-filings li').first.wait_for()
            assert_layout()
            capture('casefile')
            assert urlsplit(page.locator('.case-head').get_by_role('link', name='Official docket', exact=False).get_attribute('href')).netloc == 'www.supremecourt.gov'
            assert page.locator('.case-head').get_by_role('link', name='Read the official transcript', exact=False).get_attribute('href').endswith('26-426_g2bh.pdf')
            page.get_by_role('navigation', name='On this case page').get_by_role('link', name='Justices’ citations').click()
            assert page.url.endswith('#case-citations')
            assert page.locator('#case-citations').is_visible()
            assert page.locator('#case-reading a').count() > 0
            scout = page.locator('#case-scout')
            assert '5 of 5 applicable source checks' in scout.inner_text()
            assert 'does not count against this grade' in scout.inner_text()
            scout.get_by_text('Take the record challenge').click()
            question = scout.locator('fieldset').first
            question.get_by_role('radio', name='The official docket').check()
            question.get_by_role('button', name='Check answer').click()
            assert 'Correct.' in question.locator('.scout-feedback').inner_text()
            assert question.get_by_role('link', name='Read the official source', exact=False).get_attribute('href').endswith('/26-426.html')
            assert scout.locator('.scout-score').inner_text() == '1 of 3 correct'
            scout.get_by_text('Grade the arguments yourself').click()
            scout.get_by_label('Petitioner').select_option('A')
            page.reload()
            scout.get_by_text('Grade the arguments yourself').click()
            assert scout.get_by_label('Petitioner').input_value() == 'A'
            assert scout.get_by_label('Respondent').input_value() == ''

            page.goto(base + '/politics-supreme-court.html?case=25-965#case-citations')
            page.locator('#case-citations select').first.wait_for()
            assert_layout()
            assert abs(page.locator('#case-citations').bounding_box()['y']) < 40
            page.goto(base + '/politics-supreme-court.html?case=24A1153')
            page.locator('#case-hearing a').first.wait_for()
            assert_layout()
            assert page.locator('.case-head .kicker').inner_text().lower() == 'emergency docket'

            page.goto(base + '/politics-justices.html?justice=sotomayor&issue=immigration')
            page.locator('#justice-vote-record .vote-row').first.wait_for()
            assert_layout()
            assert page.locator('.justice-card').count() == 9
            assert page.locator('.justice-card-fact').count() == 18
            assert 'Sotomayor' in page.locator('.justice-card[aria-current="page"]').inner_text()
            capture('dossier-index')
            page.get_by_role('navigation', name='On this dossier').get_by_role('link', name='Historical opinions').click()
            assert page.url.endswith('#justice-vote-record')
            record = page.locator('#justice-vote-record')
            assert record.get_by_label('Issue area').input_value() == 'immigration'
            assert record.locator('.vote-row a.record-title').count() > 0
            capture('dossier-votes')
            record.get_by_role('button', name='Compare all justices').click()
            assert page.locator('#comparison-panel').is_visible()
            assert page.locator('#comparison-panel .comparison-row').count() == 9
            assert_layout()
            assert not errors, errors
            print(f'{width}px: index/search, merits/emergency record, deep links, justice filters and comparison passed')
            page.close()
        br.close()


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--url')
    parser.add_argument('--screenshots', type=Path)
    parser.add_argument('--proxy')
    args = parser.parse_args()
    if args.screenshots:
        args.screenshots.mkdir(parents=True, exist_ok=True)
    base = args.url
    if not base:
        directory = str(Path(__file__).resolve().parents[1])
        server = ThreadingHTTPServer(('127.0.0.1', 0), partial(Quiet, directory=directory))
        Thread(target=server.serve_forever, daemon=True).start()
        base = f'http://127.0.0.1:{server.server_port}'
    verify(base.rstrip('/'), args.screenshots, args.proxy)
