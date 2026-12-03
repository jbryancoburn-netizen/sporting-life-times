#!/usr/bin/env python3
"""Lock actual, scheduled D-I forecasts independently of final-score publication."""
import argparse
import concurrent.futures
import datetime as dt
import json
import math
from pathlib import Path
import subprocess
import urllib.request
from zoneinfo import ZoneInfo
from mbb_verified_home_sites import apply_verified_home_sites

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / 'data'
SEASON = '2026-27'
EAST = ZoneInfo('America/New_York')
UTC = dt.timezone.utc
ARCHIVE = {'men': 'retro-pregame-archive-2026-27.json',
           'women': 'ncaaw-retro-pregame-archive-2026-27.json'}


def read(name):
    return json.loads((DATA / name).read_text())


def stamp(value):
    try:
        t = dt.datetime.fromisoformat(value.replace('Z', '+00:00'))
        return t if t.tzinfo else None
    except (ValueError, AttributeError, TypeError):
        return None


def eastern(t):
    return t.astimezone(EAST).date()


def source(gender, day):
    url = (f'https://site.api.espn.com/apis/site/v2/sports/basketball/{gender}s-college-basketball/'
           f'scoreboard?dates={day:%Y%m%d}&groups=50&limit=365')
    with urllib.request.urlopen(url, timeout=12) as response:
        data = json.load(response)
    events = data.get('events')
    if not isinstance(events, list) or len(events) >= 365:
        raise ValueError('Missing or truncated scoreboard: ' + url)
    return events, url


def candidates(events, ids, now, permitted_days, overrides=None):
    """Accept only explicit pregame state and a confirmed, future tip time."""
    games, rejected, blocked = {}, [], set()
    for event, url in events:
        cs = event.get('competitions', [])
        status = event.get('status', {}).get('type', {})
        raw_id = str(event.get('id', ''))
        if len(cs) != 1 or not raw_id.isdigit() or status.get('state') != 'pre' or status.get('name') != 'STATUS_SCHEDULED':
            continue
        c = cs[0]
        sides = {x.get('homeAway'): ids.get(str(x.get('team', {}).get('id'))) for x in c.get('competitors', [])}
        h, a = sides.get('home'), sides.get('away')
        if not h or not a or h == a:
            continue
        tip = stamp(c.get('date'))
        if not tip or c.get('timeValid') is not True:
            rejected.append({'id': raw_id, 'reason': 'unconfirmed tip time'})
            continue
        if eastern(tip) not in permitted_days or tip <= now + dt.timedelta(minutes=2):
            continue
        record = {'id': 'espn:' + raw_id, 'date': eastern(tip).isoformat(), 'tipoff_at_utc': tip.isoformat(),
                  'home_id': h, 'away_id': a, 'neutral': c.get('neutralSite') is True,
                  'fixture_source_url': url}
        correction = (overrides or {}).get(raw_id)
        if correction:
            official_tip = stamp(correction.get('tipoff_at_utc'))
            if (not official_tip or eastern(official_tip) != eastern(tip) or
                ids.get(correction.get('home_espn_id')) != h or ids.get(correction.get('away_espn_id')) != a):
                rejected.append({'id':raw_id,'reason':'official schedule disagrees on fixture identity'})
                continue
            # Only extend the display time; the capture safety gate uses the earlier source.
            record.update(neutral=correction['neutral'], official_tipoff_source_url=correction['source_url'],
                          official_tipoff_at_utc=official_tip.isoformat(), tipoff_at_utc=min(tip,official_tip).isoformat())
        key = raw_id
        if key in games and any(games[key][k] != record[k] for k in ('home_id','away_id','tipoff_at_utc','neutral')):
            blocked.add(key)
        games[key] = record
    for key in blocked:
        del games[key]
        rejected.append({'id': key, 'reason': 'conflicting fixture identity or tip time'})
    return list(games.values()), rejected


def extend(archive, fixtures, predictions, now, ratings_date):
    if archive.get('season') != SEASON or not isinstance(archive.get('predictions'), list):
        raise ValueError('Unexpected archive schema')
    originals = archive['predictions']
    old = {}
    for row in originals:
        key = str(row['id']).removeprefix('espn:'), row['date']
        if key in old:
            raise ValueError('Duplicate archive key: ' + str(key))
        old[key] = row
    out, failures = [], []
    for f, model in zip(fixtures, predictions, strict=True):
        k = f['id'].removeprefix('espn:'), f['date']
        tip = stamp(f['tipoff_at_utc'])
        if tip is None or tip <= now + dt.timedelta(minutes=2):
            failures.append({'id': f['id'], 'reason': 'tip imminent or passed before write'})
            continue
        if k in old:
            if any(str(old[k].get(field)) != str(f[field]) for field in ('home_id','away_id')):
                failures.append({'id': f['id'], 'reason': 'archive orientation conflict'})
            continue
        if model is None:
            failures.append({'id': f['id'], 'reason': 'calibrated pregame forecast unavailable'})
            continue
        margin, prob, version, venue = model
        if not math.isfinite(margin) or not math.isfinite(prob) or not 0 <= prob <= 1:
            failures.append({'id': f['id'], 'reason': 'invalid model output'})
            continue
        out.append({k:v for k,v in f.items() if k != 'neutral'} | {
            'projected_home_margin': round(margin * 2) / 2, 'raw_model_home_margin': margin,
            'home_win_probability': prob, 'forecast_model': version, 'ratings_as_of': ratings_date,
            'venue_verification': venue, 'captured_at_utc': now.isoformat(),
            'capture_source': 'exact_timed_scoreboard_before_tipoff'})
    return out, failures


def men_models(fixtures, ratings, crosswalk):
    existing = {(g['id'].removeprefix('espn:'),g['date'],g['home_id'],g['away_id']):g
                for g in read('ncaam-2026-27-upcoming-forecasts.json')['games']}
    candidates = [dict(g) for g in fixtures]
    apply_verified_home_sites(candidates, crosswalk, read('mbb-slate-game-sites-2026-27.json'),
                              read('mbb-arena-registry.json'))
    elo = {str(t['team_id']):float(t['elo']) for t in ratings['rankings']}
    edge = float(ratings['parameters']['home_edge'])
    slope = float(read('ncaam-score-calibration.json')['parameters']['elo_margin_slope'])
    version = 'retro-central-elo-uncapped-v2'
    models = []
    for f in candidates:
        h,a = f['home_id'],f['away_id']
        p = existing.get((f['id'].removeprefix('espn:'),f['date'],h,a))
        if (p and p.get('ratings_as_of') == ratings['as_of'] and p.get('forecast_model') == version
                and isinstance(p.get('projected_home_margin'), (float,int))
                and isinstance(p.get('home_win_probability'),(float,int))
                and (not f['neutral'] or not p.get('home_court_elo_applied'))):
            models.append((p['projected_home_margin'],p['home_win_probability'],version,p.get('venue_verification','unverified')))
        elif h in elo and a in elo:
            home = not f['neutral'] and f.get('venue_verification') == 'verified_home' and f.get('venue_source_url')
            gap = elo[h] - elo[a] + (edge if home else 0)
            models.append((round(gap*slope,3),round(1/(1+10**(-gap/400)),6),version,
                           'verified_home' if home else 'neutral' if f['neutral'] else 'unverified'))
        else:
            models.append(None)
    return models


def women_models(fixtures, ratings):
    rolling = {(g['id'].removeprefix('espn:'),g['home_id'],g['away_id']):g
               for g in read('ncaaw-2026-27-games.json')['upcoming']}
    venues = []
    for f in fixtures:
        match = rolling.get((f['id'].removeprefix('espn:'),f['home_id'],f['away_id']))
        verified = (match and stamp(match.get('date')) == stamp(f['tipoff_at_utc'])
                    and match.get('site_verified') is True and match.get('neutral') is False)
        venues.append('neutral' if f['neutral'] else 'verified-home' if verified else 'unverified')
    cal = read('ncaaw-score-calibration.json')
    code = """
const fs=require('node:fs'), e=require('./wbb-retro-forecast.js');
const {fixtures,ratings,cal,venues}=JSON.parse(fs.readFileSync(0,'utf8'));
process.stdout.write(JSON.stringify(fixtures.map((g,i)=>{
 const f=e.forMatch(g,ratings,cal,venues[i]);
 return f?.calibrated?[f.projected_home_margin,f.home_probability,cal.model,venues[i]]:null;
})));
"""
    result = subprocess.run(['node','-e',code],cwd=ROOT,input=json.dumps(
        {'fixtures':fixtures,'ratings':ratings,'cal':cal,'venues':venues}),
        text=True,capture_output=True,check=True)
    return json.loads(result.stdout)


def main():
    p=argparse.ArgumentParser()
    p.add_argument('--report',type=Path,required=True)
    p.add_argument('--write',action='store_true')
    args=p.parse_args()
    now=dt.datetime.now(UTC)
    days={eastern(now)+dt.timedelta(days=i) for i in range(4)}
    days={d for d in days if dt.date(2026,11,1)<=d<=dt.date(2027,4,12)}
    data={g:[] for g in ARCHIVE}; failures={g:[] for g in ARCHIVE}
    with concurrent.futures.ThreadPoolExecutor(max_workers=6) as workers:
        futures={workers.submit(source,g,d):(g,d) for g in ARCHIVE for d in days}
        for job in concurrent.futures.as_completed(futures):
            g,d=futures[job]
            try:
                events,url=job.result()
            except (OSError,ValueError) as exc:
                failures[g].append({'date':str(d),'reason':str(exc)})
            else:
                data[g].extend((row,url) for row in events)
    cross=read('ncaam-2026-27-espn-team-crosswalk.json')
    corrections=read('cbb-timed-fixture-overrides-2026-27.json')
    if corrections.get('season')!=SEASON: raise ValueError('Invalid fixture correction season')
    report={}
    for g,filename in ARCHIVE.items():
        prefix='ncaam' if g=='men' else 'ncaaw'
        ratings=read(prefix+'-2026-27-retro-primary.json')
        expected=365 if g=='men' else 363
        if (ratings.get('season') != SEASON or ratings.get('model')!='retro-clean-slate'
            or ratings.get('starting_elo')!=1500 or len(ratings.get('rankings',[]))!=expected
            or (g=='women' and ratings.get('gender')!='women')):
            raise ValueError('Invalid ratings: '+g)
        ids=({str(t['espn_id']):str(t['id']) for t in cross['teams']} if g=='men' else
             {str(t['team_id']):str(t['team_id']) for t in ratings['rankings']})
        if len(ids)!=expected: raise ValueError('Incomplete canonical crosswalk: '+g)
        games, rejected=candidates(data[g],ids,dt.datetime.now(UTC),days,corrections.get(g))
        asof=dt.date.fromisoformat(ratings['as_of'])
        stale=bool(days and (eastern(now)-asof).days>2)
        archive=read(filename)
        models=([None]*len(games) if stale else men_models(games,ratings,cross) if g=='men' else women_models(games,ratings))
        new, gaps=extend(archive,games,models,dt.datetime.now(UTC),ratings['as_of'])
        if args.write and new:
            archive['predictions']=sorted(archive['predictions']+new,key=lambda x:(x['date'],x['id']))
            dest=DATA/filename
            temp=dest.with_suffix('.tmp')
            temp.write_text(json.dumps(archive,indent=2,ensure_ascii=False)+'\n')
            temp.replace(dest)
        report[g]={'eligible':len(games),'already_archived':len(games)-len(new)-len(gaps),
                   'new':len(new),'ratings_as_of':ratings['as_of'],'ratings_stale':stale,
                   'scheduled_source_errors':failures[g],'fixture_review':rejected,'capture_gaps':gaps}
    args.report.write_text(json.dumps(report,indent=2)+'\n')
    print(json.dumps({g:{k:v if not isinstance(v,list) else len(v) for k,v in t.items()} for g,t in report.items()}))


if __name__=='__main__':
    main()
