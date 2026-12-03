#!/usr/bin/env python3
"""Cheap rolling, verified D-I men's 2026-27 finals ingestion for RETRO.
Collect only completed games from current and previous 2 Eastern days.
Retain all previously verified finals; never invent teams, scores, or venues.
"""
import json
import re
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[1]
TARGET = ROOT / 'data/mbb-retro-live-finals.json'
TEAM_MAP = {str(t['espn_id']): t['id'] for t in json.loads(
    (ROOT/'data/ncaam-2026-27-espn-team-crosswalk.json').read_text()
)['teams'] if t.get('espn_id')}
BASE = 'https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/scoreboard'
EASTERN = ZoneInfo('America/New_York')

def valid(event):
    status = event.get('status', {}).get('type', {})
    if status.get('completed') is not True:
        return None
    season = event.get('season') or {}
    if season.get('year') not in (2027, None) or season.get('type') not in (2,3,None):
        return None
    competition = (event.get('competitions') or [{}])[0]
    entries = competition.get('competitors') or []
    home = next((x for x in entries if x.get('homeAway') == 'home'), None)
    away = next((x for x in entries if x.get('homeAway') == 'away'), None)
    if not home or not away:
        return None
    home_id = TEAM_MAP.get(str((home.get('team') or {}).get('id') or ''))
    away_id = TEAM_MAP.get(str((away.get('team') or {}).get('id') or ''))
    if not home_id or not away_id or home_id == away_id:
        return None
    try:
        hs, ass = int(home['score']), int(away['score'])
    except (KeyError, ValueError, TypeError):
        return None
    if hs < 1 or ass < 1 or hs == ass:
        return None
    try:
        date = datetime.fromisoformat(event['date'].replace('Z','+00:00')).astimezone(EASTERN).date().isoformat()
    except (KeyError,ValueError,TypeError):
        return None
    if not '2026-11-01' <= date <= '2027-04-30':
        return None
    event_id = str(event.get('id') or '')
    if not event_id.isdigit():
        return None
    neutral = competition.get('neutralSite')
    return dict(id='espn:'+event_id, date=date, home_id=home_id, away_id=away_id,
                home_score=hs, away_score=ass, neutral=neutral is True,
                site_verified=isinstance(neutral,bool),
                conference_game=competition.get('conferenceCompetition') if isinstance(competition.get('conferenceCompetition'), bool) else None,
                source='ESPN completed D-I scoreboard', source_event_id=event_id)

def conference_tournament(event):
    """Capture named spring conference brackets independently of final scores."""
    if (event.get('season') or {}).get('year') != 2027:
        return None
    competition = (event.get('competitions') or [{}])[0]
    if competition.get('conferenceCompetition') is not True:
        return None
    headline = next((note.get('headline', '') for note in competition.get('notes', [])
                     if re.search(r'\b(?:Tournament|Championship)\b', note.get('headline', ''), re.I)), '')
    if not headline or re.search(r'\b(?:NCAA|NIT|CBI|CIT|College Basketball Crown)\b', headline, re.I):
        return None
    try:
        tip = datetime.fromisoformat(event['date'].replace('Z', '+00:00')).astimezone(EASTERN)
    except (KeyError, ValueError, TypeError):
        return None
    day = tip.date().isoformat()
    if not '2027-02-20' <= day <= '2027-03-14':
        return None
    ids = {entry.get('homeAway'): TEAM_MAP.get(str(entry.get('team', {}).get('id')))
           for entry in competition.get('competitors', [])}
    home, away = ids.get('home'), ids.get('away')
    eid = str(event.get('id') or '')
    if not home or not away or home == away or not eid.isdigit():
        return None
    return dict(id='espn:'+eid, day=day, home=home, away=away, tournament=headline,
                time=tip.strftime('%I:%M %p %Z').lstrip('0') if competition.get('timeValid') else '',
                verified=competition.get('neutralSite') is False)


def scoreboard_events(day):
    """Union the complete and Division I scoreboard views by stable event ID.

    The grouped feed alone can omit finished Division I games. The grouped
    view wins any duplicate because it supplies preferred D-I metadata.
    A single working feed is acceptable; losing both is a hard failure.
    """
    date = day.strftime('%Y%m%d')
    merged = {}
    errors = []
    successful = 0
    for query in ('?limit=1000&dates='+date, '?groups=50&limit=1000&dates='+date):
        try:
            req = urllib.request.Request(BASE+query, headers={
                'User-Agent':'SportingLifeTimes/1.0', 'Accept':'application/json'})
            with urllib.request.urlopen(req, timeout=18) as response:
                payload = json.load(response)
            if not isinstance(payload.get('events'), list):
                raise ValueError('Invalid scoreboard event list')
            successful += 1
            for event in payload['events']:
                eid = str(event.get('id') or '')
                if eid.isdigit():
                    merged[eid] = event
        except (OSError, ValueError, TypeError, KeyError) as exc:
            errors.append(query+': '+str(exc)[:140])
    if not successful:
        raise RuntimeError('Both scoreboard feeds unavailable for '+day.isoformat()+
                           ': '+'; '.join(errors))
    return list(merged.values()), errors

def main():
    old = json.loads(TARGET.read_text()) if TARGET.exists() else {}
    collected = {x['id']:x for x in old.get('games',[]) if x.get('id')}
    # NCAA-origin data, already identity-matched to the ESPN fixture by the
    # newsroom's independent crosscheck. A provider's stale score must not
    # overwrite an official completed-game result.
    official = {}
    snapshot_path = ROOT / 'data/mbb-live.json'
    if snapshot_path.exists():
        published = json.loads(snapshot_path.read_text())
        crosscheck = published.get('ncaa_crosscheck') or {}
        for g in crosscheck.get('games', []):
            eid = str(g.get('espn_id') or '')
            aid, hid = str(g.get('away_id') or ''), str(g.get('home_id') or '')
            day = str(g.get('day') or '')
            a, h = g.get('away_score'), g.get('home_score')
            if (g.get('phase') != 'final' or not eid.isdigit() or
                aid not in TEAM_MAP or hid not in TEAM_MAP or aid == hid or
                not isinstance(a, int) or not isinstance(h, int) or
                a <= 0 or h <= 0 or a == h or
                not ('2026-11-01' <= day <= '2027-04-30')):
                continue
            candidate = dict(id='espn:'+eid, date=day,
                             home_id=TEAM_MAP[hid], away_id=TEAM_MAP[aid],
                             home_score=h, away_score=a, neutral=True,
                             site_verified=False,
                             source='verified NCAA-origin final crosscheck',
                             source_event_id=eid)
            official[candidate['id']] = candidate
            previous = collected.get(candidate['id'])
            if previous:
                for key in ('date', 'home_id', 'away_id'):
                    if previous.get(key) != candidate[key]:
                        raise ValueError('NCAA fixture identity conflict: '+candidate['id'])
                # Do not throw away verified neutral-court evidence when an
                # official scoreboard publishes final scores but no venue flag.
                if (previous.get('site_verified') is True and
                    previous.get('neutral') is True and
                    previous.get('away_score') == a and previous.get('home_score') == h):
                    candidate['site_verified'] = True
                    candidate['source'] = previous.get('source', candidate['source'])
            # A later NCAA-origin snapshot can be incomplete (e.g. a 70-68
            # regulation snapshot before an 84-83 overtime final). Never
            # overwrite a published, independently certified final with a
            # conflicting feed snapshot; retain the discrepancy for review.
            if (previous and previous.get('score_certified') is True and
                (previous['home_score'], previous['away_score']) != (h, a)):
                continue
            collected[candidate['id']] = candidate
    now = datetime.now(timezone.utc)
    today = now.astimezone(EASTERN).date()
    tournament_games = {g['id']: g for g in old.get('conference_tournaments', [])}
    failures = []
    queried = 0
    new = 0
    unavailable_days = []
    missing_days = {g['date'] for g in collected.values() if not isinstance(g.get('conference_game'), bool)}
    offsets = sorted(set(range(3)) | {(today-datetime.fromisoformat(d).date()).days for d in missing_days if d <= today.isoformat()})
    if '2027-02-18' <= today.isoformat() <= '2027-03-14':
        offsets = [-2, -1] + offsets
    for offset in offsets:
        day = today-timedelta(days=offset)
        if not ('2026-11-01' <= day.isoformat() <= '2027-04-30'):
            continue
        try:
            events, feed_errors = scoreboard_events(day)
        except RuntimeError as exc:
            if offset >= 0:
                unavailable_days.append(str(exc))
            continue
        failures.extend(day.isoformat()+': '+err for err in feed_errors)
        queried += 1
        for event in events:
            bracket = conference_tournament(event)
            if bracket:
                status = event.get('status', {}).get('type', {}).get('name', '')
                if status in ('STATUS_CANCELED', 'STATUS_POSTPONED'):
                    tournament_games.pop(bracket['id'], None)
                else:
                    tournament_games[bracket['id']] = bracket
            if offset < 0:
                continue
            row = valid(event)
            if not row:
                continue
            previous = collected.get(row['id'])
            if row['id'] in official:
                for key in ('home_id', 'away_id', 'date'):
                    if row[key] != official[row['id']][key]:
                        raise ValueError('ESPN versus NCAA fixture identity conflict: '+row['id'])
                if (row['home_score'], row['away_score']) != (
                    official[row['id']]['home_score'], official[row['id']]['away_score']):
                    failures.append(day.isoformat()+': ESPN score differs from NCAA official final for '+row['id'])
                if isinstance(row.get('conference_game'), bool):
                    collected[row['id']]['conference_game'] = row['conference_game']
                # Keep independently verified NCAA scores and conservative
                # venue handling regardless of ESPN cache state.
                continue
            if previous:
                # A historical, independently verified final must never be silently
                # rewritten by a later scoreboard revision. Quarantine the event
                # conflict without freezing unrelated completed games.
                mismatches = [key for key in ('home_id', 'away_id', 'home_score', 'away_score', 'date')
                              if previous[key] != row[key]]
                if mismatches:
                    failures.append(day.isoformat()+': conflicting archived final '+row['id']+
                                    ' ('+', '.join(mismatches)+'); held prior published result')
                    continue
                # Preserve the provenance and certification of independently
                # checked finals even when the new feed agrees with the score.
                if isinstance(row.get('conference_game'), bool):
                    previous['conference_game'] = row['conference_game']
                elif isinstance(previous.get('conference_game'), bool):
                    row['conference_game'] = previous['conference_game']
                if previous.get('score_certified') is True:
                    continue
                if previous.get('site_verified') and not row.get('site_verified'):
                    continue
            else:
                new += 1
            collected[row['id']] = row
    # A green run with missing scoreboard days falsely signals that RETRO is
    # up to date. Preserve the published ledger, fail and retry next run.
    if unavailable_days:
        raise SystemExit('MBB scoreboard coverage incomplete; existing finals preserved: '+
                         '; '.join(unavailable_days))
    games = sorted(collected.values(),key=lambda x:(x['date'],x['id']))
    output = {'season':'2026-27','source':'Verified NCAA-origin results preferred over ESPN completed D-I scoreboard',
              'games':games, 'score_conflicts':failures}
    if tournament_games or 'conference_tournaments' in old:
        output['conference_tournaments'] = sorted(tournament_games.values(), key=lambda g: (g['day'], g['id']))
    if (not old or old.get('games') != games or old.get('source') != output['source'] or
            old.get('conference_tournaments') != output.get('conference_tournaments')):
        TARGET.write_text(json.dumps(output,indent=2)+'\n')
    print('MBB verified finals:',len(games),'new:',new,'scoreboard days checked:',queried,'errors:',failures)
if __name__=='__main__':
    main()
