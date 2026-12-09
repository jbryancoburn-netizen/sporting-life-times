"""Browser smoke check for released GitHub Pages entry point; pass a served URL."""
import os
import sys
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from playwright.sync_api import sync_playwright

if len(sys.argv) > 1:
    base = sys.argv[1].rstrip('/')
else:
    server = ThreadingHTTPServer(('127.0.0.1',0),partial(SimpleHTTPRequestHandler,directory=str(Path(__file__).resolve().parents[1])))
    Thread(target=server.serve_forever,daemon=True).start()
    base = f'http://127.0.0.1:{server.server_port}'
page_url = base + '/politics-supreme-court.html'
with sync_playwright() as pw:
    chromium = pw.chromium.launch(executable_path=os.getenv('SCOTUS_CHROMIUM', '/tmp/chromium' if Path('/tmp/chromium').is_file() else '/usr/bin/chromium'), args=['--no-sandbox'])
    for width in [320, 390, 1440]:
        page = chromium.new_page(viewport={'width': width, 'height': 900})
        errors = []
        page.on('pageerror', lambda err: errors.append(str(err)))
        page.goto(base + '/politics.html', wait_until='domcontentloaded')
        page.get_by_role('link', name='Supreme Court', exact=True).click()
        page.get_by_role('link', name='Third-country removals', exact=True).wait_for()
        page.locator('#case-search').fill('26-426')
        assert page.locator('.case-row').count() == 1
        assert 'Department' in page.locator('.case-row').first.inner_text()
        page.locator('#case-search').fill('no such case')
        assert page.get_by_text('No cases match.', exact=False).is_visible()
        page.locator('#case-search').fill('')
        page.locator('#case-kind').select_option('emergency')
        assert page.locator('.case-row').count() >= 2
        page.locator('#case-kind').select_option('')
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        page.get_by_role('link', name='Third-country removals', exact=True).click()
        assert page.get_by_role('heading', name='Department of Homeland Security', exact=False).is_visible()
        assert page.get_by_text('10:08 a.m. ET', exact=False).is_visible()
        assert page.get_by_role('link', name='Listen to the Court’s recording', exact=False).get_attribute('href').endswith('/26-426')
        assert page.get_by_role('link', name='Read the official transcript', exact=False).get_attribute('href').endswith('/26-426_g2bh.pdf')
        assert page.locator('#case-timeline li').count() == 9
        page.get_by_text('more public docket entries', exact=False).first.click()
        assert page.locator('#case-filings li').count() >= 40
        page.locator('#case-emergencies summary').filter(has_text='24A1153').click()
        assert page.locator('#case-emergencies details[open] a').first.get_attribute('href').endswith('24a1153.html')
        page.locator('#case-reading a').first.wait_for()
        assert page.locator('#case-reading a').count() >= 3
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        assert not errors, errors
        page.goto(page_url + '?case=not-a-docket')
        assert page.get_by_text('That docket is not in this term index.', exact=False).is_visible()
        print(f'{width}px: politics nav, search/filter, direct argument links, 40 filings, both stays, timeline, reporting, no overflow')
        page.close()
    chromium.close()
