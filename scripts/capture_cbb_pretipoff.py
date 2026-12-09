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
from mbb_verified_home_sites import apply_verified_home_sites, normalized_arena, official_url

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
        teams = c.get('competitors', [])
        sides = {x.get('homeAway'): str(x.get('team', {}).get('id', '')) for x in teams}
        home_espn, away_espn = sides.get('home'), sides.get('away')
        h, a = ids.get(home_espn), ids.get(away_espn)
        if len(teams) != 2 or not h or not a or h == a:
            continue
        tip = stamp(c.get('date'))
        if not tip or c.get('timeValid') is not True:
            rejected.append({'id': raw_id, 'reason': 'unconfirmed tip time'})
            continue
        if eastern(tip) not in permitted_days or tip <= now + dt.timedelta(minutes=2):
            continue
        venue = c.get('venue') or {}
        neutral = c.get('neutralSite')
        if type(neutral) is not bool:
            neutral = None
        record = {'id': 'espn:' + raw_id, 'date': eastern(tip).isoformat(), 'tipoff_at_utc': tip.isoformat(),
                  'home_id': h, 'away_id': a, 'neutral': neutral,
                  'home_espn_id': home_espn, 'away_espn_id': away_espn,
                  'scoreboard_arena': venue.get('fullName'), 'scoreboard_venue_id': str(venue.get('id') or ''),
                  'scoreboard_city': (venue.get('address') or {}).get('city'), 'fixture_source_url': url}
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
        if key in games:
            previous = games[key]
            if any(previous[k] != record[k] for k in ('home_id','away_id','tipoff_at_utc')):
                blocked.add(key)
            if (previous['neutral'] is not None and record['neutral'] is not None and previous['neutral'] != record['neutral']
                or previous['scoreboard_arena'] and record['scoreboard_arena'] and
                normalized_arena(previous['scoreboard_arena']) != normalized_arena(record['scoreboard_arena'])):
                record['venue_conflict'] = True
            record['venue_conflict'] = record.get('venue_conflict') or previous.get('venue_conflict')
            if record['neutral'] is None:
                record['neutral'] = previous['neutral']
            if not record['scoreboard_arena']:
                for field in ('scoreboard_arena','scoreboard_venue_id','scoreboard_city'):
                    record[field] = previous[field]
        games[key] = record
    for key in blocked:
        del games[key]
        rejected.append({'id': key, 'reason': 'conflicting fixture identity or tip time'})
    return list(games.values()), rejected


def meaningful_arena(name):
    value = normalized_arena(name)
    return len(value) >= 5 and value not in {'unknown','notavailable','tobedetermined','tobeannounced','campus','arena','stadium','homecourt'}


def same_arena(a, b, city_a=None, city_b=None):
    a, b = normalized_arena(a), normalized_arena(b)
    short, long = sorted((a,b),key=len)
    return a == b or (len(short) >= 9 and short in long and
                      bool(city_a and city_b) and normalized_arena(city_a)==normalized_arena(city_b))


def verify_venues(fixtures, gender, registry, crosswalk=None, official_sites=None, rolling=None, overrides=None):
    """Resolve exact, current fixture venue evidence before any model calculation."""
    official_sites = official_sites or {}
    if gender == 'men':
        apply_verified_home_sites(fixtures, crosswalk, official_sites, registry)
    official_games = official_sites.get('games', {})
    conflicts = set(official_sites.get('conflict_keys', []))
    known = {(g['id'].removeprefix('espn:'),g['home_id'],g['away_id']):g
             for g in (rolling or []) if g.get('site_verified') is True}
    arena_owners = {}
    for school, reference in registry.get('teams', {}).items():
        name = reference.get('home_arena')
        if meaningful_arena(name) and official_url(reference.get('home_arena_source')):
            arena_owners.setdefault(normalized_arena(name),set()).add(school)
    for f in fixtures:
        status = f.get('venue_verification')
        key = '|'.join((f['date'],f['away_espn_id'],f['home_espn_id']))
        override = (overrides or {}).get(f['id'].removeprefix('espn:'))
        if override:
            if (override.get('date') != f['date'] or override.get('away_espn_id') != f['away_espn_id']
                or override.get('home_espn_id') != f['home_espn_id'] or type(override.get('neutral')) is not bool
                or not meaningful_arena(override.get('arena')) or not official_url(override.get('source_url'))
                or f.get('venue_conflict')):
                f['venue_verification'] = 'disputed'
            else:
                f.update(venue_verification='neutral' if override['neutral'] else 'verified_home',
                         venue_arena=override['arena'], venue_source_url=override['source_url'],
                         venue_evidence_method='dated_official_venue_override')
            continue
        official = official_games.get(key) or {}
        historical_women = known.get((f['id'].removeprefix('espn:'),f['home_id'],f['away_id']))
        if historical_women and stamp(historical_women.get('date')) != stamp(f.get('official_tipoff_at_utc',f['tipoff_at_utc'])):
            historical_women = None
        current_name = f.get('scoreboard_arena')
        official_ok = (official.get('verification') == 'exact_official_game_site'
                       and official_url(official.get('source')) and meaningful_arena(official.get('arena')))
        reported_neutral = official.get('neutral') if official_ok else (historical_women or {}).get('neutral')
        reported_name = official.get('arena') if official_ok else (historical_women or {}).get('venue')
        if (f.get('venue_conflict') or key in conflicts or
            type(reported_neutral) is bool and f['neutral'] is not None and reported_neutral != f['neutral'] or
            meaningful_arena(reported_name) and meaningful_arena(current_name) and
            not same_arena(reported_name,current_name,official.get('city'),f.get('scoreboard_city'))):
            f['venue_verification'] = 'disputed'
            continue
        if status == 'verified_home' and official_url(f.get('venue_source_url')):
            continue
        if (f['neutral'] is True and meaningful_arena(current_name)) or (official_ok and reported_neutral is True):
            f.update(venue_verification='neutral', venue_arena=current_name or reported_name,
                     venue_source_url=official['source'] if official_ok else f['fixture_source_url'])
            continue
        reference = registry.get('teams', {}).get(f['home_espn_id'], {})
        matches_arena = (meaningful_arena(current_name)
                         and normalized_arena(current_name) == normalized_arena(reference.get('home_arena'))
                         and official_url(reference.get('home_arena_source')))
        # Women's publisher separately certifies non-neutral fixture sites.
        matches_women = (historical_women and historical_women.get('neutral') is False
                         and meaningful_arena(current_name)
                         and normalized_arena(current_name) == normalized_arena(historical_women.get('venue')))
        if official_ok and reported_neutral is False:
            f.update(venue_verification='verified_home', venue_arena=reported_name,
                     venue_source_url=official['source'], venue_evidence_method='exact_official_home_fixture')
            continue
        # For a named and located ESPN facility with a real venue ID, its
        # explicit non-neutral designation is direct fixture evidence, not an
        # assumed court for the listed home team. Reject known wrong campuses.
        owners = arena_owners.get(normalized_arena(current_name),set())
        direct_home = (meaningful_arena(current_name) and f['scoreboard_venue_id'].isdigit()
                       and bool(normalized_arena(f.get('scoreboard_city'))) and
                       (not owners or f['home_espn_id'] in owners))
        if f['neutral'] is False and (matches_arena or matches_women or direct_home):
            f.update(venue_verification='verified_home', venue_arena=current_name,
                     venue_source_url=f['fixture_source_url'],
                     venue_evidence_method='exact_espn_fixture_home_venue',
                     venue_reference_url=reference['home_arena_source'] if matches_arena else None)
        else:
            f['venue_verification'] = 'unverified'


def extend(archive, fixtures, predictions, now, ratings_date, home_edge=None):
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
        if f.get('venue_verification') not in ('verified_home','neutral') or not official_url(f.get('venue_source_url')):
            failures.append({'id': f['id'], 'date': f['date'], 'tipoff_at_utc': f['tipoff_at_utc'],
                             'reason': 'venue not verified before capture', 'status': f.get('venue_verification'),
                             'reported_arena': f.get('scoreboard_arena'), 'fixture_source_url': f['fixture_source_url']})
            continue
        if model is None:
            failures.append({'id': f['id'], 'reason': 'calibrated pregame forecast unavailable'})
            continue
        margin, prob, version, _ = model
        if not math.isfinite(margin) or not math.isfinite(prob) or not 0 <= prob <= 1:
            failures.append({'id': f['id'], 'reason': 'invalid model output'})
            continue
        home_bonus = {} if home_edge is None else {'home_court_elo_applied': home_edge if f['venue_verification'] == 'verified_home' else 0}
        out.append({k:v for k,v in f.items() if k not in
                    ('neutral','home_espn_id','away_espn_id','scoreboard_arena','scoreboard_venue_id','scoreboard_city','venue_conflict') and v is not None} | {
            'projected_home_margin': round(margin * 2) / 2, 'raw_model_home_margin': margin,
            'home_win_probability': prob, 'forecast_model': version, 'ratings_as_of': ratings_date,
            'venue_verification': f['venue_verification'], 'captured_at_utc': now.isoformat(),
            'capture_source': 'exact_timed_scoreboard_before_tipoff'} | home_bonus)
    return out, failures


def review_archived_venues(archive, fixtures):
    """Report changed pre-tip evidence without rewriting a signed-off receipt."""
    frozen = {(str(x['id']).removeprefix('espn:'),x['date'],x['away_id'],x['home_id']):x
              for x in archive['predictions']}
    review = []
    for f in fixtures:
        row = frozen.get((f['id'].removeprefix('espn:'),f['date'],f['away_id'],f['home_id']))
        if not row:
            continue
        old = str(row.get('venue_verification','unverified')).replace('-','_')
        new = f['venue_verification']
        arena_changed = (meaningful_arena(row.get('venue_arena')) and meaningful_arena(f.get('venue_arena'))
                         and not same_arena(row['venue_arena'],f['venue_arena']))
        if new in ('verified_home','neutral') and (old != new or arena_changed):
            review.append({'id':f['id'],'date':f['date'],'archived_venue_status':old,
                           'current_venue_status':new,'current_arena':f.get('venue_arena'),
                           'venue_source_url':f.get('venue_source_url')})
    return review


def men_models(fixtures, ratings):
    # Recalculate from source-verified venue, never from a stale display forecast.
    elo = {str(t['team_id']):float(t['elo']) for t in ratings['rankings']}
    edge = float(ratings['parameters']['home_edge'])
    slope = float(read('ncaam-score-calibration.json')['parameters']['elo_margin_slope'])
    version = 'retro-central-elo-uncapped-v2'
    models = []
    for f in fixtures:
        h,a = f['home_id'],f['away_id']
        venue = f['venue_verification']
        if h not in elo or a not in elo or venue not in ('verified_home','neutral'):
            models.append(None)
            continue
        gap = elo[h] - elo[a] + (edge if venue == 'verified_home' else 0)
        models.append((round(gap*slope,3),round(1/(1+10**(-gap/400)),6),version,venue))
    return models


def women_models(fixtures, ratings):
    venues = ['verified-home' if f['venue_verification']=='verified_home' else f['venue_verification'] for f in fixtures]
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
    registry=read('mbb-arena-registry.json')
    official_sites=read('mbb-slate-game-sites-2026-27.json')
    women_rolling=read('ncaaw-2026-27-games.json')['upcoming']
    venue_overrides=read('cbb-forecast-venue-overrides-2026-27.json')
    if venue_overrides.get('season')!=SEASON: raise ValueError('Invalid forecast venue override season')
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
        verify_venues(games,g,registry,cross,official_sites if g=='men' else None,
                      women_rolling if g=='women' else None, venue_overrides.get(g))
        rechecks=review_archived_venues(archive,games)
        venue_counts={v:sum(f['venue_verification']==v for f in games)
                      for v in ('verified_home','neutral','unverified','disputed')}
        models=([None]*len(games) if stale else men_models(games,ratings) if g=='men' else women_models(games,ratings))
        home_edge=ratings['parameters']['home_edge'] if g=='men' else None
        new, gaps=extend(archive,games,models,dt.datetime.now(UTC),ratings['as_of'],home_edge)
        if args.write and new:
            archive['predictions']=sorted(archive['predictions']+new,key=lambda x:(x['date'],x['id']))
            dest=DATA/filename
            temp=dest.with_suffix('.tmp')
            temp.write_text(json.dumps(archive,indent=2,ensure_ascii=False)+'\n')
            temp.replace(dest)
        report[g]={'eligible':len(games),'already_archived':len(games)-len(new)-len(gaps),
                   'new':len(new),'venue_counts':venue_counts,'ratings_as_of':ratings['as_of'],'ratings_stale':stale,
                   'scheduled_source_errors':failures[g],'fixture_review':rejected,'venue_rechecks':rechecks,'capture_gaps':gaps}
    args.report.write_text(json.dumps(report,indent=2)+'\n')
    print(json.dumps({g:{k:v if not isinstance(v,list) else len(v) for k,v in t.items()} for g,t in report.items()}))


if __name__=='__main__':
    main()
