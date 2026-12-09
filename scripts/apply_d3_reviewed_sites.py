#!/usr/bin/env python3
"""Apply exact, independently reviewed DIII venue evidence to public fixtures."""
import argparse
import hashlib
import json
from pathlib import Path
import re
from urllib.parse import urlparse

SEASON = '2026-27'


def key(day, first, second):
    return day, tuple(sorted((first, second)))


def qualified(url):
    p = urlparse(url)
    return p.scheme == 'https' and bool(p.hostname) and not p.username and not p.password


def apply(edition, records, fixtures, approved):
    if (records.get('season'), records.get('gender'), fixtures.get('season'),
        fixtures.get('gender'), fixtures.get('division')) != (SEASON, edition, SEASON, edition, 'd3'):
        raise ValueError('DIII reviewed-site edition mismatch')
    members = {t['id']: t['ncaa_org_id'] for t in records['teams']
               if t.get('d3_confirmed') is True and t.get('membership_year') == 2027 and t.get('ncaa_org_id')}
    games_by_key = {}
    for game in records['games']:
        a, h = members.get(game['away']), members.get(game['home'])
        if a and h and a != h:
            games_by_key.setdefault(key(game['date'], a, h), []).append(game)
    by_key = {key(r['date'], r['away_org_id'], r['home_org_id']):r for r in fixtures['fixtures']}
    conflicts = {key(r['date'], *r['members']):r for r in fixtures['conflicts'] if len(r['members']) == 2}
    overrides = set()
    for row in approved:
        if row['gender'] != edition:
            continue
        date = row['date']
        away, home = row['away_org_id'], row['home_org_id']
        if away == home or any(x not in members.values() for x in (away, home)) or not re.fullmatch(r'202[67]-\d\d-\d\d', date):
            raise ValueError(f'Invalid reviewed DIII fixture identity: {row}')
        k = key(date, away, home)
        if k in overrides:
            raise ValueError(f'Duplicate reviewed DIII venue: {k}')
        sources = row['source_urls']
        if len(set(sources)) < 2 or not all(qualified(x) for x in sources) or not row['venue'] or not isinstance(row['neutral'], bool):
            raise ValueError(f'Missing reviewed DIII venue evidence: {k}')
        present, expected_id = games_by_key.get(k, []), row['existing_game_id']
        previous = by_key.get(k)
        if expected_id:
            if len(present) != 1 or present[0]['id'] != expected_id:
                continue
            g = present[0]
            expected = row['expected_existing_away_home_score']
            if g.get('home_away_unresolved') or g.get('result_disputed'):
                continue
            if expected is not None and (g['status'] != 'final' or [g.get('away_score'),g.get('home_score')] != expected):
                continue
            if not row['neutral'] and (members[g['away']], members[g['home']]) != (away, home):
                continue
        elif len(present) > 1 or any(g.get('result_disputed') or g.get('home_away_unresolved') for g in present):
            continue
        if not previous and k not in conflicts:
            # A reviewed venue never creates a game the public source files do not recognize.
            continue
        if previous and k not in conflicts and (previous['neutral'] != row['neutral'] or
           (not row['neutral'] and (previous['away_org_id'], previous['home_org_id']) != (away, home))):
            # Do not overrule a newly agreeing pair of contrary official schedules without re-review.
            continue
        candidate = dict(previous or {})
        candidate.update({
            'id': candidate.get('id', f'd3-{edition}-{date}-{k[1][0]}-{k[1][1]}'),
            'date': date, 'away_org_id': away, 'home_org_id': home, 'status':'scheduled',
            'neutral': row['neutral'], 'venue':row['venue'], 'venue_location':row['venue_location'],
            'tipoff_as_posted': row['tipoff_as_posted'],
            'source_url': sources[0], 'source_kind':'official_school',
            'source_verification':candidate.get('source_verification','reviewed_exact_site'),
            'official_schedule_sources': list(dict.fromkeys([*sources,*candidate.get('official_schedule_sources',[])])),
            'verified_by_org_ids': candidate.get('verified_by_org_ids',[]),
            'network_as_posted': candidate.get('network_as_posted',''),
            'radio_as_posted': candidate.get('radio_as_posted',''),
            'tournament': candidate.get('tournament',''),
            'neutral_home_designation_unconfirmed': row['neutral'],
            'reviewed_site_game_id': expected_id,
            'reviewed_site_sources': sources,
        })
        overrides.add(k)
        by_key[k] = candidate
    fixtures['fixtures'] = [row for _,row in sorted(by_key.items())]
    fixtures['conflicts'] = [row for row in fixtures['conflicts']
                             if len(row['members']) != 2 or key(row['date'],*row['members']) not in overrides]
    fixtures['reviewed_sites_version'] = hashlib.sha256(json.dumps([by_key[k] for k in sorted(overrides)], sort_keys=True).encode()).hexdigest()[:16]
    fixtures['fixture_count'] = len(fixtures['fixtures'])
    fixtures['reciprocal_fixtures'] = sum(row.get('source_verification')=='reciprocal' for row in fixtures['fixtures'])
    return overrides


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--data', type=Path, default=Path('data'))
    p.add_argument('--evidence', type=Path, default=Path('data/d3-reviewed-site-evidence-2026-27.json'))
    args = p.parse_args()
    reviewed = json.loads(args.evidence.read_text())
    for g in ('men','women'):
        final = args.data / f'd3-{g}-{SEASON}.json'
        path = args.data / f'd3-{g}-official-fixtures-{SEASON}.json'
        output = json.loads(path.read_text())
        selected = apply(g, json.loads(final.read_text()), output, reviewed)
        path.write_text(json.dumps(output, indent=2) + '\n')
        print(g, len(selected), 'exact sites applied;', len(output['conflicts']), 'source conflicts remain')


if __name__ == '__main__':
    main()
