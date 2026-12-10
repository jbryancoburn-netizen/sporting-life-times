"""Cross-device checks for Courtroom Film Room, official pinpoints and the D.V.D. question tracker."""
import argparse
import json
import os
from pathlib import Path
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread
from playwright.sync_api import sync_playwright

class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

parser=argparse.ArgumentParser()
parser.add_argument('--url')
parser.add_argument('--screenshots',type=Path)
parser.add_argument('--replay-only',action='store_true')
args=parser.parse_args()
root=Path(__file__).resolve().parents[1]
base=args.url
if not base:
    server=ThreadingHTTPServer(('127.0.0.1',0),partial(Quiet,directory=str(root)))
    Thread(target=server.serve_forever,daemon=True).start()
    base=f'http://127.0.0.1:{server.server_port}'
base=base.rstrip('/')
if args.screenshots:
    args.screenshots.mkdir(parents=True,exist_ok=True)
official='https://www.supremecourt.gov/oral_arguments/argument_transcripts/2026/26-426_j42k.pdf'
mp3='https://www.supremecourt.gov/media/audio/mp3files/26-426.mp3'
with sync_playwright() as pw:
    proxy=os.environ.get('HTTPS_PROXY') if args.url else None
    browser=pw.chromium.launch(executable_path=os.environ.get('SCOTUS_CHROMIUM','/tmp/chromium' if Path('/tmp/chromium').is_file() else '/usr/bin/chromium'),
        args=['--no-sandbox'],**({'proxy':{'server':proxy}} if proxy else {}))
    for width in (320,390,768,1440):
        page=browser.new_page(viewport={'width':width,'height':1020},has_touch=width<768,ignore_https_errors=bool(proxy))
        errors=[]
        page.on('pageerror',lambda err:errors.append(str(err)))
        # Exercise the selected HTMLMediaElement offset without downloading 46 MB per width.
        page.add_init_script('''
          Object.defineProperty(HTMLMediaElement.prototype,'readyState',{get(){return 1;}});
          Object.defineProperty(HTMLMediaElement.prototype,'currentTime',{
            get(){return window.checkedMediaTime||0;},
            set(v){window.checkedMediaTime=v;}
          });
          HTMLMediaElement.prototype.play=function(){window.invokedCourtAudio=true;return Promise.resolve();};
        ''')
        page.goto(base+'/politics-supreme-court.html?case=26-426#case-film-room',wait_until='domcontentloaded')
        film=page.locator('#case-film-room')
        film.wait_for()
        assert not film.evaluate('(e)=>e.hidden')
        assert film.locator('.court-film-seat').evaluate_all('(ns)=>ns.map(n=>n.dataset.justice)')==[
            'barrett','gorsuch','sotomayor','thomas','roberts','alito','kagan','kavanaugh','jackson']
        assert film.locator('audio').get_attribute('src')==mp3
        if args.screenshots and width in (390,1440):
            film.scroll_into_view_if_needed()
            page.screenshot(path=str(args.screenshots/f'film-{width}.png'))
        film.locator('button[data-justice="sotomayor"]').click()
        assert film.get_by_role('link',name='Open transcript passage').get_attribute('href')==official+'#page=8'
        assert film.get_by_role('link',name='Original opinion passage').first.get_attribute('href').endswith('#page=21')
        cue=film.locator('.court-film-cue')
        cue.click()
        assert page.evaluate('window.invokedCourtAudio===true')
        assert 246 <= page.evaluate('window.checkedMediaTime') <= 280
        film.get_by_role('button',name='Respondents’ argument').click()
        assert film.get_by_role('link',name='Open transcript passage').get_attribute('href')==official+'#page=70'
        film.locator('button[data-justice="thomas"]').click()
        assert film.get_by_role('link',name='Open transcript passage').get_attribute('href')==official+'#page=6'
        assert film.get_by_role('link',name='8 U.S.C.',exact=False).get_attribute('href').endswith('/s1252/#g')
        respondent=film.get_by_role('link',name='Question to the respondents',exact=False)
        assert respondent.get_attribute('href')==official+'#page=72'
        assert 'lines 4–5' in respondent.inner_text()
        assert page.locator('a[href*="26-426_g2bh.pdf"]').count()==0
        assert film.locator('[data-stage=pending]').count()==1
        assert film.locator('[data-stage=stay]').count()==3
        assert film.locator('[data-stage=argument]').count()==1
        precedent=page.locator('#case-precedent-map')
        precedent.wait_for()
        precedent.locator('.court-pm-case-select').select_option('nourse')
        precedent.locator('.court-pm-justice-select').select_option('sotomayor')
        assert precedent.locator('a.court-pm-transcript').first.get_attribute('href')==official+'#page=8'
        assert precedent.locator('a.court-pm-pinpoint').first.get_attribute('href').endswith('#page=21')
        precedent.locator('.court-pm-case-select').select_option('munaf')
        precedent.locator('.court-pm-justice-select').select_option('kavanaugh')
        assert precedent.locator('a.court-pm-transcript[href$="#page=52"]').count()==1
        if not args.replay_only:
            tracker=page.locator('#case-question-tracker')
            tracker.wait_for()
            assert tracker.get_by_role('heading',name='Question tracker',exact=False).count()>=1
            assert tracker.get_by_role('link',name='Questions presented',exact=False).count()>=1
            assert tracker.locator('[data-stage="ruling"][data-state="pending"]').count()==3
            tracker.locator('button[data-question-filter="relief"]').click()
            assert tracker.locator('.court-qt-lane:visible').count()==1
            relief=tracker.locator('[data-question="relief"]')
            assert relief.get_by_role('link',name='Respondents’ brief',exact=False).get_attribute('href').endswith('#page=65')
            assert relief.get_by_role('link',name='Alito · Scope of relief',exact=False).get_attribute('href')==official+'#page=36'
            tracker.locator('button[data-question-filter="all"]').click()
            if args.screenshots and width in (390,1440):
                tracker.scroll_into_view_if_needed()
                page.screenshot(path=str(args.screenshots/f'questions-{width}.png'))
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
        assert not errors,errors
        page.close()
        print(f'{width}px: actual Court audio source, passage cue, all nine seats, timeline and official precedent pinpoints',flush=True)
    page=browser.new_page(ignore_https_errors=bool(proxy))
    page.goto(base+'/politics-supreme-court.html?case=25-965#case-citations',wait_until='domcontentloaded')
    page.locator('#case-citations').wait_for()
    assert page.locator('#case-film-room,#case-question-tracker,#case-precedent-map').count()==0
    page.close()
    browser.close()
