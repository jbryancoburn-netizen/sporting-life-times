#!/usr/bin/env python3
"""Flag public opinion links that need a manual Justice Dossiers review."""
import argparse
import json
import os
from pathlib import Path

from refresh_scotus import Document, ID, load_url, official, opinion_rows, sources


def compare(official_rows, snapshot):
    live = {}
    for docket, row in official_rows:
        live[docket, row['url']] = row
    if not live:
        raise ValueError('No recognizable opinion rows in the Court indexes')
    known = set()
    for row in snapshot['cases']:
        docket, url = row['docketId'], row['opinionUrl']
        if not ID.fullmatch(docket) or not official(url, url):
            raise ValueError(f'Invalid dossier record for {docket!r}')
        known.add((docket, url))
    prior_dockets = {docket for docket, _ in known}
    return [
        ('PDF changed' if docket in prior_dockets else 'New writing', docket, url)
        for docket, url in sorted(live.keys() - known)
    ] + [
        ('Prior PDF not on either index', docket, url)
        for docket, url in sorted(known - live.keys())
    ], len(live)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--snapshot', required=True, type=Path)
    parser.add_argument('--cache-dir', type=Path)
    args = parser.parse_args()
    snapshot = json.loads(args.snapshot.read_text(encoding='utf-8'))
    indexes = sources(snapshot['term'])
    rows = []
    for key in ('opinions', 'opinions_relating_to_orders'):
        url = indexes[key]
        doc = Document(load_url(url, args.cache_dir).decode('utf-8-sig')).root
        if not any(cell.text() == 'Docket' for cell in doc.nodes('th')):
            raise ValueError(f'Missing opinion table in {url}')
        rows.extend(opinion_rows(doc, url))
    flags, count = compare(rows, snapshot)
    message = f'Supreme Court writing indexes: {count} docket/PDF pairs checked; {len(flags)} require review.'
    print(message)
    body = ['## Justice Dossiers opinion check', '', message]
    for label, docket, url in flags:
        # Only verified court URLs, docket IDs and controlled labels enter the workflow command.
        print(f'::warning title=Justice Dossiers review::{label}: {docket} ({url})')
        body.append(f'- {label}: [{docket}]({url})')
    if flags:
        body.extend(['', 'Review the full official opinion for authors, joinders and expressly recorded positions before updating the dossiers.'])
    if summary := os.getenv('GITHUB_STEP_SUMMARY'):
        with open(summary, 'a', encoding='utf-8') as stream:
            stream.write('\n'.join(body) + '\n')


if __name__ == '__main__':
    main()
