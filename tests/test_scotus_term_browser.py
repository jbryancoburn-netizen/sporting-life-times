"""Matrix test for term index, exact alias, packed documents and consolidated recordings."""
import os
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from playwright.sync_api import sync_playwright

class Silent(SimpleHTTPRequestHandler):
    def log_message(self,*args): pass
srv=ThreadingHTTPServer(('127.0.0.1',0),partial(Silent,directory=str(Path(__file__).resolve().parents[1])))
Thread(target=srv.serve_forever,daemon=True).start()
base=f'http://127.0.0.1:{srv.server_port}/politics-supreme-court.html'
with sync_playwright() as pw:
    br=pw.chromium.launch(executable_path=os.getenv('SCOTUS_CHROMIUM','/tmp/chromium' if Path('/tmp/chromium').is_file() else '/usr/bin/chromium'),args=['--no-sandbox'])
    for width in [320,390,1440]:
        p=br.new_page(viewport={'width':width,'height':900})
        errors=[];p.on('pageerror',lambda exc:errors.append(exc))
        p.goto(base)
        p.get_by_role('link',name='Third-country removals',exact=True).wait_for()
        assert p.locator('.case-row').count()>=75
        p.get_by_label('Docket view').select_option('merits');assert p.locator('.case-row').count()>=39
        p.get_by_label('Calendar session').select_option(label='November 30, 2026 – December 09, 2026')
        assert p.locator('.case-row').count()>=8
        p.get_by_label('Find a case').fill('Viramontes')
        p.locator('.case-row').click()
        p.get_by_text('Also listed as: Viramontes v. Cook County',exact=True).wait_for()
        p.locator('#case-filings li').first.wait_for()
        p.goto(base+'?case=25-1017')
        p.get_by_role('link',name='Argument recording',exact=False).wait_for()
        assert p.locator('#case-hearing').get_by_role('link',name='Argument transcript',exact=False).get_attribute('href').endswith('/25-1017_cb7d.pdf')
        p.locator('#case-filings li').first.wait_for()
        assert p.locator('#case-filings li').count()>=20
        p.goto(base+'?case=25-566')
        p.get_by_text('consolidated lead case',exact=False).wait_for()
        assert p.get_by_role('link',name='Argument recording',exact=False).get_attribute('href').endswith('/25-238')
        assert p.evaluate('document.documentElement.scrollWidth <= innerWidth')
        assert not errors,errors
        p.close()
        print(f'{width}px: term index and session, alias, packed filings, official media and consolidated companion pass')
    br.close()
