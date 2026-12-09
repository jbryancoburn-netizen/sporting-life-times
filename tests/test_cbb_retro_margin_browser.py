"""Exercise the real movement renderer and its lazy Web Worker at reader widths."""
import json
import os
import sys
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from playwright.sync_api import sync_playwright

root=Path(__file__).resolve().parents[1]
snapshot_path=Path(sys.argv[1]) if len(sys.argv)>1 else None
if snapshot_path:
    data=json.loads(snapshot_path.read_text())
    home,away='ncaa:609717','ncaa:609868'
    events=[r for r in data['events'] if r['date']<='2026-12-09']
else:
    home,away='den','sam'
    events=[dict(id='01',date='2026-12-01',home_id=away,away_id='op',home_score=81,away_score=77),
            dict(id='02',date='2026-12-03',home_id='op',away_id=home,home_score=72,away_score=70)]
    data=dict(model='retro-clean-slate',starting_elo=1500,
              parameters=dict(home_edge=100,passes=20),
              rankings=[dict(team_id=away,team='Sam Houston'),dict(team_id=home,team='Denver'),dict(team_id='op',team='Other')])
g=dict(id='401926230',day='2026-12-09',kind='regular',phase='live',home=dict(canonical=home),
       away=dict(canonical=away),neutral=True,site_verified=True,projectedHomeMargin=-11,
       movementForecast='frozen-pregame',movementForecastVenue='verified-neutral')
html='''<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="stylesheet" href="/cbb-gamefile-retro.css">
<script src="/mbb-retro.js"></script><script src="/cbb-gamefile-movement.js"></script>
<main id="fixture"></main><script>
const fixtures=FIXTURE;
const report=SLTRetroMovement.analyse(fixtures.g,fixtures.data,fixtures.events,[],MBB_RETRO,false);
const host=document.getElementById('fixture');
host.innerHTML=SLTRetroMovement.render(report);
SLTRetroMovement.bindScale(host,report,false);
</script>'''.replace('FIXTURE',json.dumps(dict(g=g,data={**data,'events':[]},events=events)))
class Handler(SimpleHTTPRequestHandler):
    worker_hits=0
    def do_GET(self):
        if self.path=='/fixture':
            self.send_response(200);self.send_header('Content-Type','text/html; charset=utf-8')
            self.end_headers();self.wfile.write(html.encode());return
        if self.path.startswith('/cbb-retro-margin-worker.js'):type(self).worker_hits+=1
        return super().do_GET()
    def log_message(self,*args): pass
server=ThreadingHTTPServer(('127.0.0.1',0),partial(Handler,directory=str(root)))
Thread(target=server.serve_forever,daemon=True).start()
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=os.getenv('SCOTUS_CHROMIUM','/tmp/chromium'),args=['--no-sandbox'])
    for w in (320,390,1440) if not snapshot_path else (390,):
        page=b.new_page(viewport={'width':w,'height':920})
        errors=[];page.on('pageerror',lambda e:errors.append(e))
        count=Handler.worker_hits
        page.goto(f'http://127.0.0.1:{server.server_port}/fixture')
        assert Handler.worker_hits==count
        page.get_by_text('Elo changes by winning margin',exact=True).click()
        page.locator('.slt-retro-scale-grid').first.wait_for(timeout=90000)
        assert Handler.worker_hits==count+1
        assert page.locator('[data-retro-pregame-band]').count()==1
        assert page.get_by_text('Sam Houston wins · Elo change',exact=True).is_visible()
        assert page.get_by_text('Denver wins · Elo change',exact=True).is_visible()
        assert page.get_by_text('90+',exact=True).count()==2
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        if snapshot_path:
            assert page.locator('.slt-retro-scale-grid').first.get_by_text('+18.70 to +25.81',exact=True).is_visible()
            assert page.locator('.slt-retro-scale-grid').first.locator('[data-retro-pregame-band]').get_by_text('+26.15',exact=True).is_visible()
        assert not errors,errors
        print(w,'actual worker, pregame bands, two winning teams, no overflow')
        page.close()
    b.close()
