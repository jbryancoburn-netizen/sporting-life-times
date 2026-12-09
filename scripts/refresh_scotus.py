#!/usr/bin/env python3
"""Build a Supreme Court reading index from the Court's published term materials.

No third-party packages. pdftotext (Poppler) is required for the Court's lists.
Never publish a partial result when an expected source is unreachable or malformed.
"""
import argparse
import concurrent.futures
from datetime import date, datetime, timezone
from html.parser import HTMLParser
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import time
from urllib.parse import urljoin, urlparse
from urllib.request import Request, urlopen
from zoneinfo import ZoneInfo

BASE = 'https://www.supremecourt.gov'
ID = re.compile(r'(?:\d{2}-\d{1,6}|\d{2}A\d{1,6})', re.I)
VOID = set('area base br col embed hr img input link meta param source track wbr'.split())
MONTH = r'(?:January|February|March|April|May|June|July|August|September|October|November|December)'
LONG_DATE = rf'{MONTH}\s+\d{{1,2}},\s+\d{{4}}'
DATE_SHORT = r'\d{1,2}/\d{1,2}/(?:\d{4}|\d{2})\b'


def norm(s):
    return ' '.join(s.replace('\x0c', '\n').split())


def official(link, source):
    href = urljoin(source, link or '')
    parsed = urlparse(href)
    if not link or parsed.scheme != 'https' or parsed.hostname not in ('www.supremecourt.gov', 'supremecourt.gov') or parsed.username or parsed.password:
        return None
    return href


def datefmt(s, shapes=('%B %d, %Y', '%b %d %Y', '%m/%d/%y', '%m/%d/%Y', '%Y-%m-%d')):
    for shape in shapes:
        try:
            return datetime.strptime(norm(s), shape).date().isoformat()
        except ValueError:
            pass
    return None


class Element:
    def __init__(self, tag, attrs=(), parent=None):
        self.tag = tag
        self.attrs = dict(attrs)
        self.parent = parent
        self.children = []

    def nodes(self, tag=None):
        for child in self.children:
            if isinstance(child, Element):
                if tag is None or child.tag == tag:
                    yield child
                yield from child.nodes(tag)

    def qualifier(self, name):
        return name in self.attrs.get('class', '').split()

    def text(self, skip=None):
        def each(node):
            for c in node.children:
                if isinstance(c, str):
                    yield c
                elif not skip or not skip(c):
                    if c.tag == 'br':
                        yield ' '
                    else:
                        yield from each(c)
        return norm(''.join(each(self)))


class Document(HTMLParser):
    def __init__(self, value):
        super().__init__(convert_charrefs=True)
        self.root = Element('root')
        self.pointer = self.root
        self.feed(value)

    def handle_starttag(self, tag, attrs):
        node = Element(tag, [(key, val or '') for key, val in attrs], self.pointer)
        self.pointer.children.append(node)
        if tag not in VOID:
            self.pointer = node

    def handle_startendtag(self, tag, attrs):
        self.handle_starttag(tag, attrs)
        if tag not in VOID:
            self.handle_endtag(tag)

    def handle_endtag(self, tag):
        point = self.pointer
        while point.parent:
            if point.tag == tag:
                self.pointer = point.parent
                break
            point = point.parent

    def handle_data(self, data):
        self.pointer.children.append(data)


def sources(term):
    y = term % 100
    paths = {
        'calendar': '/oral_arguments/calendarsandlists.aspx',
        'term_calendar': f'/oral_arguments/{term}TermCourtCalendar.pdf',
        'granted': f'/orders/{y:02}grantednotedlist.pdf',
        'live_audio': '/oral_arguments/live.aspx',
        'audio_index': f'/oral_arguments/argument_audio/{term}',
        'transcript_index': f'/oral_arguments/argument_transcript/{term}',
        'opinions': f'/opinions/slipopinion/{y:02}',
        'orders': f'/orders/ordersofthecourt/{y:02}',
        'opinions_relating_to_orders': f'/opinions/relatingtoorders/{y:02}',
        'journal': '/orders/journal.aspx',
        'docket': '/docket/docket.aspx',
        'emergency_guide': '/publicinfo/reportersguide.pdf',
    }
    return {k: BASE+v for k, v in paths.items()}


def load_url(url, cache_dir=None):
    if official(url, BASE) is None:
        raise ValueError(f'Unexpected URL: {url!r}')
    cache = None
    if cache_dir:
        path = urlparse(url).path.replace('/', '_').strip('_')
        cache = cache_dir / path
        if cache.exists():
            return cache.read_bytes()
    for attempt in range(3):
        try:
            req = Request(url, headers={'User-Agent': 'Political Life & Times public records index / 1.0', 'Accept': 'text/html, application/pdf, */*'})
            with urlopen(req, timeout=18) as response:
                if official(response.geturl(), BASE) is None:
                    raise ValueError(f'Unexpected redirect from {url}')
                data = response.read(12_000_001)
            if len(data) > 12_000_000:
                raise ValueError(f'Court source exceeds size guard: {url}')
            if not data or (url.lower().endswith('.pdf') and not data.startswith(b'%PDF')):
                raise ValueError(f'Missing expected source data: {url}')
            if cache:
                cache.write_bytes(data)
            return data
        except OSError:
            if attempt == 2:
                raise
            time.sleep(0.5*(attempt+1))


def html(load, url):
    return Document(load(url).decode('utf-8-sig', errors='replace')).root


def pdf(load, url):
    return subprocess.run(['pdftotext', '-layout', '-', '-'], input=load(url), stdout=subprocess.PIPE, timeout=30, check=True).stdout.decode('utf-8')


def parse_granted(s, term):
    if f'OCTOBER TERM {term} CASES FOR ARGUMENT' not in s:
        raise ValueError('Granted/noted list missing expected term')
    ids = {}
    group = []
    dismissed_zone = False
    recorded_asof = re.search(rf'As of\s+({LONG_DATE})', s)
    for line in s.splitlines():
        if norm(line) == 'NOTE:':
            dismissed_zone = True
        if re.match(r'^\s*Total Cases \(Arguments\)', line):
            break
        case = re.match(r'^\s*(\d\d-\d+)(?:\)\d+)?\s+([CAQ][FSTMO][XYH])\s+(\S.*)', line)
        if case:
            docket, classification, title = case.groups()
            row = dict(title=norm(title), granted_date=None, argument_date=None, dismissed=False)
            if docket in ids:
                raise ValueError(f'Duplicate on granted/noted list: {docket}')
            ids[docket] = row
            group.append(docket)
            continue
        if group and 'Granted:' in line:
            m = re.search(rf'Granted:\s+({DATE_SHORT})', line)
            if not m:
                raise ValueError(f'Unable to read grant date: {line}')
            for docket in group:
                ids[docket]['granted_date'] = datefmt(m.group(1))
                if len(group) > 1:
                    ids[docket]['joint_hearing'] = [d for d in group if d != docket]
            continue
        if group and 'Argument Date:' in line:
            m = re.search(rf'Argument Date:\s+({DATE_SHORT})', line)
            if m:
                for docket in group:
                    ids[docket]['argument_date'] = datefmt(m.group(1))
            continue
        if group and dismissed_zone and 'CASE DISMISSED' in line:
            for docket in group:
                ids[docket]['dismissed'] = True
            continue
        if group and not norm(line) and all(ids[d]['granted_date'] for d in group):
            group = []
    if not ids or any(not row['granted_date'] for row in ids.values()):
        raise ValueError('Incomplete grants on official case list')
    total = re.search(r'Total Cases \(Arguments\) Made Available:\s*(\d+)', s)
    if total and abs(int(total[1])-len(ids)) > 2:
        raise ValueError('Potentially truncated granted/noted list')
    return ids, datefmt(recorded_asof[1]) if recorded_asof else None


def cells(row, tag='td'):
    return [c for c in row.children if isinstance(c, Element) and c.tag == tag]


def archives(doc, source, mode):
    output = {}
    session = None
    for node in doc.nodes():
        if node.tag == 'a' and node.text().startswith('Argument Session:'):
            dates = re.findall(LONG_DATE, node.text())
            if len(dates) != 2:
                raise ValueError('Unreadable Court archive session label')
            session = {'name': node.text().split(':', 1)[1].strip().replace(' - ', ' – '), 'start': datefmt(dates[0]), 'end': datefmt(dates[1])}
        if node.tag != 'tr' or session is None:
            continue
        cols = cells(node)
        if len(cols) != 2:
            continue
        day = datefmt(cols[1].text())
        if not day:
            continue
        for anchor in cols[0].nodes('a'):
            number = anchor.text().upper()
            href = official(anchor.attrs.get('href'), source)
            if not ID.fullmatch(number) or not href:
                continue
            if mode == 'audio' and '/oral_arguments/audio/' not in href.lower():
                raise ValueError('Unexpected oral argument audio URL')
            if mode == 'transcript' and '/oral_arguments/argument_transcripts/' not in href.lower():
                raise ValueError('Unexpected oral argument transcript URL')
            cap = norm(cols[0].text().removeprefix(number)) or None
            rec = {'date': day, 'url': href, 'title': cap, 'session': session}
            if number in output and output[number] != rec:
                raise ValueError(f'Court lists duplicate {mode} URLs for {number}')
            output[number] = rec
    return output


def calendar_sessions(doc, source, term):
    section = next((x for x in doc.nodes('div') if x.attrs.get('id') == f'ArgCal{term}'), None)
    if section is None:
        raise ValueError('Court term calendar section is absent')
    output = []
    for anchor in section.nodes('a'):
        match = re.fullmatch(rf'Session Beginning ({LONG_DATE})', anchor.text(), re.I)
        href = official(anchor.attrs.get('href'), source)
        if match and href and '/argument_calendars/' in href and href.lower().endswith('.pdf'):
            output.append({'name':anchor.text(), 'start':datefmt(match[1]), 'url':href})
    if not output or any(not r['start'] for r in output):
        raise ValueError('No current-session source links')
    return sorted(output, key=lambda r:r['start'])


def opinion_rows(doc, source):
    """Yield the Court's docket and PDF pairs without losing duplicate docket rows."""
    for row in doc.nodes('tr'):
        cols = cells(row)
        # Slips start with an ordinal; writings related to orders start with a date.
        for off in (0, 1):
            if len(cols) < off + 3:
                continue
            d = datefmt(cols[off].text())
            docket = re.sub(r'[‐‑‒–—−]', '-', cols[off + 1].text()).upper()
            if not d or not ID.fullmatch(docket):
                continue
            for anchor in cols[off + 2].nodes('a'):
                href = official(anchor.attrs.get('href'), source)
                if href and re.search(r'/opinions/\d\dpdf/.*\.pdf$', href, re.I):
                    yield docket, {'url': href, 'date': d, 'title': anchor.text()}
                    break
            break


def opinions(doc, source):
    return dict(opinion_rows(doc, source))


def order_urls(doc, source):
    results = {}
    for anchor in doc.nodes('a'):
        link = official(anchor.attrs.get('href'), source)
        match = re.search(r'/orders/courtorders/(\d{6})[^/]*\.pdf$', link or '', re.I)
        if match:
            stamp = datetime.strptime(match[1], '%m%d%y').date().isoformat()
            results[link] = (stamp, anchor.text())
    if not results:
        raise ValueError('No public order PDFs discovered')
    return results


def order_ids(content, term):
    if len(norm(content)) < 30:
        raise ValueError('Court order PDF yielded no readable text')
    # This indexes only opinions/orders with identifiable docket numbers. Dockets
    # themselves are checked below to exclude routine extensions.
    return {f'{int(x):02}A{y}' for x,y in re.findall(r'\b(\d{2})A(\d{1,6})\b', content, re.I) if int(x) in (term%100, (term+1)%100)}


def parse_docket(doc, source, docket):
    heading = next(doc.nodes('title'), None)
    if heading is None or not re.search(rf'\bDocket for {re.escape(docket)}\b', heading.text(), re.I):
        raise ValueError(f'Court did not return exact docket {docket}')
    title_span = next((i for i in doc.nodes('span') if i.qualifier('title')), None)
    if title_span is None:
        raise ValueError(f'{docket} has no public case caption')
    caption = re.sub(r',\s*(Petitioners?|Applicants?|Respondents?)\b','', title_span.text(), flags=re.I)
    field_list = {}
    for row in doc.nodes('tr'):
        cols = cells(row)
        if len(cols) != 2:
            continue
        key = cols[0].text().rstrip(':')
        if key in ('Lower Ct', 'Case Numbers', 'Decision Date','Rehearing Denied', 'Linked with','Docketed','Cross Reference'):
            field_list[key] = cols[1].text()
    lower = None
    if 'Lower Ct' in field_list:
        lower = {'name':field_list['Lower Ct'], 'number':field_list.get('Case Numbers','').strip('()') or None,
                'decision_date':datefmt(field_list.get('Decision Date','')), 'rehearing_date':datefmt(field_list.get('Rehearing Denied',''))}
    links = {}
    for anchor in doc.nodes('a'):
        if anchor.text() == 'Questions Presented':
            href = official(anchor.attrs.get('href'), source)
            if href:
                links['questions'] = href
            break

    filings = []
    for listing in doc.nodes('table'):
        if not listing.qualifier('ProceedingItem'):
            continue
        rows = list(listing.nodes('tr'))
        if len(rows) != 1:
            raise ValueError(f'Docket layout changed: {docket}')
        cols = cells(rows[0])
        if len(cols) != 2:
            raise ValueError(f'Docket item layout changed: {docket}')
        when = datefmt(cols[0].text()) if cols[0].text() else None
        if cols[0].text() and not when:
            raise ValueError(f'Unreadable event date on {docket}: {cols[0].text()}')
        body = cols[1].text(skip=lambda c:c.qualifier('documentlinks') or c.qualifier('documentanchor'))
        if not body:
            continue
        files = []
        for a in cols[1].nodes('a'):
            href = official(a.attrs.get('href'), source)
            if not href or (not a.qualifier('documentanchor') and not re.search(r'/(?:opinions|orders)/', urlparse(href).path, re.I)):
                continue
            files.append({'title':a.text() or 'Public document', 'url':href})
        filings.append({'date':when, 'title':body, 'links':files})
    if not filings:
        raise ValueError(f'No proceedings found: {docket}')
    related = sorted({n.upper() for name in ('Linked with','Cross Reference') for n in ID.findall(field_list.get(name,'')) if n.upper() != docket})
    return {'id':docket, 'title':caption, 'lower_court':lower, 'docket_url':source,'links':links,
            'docketed_on':datefmt(field_list.get('Docketed','')), 'related':related, 'filings':filings}


def emergency_class(filings):
    starts = [f['title'] for f in filings if re.match(r'Application\s*(\([^)]+\))?\s+(for|to)\b', f['title'], re.I)]
    request = re.compile(r'\b(stay|injunction|vacate\b[^.]{0,26}\bstay|emergency relief|recall\b[^.]{0,30}\bmandate)\b', re.I)
    if not any(request.search(s) and not re.search(r'^Application\s*(\([^)]+\))?\s+to extend the time', s, re.I) for s in starts):
        return None
    for f in reversed(filings):
        s = f['title']
        if re.match(r'(?:The )?Application\s*(?:\([^)]+\))?\s+', s,re.I) and re.search(r'\b(?:is |be )?(?P<state>granted|denied|dismissed|withdrawn)\b', s.split('. ')[0], re.I):
            status = re.search(r'\b(?:is |be )?(?P<state>granted|denied|dismissed|withdrawn)\b', s.split('. ')[0], re.I)
            if not re.search(r'\b(?:previously|the court below)\b', s[:status.start()], re.I):
                return f"Application {status['state'].lower()}"
    return 'Relief requested'


def parallel(items, function, workers=4):
    with concurrent.futures.ThreadPoolExecutor(max_workers=workers) as pool:
        return list(pool.map(function, items))


def docket_url(number):
    return BASE + f'/docket/docketfiles/html/public/{number}.html'


def snapshot(term, load, today, reviewed, now):
    src = sources(term)
    def read(key):
        return html(load, src[key])

    grants, asof = parse_granted(pdf(load, src['granted']), term)
    cals, raw_audio, raw_trans, raw_op, raw_orders, raw_rel = parallel(
        ('calendar','audio_index','transcript_index','opinions','orders','opinions_relating_to_orders'), read)
    sessions = calendar_sessions(cals, src['calendar'], term)
    audio = archives(raw_audio, src['audio_index'], 'audio')
    trans = archives(raw_trans, src['transcript_index'], 'transcript')
    if today >= date(term,10,15) and (not audio or not trans):
        raise ValueError('Current-term argument archives unexpectedly empty')
    op = opinions(raw_op, src['opinions'])
    rel = opinions(raw_rel, src['opinions_relating_to_orders'])
    order_files = order_urls(raw_orders, src['orders'])
    def read_order(item):
        href, (stamp, title) = item
        return [(k, (stamp,href)) for k in order_ids(pdf(load, href), term)]
    order_cases = {}
    for chunk in parallel(sorted(order_files.items()), read_order):
        for k, val in chunk:
            if k not in order_cases or val > order_cases[k]:
                order_cases[k] = val

    def read_calendar(s):
        text = pdf(load,s['url'])
        clock = re.search(r'Court\s+convenes\s+at\s+(\d{1,2}(?::\d{2})?)\s*([ap])\.m\.', text, re.I)
        if not clock:
            clock = re.search(r'Court\s+convenes\s+at\s+(\d{1,2}(?::\d{2})?)\s*([ap])\.m\b', text, re.I)
        start_time = None
        if clock:
            display = clock[1] if ':' in clock[1] else clock[1]+':00'
            start_time = f'{display} {clock[2].lower()}.m. ET'
        ids = {n.upper() for n in ID.findall(text)}
        return dict(s, clock=start_time, ids=ids)
    sessions = parallel(sessions, read_calendar)

    all_ids = set(grants) | set(audio) | set(trans) | set(op) | {i for i in rel if 'A' in i} | set(order_cases) | set(reviewed)
    def read_case(docket):
        source = docket_url(docket)
        return parse_docket(html(load, source), source, docket)
    roles = {}
    details = {}
    for result in parallel(sorted(all_ids), read_case):
        k = result['id']
        filings = result.pop('filings')
        links = result['links']
        is_emergency = 'A' in k
        if is_emergency:
            emergency_status = emergency_class(filings)
            if not emergency_status:
                if k in reviewed:
                    raise ValueError(f'Reviewed emergency docket {k} has no qualifying public application')
                continue
        record = grants.get(k,{})
        a, t = audio.get(k), trans.get(k)
        if a and t and a['date'] != t['date']:
            raise ValueError(f'Argument audio/transcript dates disagree on {k}')
        observed = (a or t or {}).get('date')
        published_status = op.get(k)
        rel_status = rel.get(k)
        booked = record.get('argument_date')
        if observed and booked and observed != booked:
            raise ValueError(f'Granted list and argument archives disagree on {k}')
        is_dismissed = record.get('dismissed', False)
        day = None if is_dismissed else observed or booked
        if a:
            links['audio'] = a['url']
        if t:
            links['transcript'] = t['url']
        if published_status:
            links['opinion'] = published_status['url']
        if rel_status:
            links['order'] = rel_status['url']
        if k in order_cases:
            links['order'] = links.get('order', order_cases[k][1])
        if is_emergency:
            status = emergency_status
        elif published_status:
            status = 'Decided'
        elif is_dismissed:
            status = 'Dismissed before argument'
        elif observed:
            status = 'Argued'
        elif day:
            status = 'Argument scheduled' if day >= today.isoformat() else 'Argument date listed; replay unverified'
        else:
            status = 'Granted; date not announced'

        archive_session = (a or t or {}).get('session')
        preferred_session = None
        if day:
            candidates = [s for s in sessions if s['start'] <= day and k in s['ids']]
            if candidates:
                preferred_session = candidates[-1]
        if day and not archive_session and preferred_session:
            title = preferred_session['name']
        elif archive_session:
            title = archive_session['name']
        else:
            title = None
        if preferred_session:
            links['calendar'] = preferred_session['url']
        # Court stream carries the full sitting. We do not guess a case start time.
        if day and day >= today.isoformat() and not observed:
            links['live'] = src['live_audio']
        result.update(kind='emergency' if is_emergency else 'merits', status=status, session=title, argument_date=day,
                      argument_time=preferred_session['clock'] if preferred_session else None,
                      granted_date=record.get('granted_date'), latest_date=max((f['date'] for f in filings if f['date']),default=None),
                      opinion_date=(published_status or rel_status or {}).get('date'),
                      detail_path=f'data/scotus-cases/{k}.json',
                      filing_count=len(filings))
        if record.get('joint_hearing'):
            result['related'] = sorted(set(result['related'])|set(record['joint_hearing']))
        roles[k] = result
        details[k] = {'id':k, 'filings':filings}

    # A consolidated companion gets the lead's argument media only if the Court
    # officially lists a joint hearing on identical date; never infer by name.
    for k,result in roles.items():
        for companion in grants.get(k,{}).get('joint_hearing',[]):
            other = roles.get(companion)
            if not other or not result['argument_date'] or other['argument_date'] != result['argument_date']:
                continue
            for field in ('audio','transcript'):
                if field in other['links'] and field not in result['links']:
                    result['links'][field] = other['links'][field]
                    result['shared_media_docket'] = companion
                    result['status'] = 'Argued' if result['status'] not in ('Decided','Dismissed before argument') else result['status']
            if result.get('shared_media_docket') == companion:
                result['session'] = other['session'] or result['session']

    sortkey = lambda r:(r['kind'], r['argument_date'] or '9999-99-99',r['latest_date'] or '',r['id'])
    result = {'term':term, 'fetched_at':now, 'granted_list_as_of':asof, 'sources':src,
        'coverage':{
            'merits':'Printed docket rows on the Court’s current granted/noted list, supplemented by official argument audio, transcripts and opinions.',
            'emergency':'Applications for stays, injunctions and comparable relief found in published Court opinions and order lists, plus selected source-verified applications. This is not every emergency filing. Routine extensions excluded.',
        },
        'sessions': [{k:v for k,v in s.items() if k!='ids'} for s in sessions],
        'cases':sorted(roles.values(), key=sortkey)}
    return result, details


def atomic_json(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    spelling = json.dumps(data, indent=2, ensure_ascii=False) + '\n'
    if path.exists() and path.read_text(encoding='utf-8') == spelling:
        return
    temporary = path.with_name(path.name+'.tmp')
    temporary.write_text(spelling, encoding='utf-8')
    temporary.replace(path)


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--term',type=int,required=True)
    parser.add_argument('--output-dir',type=Path,default=Path('data'))
    parser.add_argument('--cache-dir',type=Path,help='Optional raw source cache for a repeatable local replay')
    args = parser.parse_args(argv)
    if not 2001 <= args.term <= 2098:
        parser.error('unsupported term')
    if args.cache_dir:
        args.cache_dir.mkdir(parents=True, exist_ok=True)
    reviewed_path = args.output_dir / 'scotus-reviewed-applications.json'
    reviewed = json.loads(reviewed_path.read_text(encoding='utf-8')).get(str(args.term),[]) if reviewed_path.exists() else []
    if not isinstance(reviewed,list) or any(not isinstance(s,str) or not re.fullmatch(r'\d{2}A\d{1,6}',s) for s in reviewed):
        raise ValueError('Malformed reviewed emergency numbers')
    today = datetime.now(ZoneInfo('America/New_York')).date()
    when = datetime.now(timezone.utc).isoformat(timespec='seconds')
    index, details = snapshot(args.term, lambda u:load_url(u,args.cache_dir),today,reviewed,when)
    root = args.output_dir/'scotus-cases'
    for k,data in sorted(details.items()):
        atomic_json(root/f'{k}.json',data)
    atomic_json(args.output_dir/f'scotus-term-{args.term}.json',index)
    print(json.dumps({'merits':sum(c['kind']=='merits' for c in index['cases']),
           'emergency':sum(c['kind']=='emergency' for c in index['cases']),
           'filings':sum(c['filing_count'] for c in index['cases'])}))


if __name__ == '__main__':
    try:
        main()
    except (OSError,ValueError,subprocess.SubprocessError) as e:
        print(f'Supreme Court source refresh did not publish: {e}',file=sys.stderr)
        sys.exit(1)
