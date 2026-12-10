#!/usr/bin/env python3
"""Flag official transcript revisions without interrupting the term refresh.

The official index remains current, but a newly posted URL (or new bytes under
the same URL) does not certify our handwritten page and line citations.
"""
import argparse
import hashlib
import json
from pathlib import Path
from urllib.parse import urldefrag, urlsplit
from urllib.request import urlopen

MAX_PDF_BYTES = 12_000_000


def pdf_sha256(url):
    addr = urlsplit(url)
    if (addr.scheme, addr.netloc) != ('https', 'www.supremecourt.gov') or not addr.path.startswith('/oral_arguments/argument_transcripts/'):
        raise ValueError('not an official Court transcript URL')
    with urlopen(url, timeout=16) as response:
        data = response.read(MAX_PDF_BYTES + 1)
    if len(data) > MAX_PDF_BYTES or not data.startswith(b'%PDF-'):
        raise ValueError('download was not a bounded transcript PDF')
    return hashlib.sha256(data).hexdigest()


def read(path):
    return json.loads(path.read_text(encoding='utf-8'))


def inspect_pins(manifest, guides, sidecars, fetch_hash=None):
    official = {row['id']: row.get('links', {}).get('transcript')
                for row in manifest['cases']}
    notices = []
    for pins in sidecars:
        docket = pins.get('caseId') or pins['docketId']
        reviewed = pins['transcriptUrl']
        published = official.get(docket)
        if published != reviewed:
            notices.append(f'{docket}: official transcript URL changed; recheck all pinned pages and lines ({reviewed} → {published}).')
            continue
        guide = guides.get('cases', {}).get(docket, {})
        jumps = [link['url'] for link in [*guide.get('transcript_guide', []),
                                        *guide.get('argument_links', [])]
                 if '/oral_arguments/argument_transcripts/' in link['url']]
        for justice in pins.get('justices', []):
            jumps.extend(q['url'] for q in justice.get('questionLinks', [])
                         if '/oral_arguments/argument_transcripts/' in q.get('url', ''))
            jumps.extend(r['transcriptUrl'] for r in justice.get('references', []) if r.get('transcriptUrl'))
        for authority in pins.get('counselAuthorities', []):
            jumps.extend(link['url'] for link in authority.get('transcriptLinks', []))
        if any(urldefrag(link).url != reviewed for link in jumps):
            notices.append(f'{docket}: a speaker or citation link points to a different transcript than the reviewed edition.')
        known_hash = pins.get('transcriptSha256')
        if fetch_hash and known_hash:
            try:
                if fetch_hash(published) != known_hash:
                    notices.append(f'{docket}: Court transcript PDF content changed at the same URL; recheck all pinned pages and lines.')
            except (OSError, ValueError) as exc:
                notices.append(f'{docket}: could not verify the official transcript PDF hash ({exc}).')
    return notices


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--data', type=Path, default=Path('data'))
    parser.add_argument('--check-pdf-hashes', action='store_true')
    parser.add_argument('--github-warnings', action='store_true',
                        help='Emit review annotations without failing the refresh.')
    args = parser.parse_args()
    data = args.data
    findings = inspect_pins(read(data/'scotus-term-2026.json'),
                            read(data/'scotus-case-guides.json'),
                            [read(path) for path in sorted(data.glob('scotus-*-transcript-references.json'))],
                            pdf_sha256 if args.check_pdf_hashes else None)
    for message in findings:
        annotation = message.replace('%', '%25').replace('\r', '%0D').replace('\n', '%0A')
        print('::warning title=Supreme Court transcript pinpoint review::'+annotation if args.github_warnings else message)
    if not findings:
        print('Reviewed Supreme Court transcript URLs and pins match the current index.')
    return 1 if findings and not args.github_warnings else 0


if __name__ == '__main__':
    raise SystemExit(main())
