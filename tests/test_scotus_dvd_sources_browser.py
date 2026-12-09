"""Browser test for the source-only precedent and oral-argument citations panels."""
import os,sys
from functools import partial
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright

if len(sys.argv)>1: base=sys.argv[1].rstrip('/')
else:
    class Silent(SimpleHTTPRequestHandler):
        def log_message(self,*args): pass
    srv=ThreadingHTTPServer(('127.0.0.1',0),partial(Silent,directory=str(Path(__file__).resolve().parents[1])))
    Thread(target=srv.serve_forever,daemon=True).start();base=f'http://127.0.0.1:{srv.server_port}'
with sync_playwright() as pw:
    br=pw.chromium.launch(executable_path=os.getenv('SCOTUS_CHROMIUM','/tmp/chromium' if Path('/tmp/chromium').is_file() else '/usr/bin/chromium'),args=['--no-sandbox'])
    for width in [320,390,1440]:
        p=br.new_page(viewport={'width':width,'height':900})
        errors=[];p.on('pageerror',lambda exc:errors.append(exc))
        p.goto(base+'/politics-supreme-court.html?case=26-426')
        decisions=p.locator('#case-precedents')
        cited=p.locator('#case-citations')
        cited.get_by_text('verified references').wait_for()
        assert decisions.locator('li').count()>=20
        assert cited.locator('li').count()>=29
        assert cited.locator('option').count()==10
        cited.get_by_label('Find citations by justice').select_option('Sonia Sotomayor')
        assert cited.locator('li').count()>=5
        row=cited.locator('li').filter(has_text='United States v. Nourse')
        assert row.get_by_role('link',name='Official transcript',exact=False).get_attribute('href').endswith('#page=8')
        assert row.get_by_role('link',name='Marshall',exact=False).get_attribute('href').endswith('#page=21')
        assert row.get_by_role('link',name='United States v. Nourse',exact=False).get_attribute('href').endswith('usrep034008.pdf')
        cited.get_by_label('Find citations by justice').select_option('Clarence Thomas')
        assert cited.get_by_role('link',name='Question to the government',exact=False).get_attribute('href').endswith('#page=6')
        assert cited.get_by_role('link',name='Question to the respondents',exact=False).get_attribute('href').endswith('#page=71')
        assert cited.get_by_role('link',name='8 U.S.C. § 1252(g)',exact=False).get_attribute('href').endswith('/s1252/#g')
        decisions.get_by_label('Filter official decisions by topic').select_option('country-selection')
        assert decisions.get_by_role('link',name='Jama',exact=False).is_visible()
        assert 0 < decisions.locator('li').count()<20
        assert all(urlparse(x).hostname in {'www.supremecourt.gov','supremecourt.gov','www.govinfo.gov','www.loc.gov','tile.loc.gov'}
                   for x in decisions.locator('a').evaluate_all('(links)=>links.map(a=>a.href)'))
        assert p.evaluate('document.documentElement.scrollWidth <= innerWidth')
        assert not errors,errors
        p.close()
        print(f'{width}px: earlier-decisions list, all nine justices, pinpoint links and both Thomas questions pass')
    br.close()
