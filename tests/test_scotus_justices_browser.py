"""Run: python tests/test_scotus_justices_browser.py [public-base]"""
import os
import sys
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from playwright.sync_api import sync_playwright

if len(sys.argv)>1:
    base=sys.argv[1].rstrip('/')
else:
    class Quiet(SimpleHTTPRequestHandler):
        def log_message(self,*a): pass
    server=ThreadingHTTPServer(('127.0.0.1',0),partial(Quiet,directory=str(Path(__file__).resolve().parents[1])))
    Thread(target=server.serve_forever,daemon=True).start()
    base=f'http://127.0.0.1:{server.server_port}'

with sync_playwright() as pw:
    br=pw.chromium.launch(executable_path=os.getenv('SCOTUS_CHROMIUM','/tmp/chromium' if Path('/tmp/chromium').is_file() else '/usr/bin/chromium'),args=['--no-sandbox'])
    for width in [320,390,1440]:
        p=br.new_page(viewport={'width':width,'height':900})
        errors=[];p.on('pageerror',lambda exc:errors.append(exc))
        p.goto(base+'/politics-justices.html?justice=sotomayor&issue=immigration')
        p.get_by_role('heading',name='Sonia Sotomayor').wait_for()
        p.get_by_text('Voting record and full opinions').wait_for()
        assert p.locator('.justice-card').count()==9
        assert p.locator('.vote-list .vote-row').count()>1
        assert p.locator('.vote-record select').first.input_value()=='immigration'
        p.get_by_label('Recorded role').select_option('authors')
        p.get_by_role('button',name='Compare all justices').click()
        p.locator('.comparison-row progress').first.wait_for()
        assert p.locator('.comparison-row').count()==9
        assert p.locator('.vote-record a.record-title').count()>=1
        assert p.evaluate('document.documentElement.scrollWidth <= innerWidth')
        assert not errors, errors
        p.get_by_role('link',name='Clarence Thomas').first.click()
        p.get_by_role('heading',name='Clarence Thomas').wait_for()
        assert '1991' in p.locator('.profile-head').inner_text()
        p.close()
        print(f'{width}px roster, filters, comparison and official opinion links pass')
    br.close()
