#!/usr/bin/env python3
"""Build the 119th Congress primary-source index from authenticated-location GPO feeds."""
import argparse
import concurrent.futures
from datetime import datetime
from collections import defaultdict
import json
from html import unescape
from html.parser import HTMLParser
from pathlib import Path
import re
import subprocess
import tempfile
from urllib.parse import urlsplit
from xml.etree import ElementTree as ET
from zipfile import ZipFile

CONGRESS = '119'
GPO = 'https://www.govinfo.gov'
LOC = 'https://www.congress.gov'
DOWNLOAD_HOSTS = (
    frozenset({'www.govinfo.gov', 'govinfo.gov'}),
    frozenset({'www.archives.gov', 'archives.gov'}),
)
BULK = f'{GPO}/bulkdata/BILLSTATUS/{CONGRESS}'
KINDS = dict(hr='house-bill', s='senate-bill', hjres='house-joint-resolution',
             sjres='senate-joint-resolution', hconres='house-concurrent-resolution',
             sconres='senate-concurrent-resolution', hres='house-resolution', sres='senate-resolution')
MEMBER = re.compile(r'[A-Z][0-9]{6}')
BLOCK = 250
PATH = re.compile(r'/content/pkg/(BILLS-119[a-z]+[1-9]\d*[a-z][a-z0-9]*)/xml/\1\.xml')
LAW = re.compile(r'/app/details/(PLAW-119(pub|pvt)l([1-9]\d*))')
TR = re.compile(r'<tr\s+data-name="(BILLSTATUS-119([a-z]+)([1-9]\d*)\.xml)"([^>]+)>')
DT = re.compile(r'data-date="([^"]+)"')


def field(e, path):
    return (e.findtext(path) or '').strip()


def safe_url(raw, hosts):
    try:
        u = urlsplit(raw)
        if u.scheme == 'https' and u.netloc in hosts and u.path and not any(c.isspace() for c in raw):
            return raw
    except ValueError:
        pass
    return ''


def member(node):
    id_ = field(node, 'bioguideId')
    return [id_, field(node, 'fullName')] if MEMBER.fullmatch(id_) else None


def first_action(row):
    return field(row, 'actionDate'), field(row, 'text')


def id_for(b):
    kind, number = field(b, 'type').lower(), field(b, 'number')
    if kind in KINDS and re.fullmatch(r'[1-9]\d*', number) and field(b, 'congress') == CONGRESS:
        return f'{CONGRESS}-{kind}-{number}'
    return None


class SummaryText(HTMLParser):
    """Preserve official wording without emitting publisher HTML into our page."""
    block = {"p", "div", "ul", "ol", "li", "h1", "h2", "h3", "h4", "br", "blockquote", "tr"}

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.pieces = []
        self.hidden = 0

    def handle_starttag(self, tag, _attrs):
        if tag in {"script", "style", "template", "iframe", "object"}:
            self.hidden += 1
        if not self.hidden and tag in self.block:
            self.pieces.append("\n")

    def handle_endtag(self, tag):
        if tag in {"script", "style", "template", "iframe", "object"} and self.hidden:
            self.hidden -= 1
        if not self.hidden and tag in self.block:
            self.pieces.append("\n")

    def handle_data(self, text):
        if not self.hidden:
            self.pieces.append(re.sub(r"\s+", " ", text))

    def paragraphs(self):
        return [p for line in "".join(self.pieces).splitlines() if (p := " ".join(line.split()))]


def official_summary(bill):
    rows = []
    for entry in bill.findall("summaries/summary") + bill.findall("summaries/item"):
        date, stage = field(entry, "actionDate")[:10], field(entry, "actionDesc")
        version = field(entry, "versionCode")
        if not (date and stage and field(entry, "text")):
            continue
        reader = SummaryText()
        reader.feed(field(entry, "text"))
        reader.close()
        paragraphs = reader.paragraphs()
        if paragraphs:
            rows.append((date, version, {"date":date, "stage":stage, "paragraphs":paragraphs}))
    # Order by the legislative stage date, not by an editor's later publication timestamp.
    # Prefer the enacted law summary over an earlier version with the same date.
    return max(rows, key=lambda r:(r[0],r[1]=="49",r[1]))[2] if rows else None


def has_final_passage(bill):
    # Identified legislative outcome codes from Congress.gov BILLSTATUS, not
    # inferred from debate, cloture, passage of a special rule, or amendments.
    return any(field(item, "actionCode") in {"8000", "17000"}
               for item in bill.findall("actions/item"))


def parse(raw):
    b = ET.fromstring(raw).find('bill')
    if b is None or not (key := id_for(b)) or not (title := field(b, 'title')):
        raise ValueError('Missing official bill identity or title')
    _, kind, num = key.split('-')
    url = f'{LOC}/bill/{CONGRESS}th-congress/{KINDS[kind]}/{num}'
    sponsors = [m for x in b.findall('sponsors/item') if (m := member(x))]
    # Withdrawn cosponsors are part of the docket but not counted as current cosponsors.
    cosponsors = [m + [field(x, 'sponsorshipDate'), field(x, 'sponsorshipWithdrawnDate')]
                  for x in b.findall('cosponsors/item') if (m := member(x))]
    laws = []
    for x in b.findall('laws/item'):
        digits, sep, no = field(x,'number').partition('-')
        category = {'Public Law':'pub','Private Law':'priv'}.get(field(x,'type'))
        if category and digits == CONGRESS and sep and re.fullmatch('[1-9][0-9]*', no):
            laws.append([f'{CONGRESS}-{"private-" if category == "priv" else ""}{no}',category])
    versions = {}
    for x in b.findall('textVersions/item'):
        for y in x.findall('formats/item'):
            link = safe_url(field(y,'url'), {'www.govinfo.gov','govinfo.gov'})
            match = PATH.fullmatch(urlsplit(link).path)
            if match and re.fullmatch(f'BILLS-{CONGRESS}{kind}{num}[a-z][a-z0-9]*', match[1]):
                versions[match[1]] = [match[1], field(x,'type'), field(x,'date')[:10]]
    actions = []
    for x in b.findall('actions/item'):
        date, action = first_action(x)
        votes = []
        for v in x.findall('recordedVotes/recordedVote'):
            link = safe_url(field(v,'url'), {'clerk.house.gov','www.senate.gov','senate.gov'})
            if link:
                votes.append([field(v,'chamber'),field(v,'rollNumber'),link])
        if date and action:
            actions.append([date,action,votes])
    related = [[k,field(x,'title'),field(x,'relationshipDetails/item/type')]
               for x in b.findall('relatedBills/item') if (k := id_for(x)) and k != key]
    reports = []
    for x in b.findall('committeeReports/committeeReport'):
        citation = field(x,'citation')
        m = re.match(r'([HS])\.\s*Rept\.\s*119-(\d+)',citation)
        if m:
            suffix = re.search(r',\s*(?:Part|Book|Vol\.)\s*(\d+)',citation,re.I)
            chamber = 'house' if m[1]=='H' else 'senate'
            link = f'{LOC}/committee-report/119th-congress/{chamber}-report/{m[2]}'
            if suffix:
                link += f'/{suffix[1]}'
            reports.append([citation,link])
    amendments = []
    for x in b.findall('amendments/amendment'):
        n,c,t = field(x,'number'),field(x,'congress'),field(x,'type')
        if re.fullmatch('[1-9][0-9]*',n) and c == CONGRESS and t in ('SAMDT','HAMDT'):
            amendments.append([t,n,field(x,'title') or field(x,'description'),field(x,'submittedDate')[:10]])
    estimates = [[field(x,'title'),estimate_url,field(x,'pubDate')[:10]]
                 for x in b.findall('cboCostEstimates/item')
                 if (estimate_url:=safe_url(field(x,'url'),{'www.cbo.gov','cbo.gov'}))]
    aliases = list(dict.fromkeys(t for x in b.findall('titles/item')
                                if (t:=field(x,'title')) and t!=title and 'Short Title' in field(x,'titleType')))
    committees = list(dict.fromkeys(field(x,'name') for x in b.findall('committees/item') if field(x,'name')))
    latest = b.find('latestAction')
    return key, dict(title=title, aliases=aliases, url=url, sponsor=sponsors, summary=official_summary(b), passed=has_final_passage(b),
                     cosponsors=cosponsors, laws=laws, versions=list(versions.values()),
                     actions=actions, related=related, reports=reports, amendments=amendments,
                     estimates=estimates, committees=committees, introduced=field(b,'introducedDate'),
                     latest=list(first_action(latest)) if latest is not None else ['', ''])


def save(path, data):
    path.parent.mkdir(parents=True,exist_ok=True)
    path.write_text(json.dumps(data,ensure_ascii=False,separators=(',',':'))+'\n',encoding='utf-8')


class DownloadError(subprocess.CalledProcessError):
    """A source failed; keep the existing caller's independently verified fallback."""

    def __init__(self, code, url, detail):
        super().__init__(code, ['curl', url], stderr=detail)
        self.url = url

    def __str__(self):
        return f'Official download failed for {self.url} (curl {self.returncode}): {self.stderr}'


def download(url, target):
    allowed = next((hosts for hosts in DOWNLOAD_HOSTS if safe_url(url, hosts)), None)
    if allowed is None:
        raise ValueError(f'Refusing non-official download URL: {url}')
    # A GovInfo CDN HTTP/2 stream reset can interrupt a large status ZIP, and curl's
    # default retry set does not retry every transfer failure. Use HTTP/1.1 and a
    # bounded general retry budget for these idempotent, public source downloads.
    # Do not permit curl to follow redirects: inspect the destination before requesting it.
    with tempfile.TemporaryDirectory(dir=target.parent, prefix='.leg-source-') as temp:
        partial = Path(temp) / 'response'
        for _ in range(5):
            partial.unlink(missing_ok=True)
            result = subprocess.run(
                ['curl', '-q', '--silent', '--show-error', '--http1.1', '--proto', '=https',
                 '--retry', '3', '--retry-all-errors', '--retry-delay', '2', '--retry-max-time', '220',
                 '--connect-timeout', '20', '--max-time', '120', '--output', str(partial),
                 '--write-out', '%{http_code}\n%{redirect_url}', '--', url],
                capture_output=True, text=True,
            )
            if result.returncode:
                raise DownloadError(result.returncode, url, result.stderr.strip() or 'transfer did not complete')
            status, _, redirect = result.stdout.partition('\n')
            if status in {'301', '302', '303', '307', '308'}:
                if not safe_url(redirect, allowed):
                    raise ValueError(f'Refusing unverified redirect from official source: {url}')
                url = redirect
                continue
            if status != '200':
                raise DownloadError(22, url, f'HTTP {status or "unknown"}')
            if not partial.is_file() or not partial.stat().st_size:
                raise DownloadError(18, url, 'successful response had no data')
            partial.replace(target)
            return target
    raise DownloadError(47, url, 'too many redirects within the official source domain')


def get_sources(input_, snapshots=True):
    jobs=[(f'{BULK}/{k}/BILLSTATUS-{CONGRESS}-{k}.zip',input_/f'{k}.zip') for k in KINDS]
    if snapshots:
        jobs.extend((f'{BULK}/{k}',input_/f'{k}.html') for k in KINDS)
    jobs.extend((f'{GPO}/sitemap/PLAW_{y}_sitemap.xml',input_/f'laws-{y}.xml') for y in (2025,2026))
    jobs.extend((f'https://www.archives.gov/federal-register/laws/{part}',input_/f'nara-{part.split(".")[0]}.html')
                for part in ('119-first-session','current.html'))
    with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:
        list(pool.map(lambda args:download(*args),jobs))


def dated_zip_items(path):
    with ZipFile(path) as z:
        for i in z.infolist():
            if not i.is_dir():
                yield i.filename,i.date_time,z.read(i)


def timekey(raw):
    return datetime.strptime(raw,'%d-%b-%Y %H:%M').strftime('%Y%m%d%H%M%S')


def directory_refresh(root, kind, local):
    listing=root/f'{kind}.html'
    if not listing.exists():
        return []
    html=listing.read_text(encoding='utf-8')
    todo=[]
    seen=set()
    for name, k, n, attrs in TR.findall(html):
        if k!=kind:
            continue
        seen.add(name)
        dt=DT.search(attrs)
        source=timekey(dt[1]) if dt else ''
        # Individual directory timestamps can differ by a few hours due to ZIP encoding.
        # Compare days first and same-day times with a two-second granularity tolerance.
        old=local.get(name,'')
        if name not in local or (source and source > old):
            todo.append(name)
    if not seen or len(seen) < len(local)*.95:
        raise ValueError(f'Incomplete directory listing for {kind}: {len(seen)} vs {len(local)}')
    return todo


def nara_law_rows(root):
    rows={}
    for doc in sorted(root.glob('nara-*.html')):
        for raw in re.findall(r'<tr\b[^>]*>(.*?)</tr>',doc.read_text(encoding='utf-8'),re.S|re.I):
            cells=[' '.join(unescape(re.sub(r'<[^>]*>','',x)).split())
                   for x in re.findall(r'<td\b[^>]*>(.*?)</td>',raw,re.S|re.I)]
            if len(cells)<4 or not re.fullmatch(r'119-[1-9]\d*',cells[0]):
                continue
            bill=re.fullmatch(r'(H\.R\.|S\.|H\.J\.\s*Res\.|S\.J\.\s*Res\.)\s*([1-9]\d*)',cells[1],re.I)
            if not bill:
                continue
            kind=re.sub(r'[^a-z]','',bill[1].lower())
            day=''
            match=re.match(r'([A-Za-z]{3})[A-Za-z]*\.?\s+(\d{1,2}),\s+(202[56])$',cells[3])
            if match:
                day=datetime.strptime(f'{match[1]} {match[2]} {match[3]}','%b %d %Y').strftime('%Y-%m-%d')
            rows[cells[0]]=[f'119-{kind}-{bill[2]}',cells[2],day]
    return rows


def build(root, out, allow_partial=False):
    items, laws, members, shards={},{},defaultdict(dict),defaultdict(dict)
    source_dates={}
    announced=[]
    count_index={}
    for kind in KINDS:
        local={}
        for name, stamp, raw in dated_zip_items(root/f'{kind}.zip'):
            local[Path(name).name]='%04d%02d%02d%02d%02d%02d'%stamp
            key,b=parse(raw)
            if key in items or not key.startswith(f'{CONGRESS}-{kind}-'):
                raise ValueError(f'Duplicate or misplaced identity: {key}')
            items[key]=b
        if not allow_partial and len(local)<30:
            raise ValueError(f'Unexpectedly small {kind} archive')
        source_dates[kind]=max(local.values(),default='')[:8]
        additions=directory_refresh(root,kind,local)
        count_index[kind]=len(local)
        announced.extend((kind,name) for name in additions)
    if len(announced)>900:
        raise ValueError(f'Unusually large bulk mismatch ({len(announced)}); investigate before overwriting last verified data')
    with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:
        def supplement(entry):
            kind,name=entry
            path=root/'current'/kind/name
            path.parent.mkdir(parents=True,exist_ok=True)
            download(f'{BULK}/{kind}/{name}',path)
            key,b=parse(path.read_bytes())
            if name != 'BILLSTATUS-'+key.replace('-','')+'.xml':
                raise ValueError(f'Invalid updated record identity: {name}')
            return kind,key,b
        for kind,key,b in pool.map(supplement,announced):
            count_index[kind]+=int(key not in items)
            if b != items.get(key):
                items[key]=b
    official_laws={}
    for year in (2025,2026):
        x=ET.parse(root/f'laws-{year}.xml')
        for node in x.findall('.//{*}loc'):
            link=safe_url(node.text or '',{'www.govinfo.gov'})
            m=LAW.fullmatch(urlsplit(link).path)
            if m:
                official_laws[f'{CONGRESS}-{"private-" if m[2]=="pvt" else ""}{m[3]}']=m[1]

    nara = nara_law_rows(root)
    def check_law(entry):
        law,pkg=entry
        path=root/'mods'/f'{pkg}.xml'
        path.parent.mkdir(parents=True,exist_ok=True)
        try:
            if not path.exists():
                download(f'{GPO}/metadata/pkg/{pkg}/mods.xml',path)
            m=ET.parse(path).getroot()
            if m.findtext('./{*}extension/{*}accessId')!=pkg:
                raise ValueError(f'Law package identity mismatch: {pkg}')
        except (ET.ParseError,ValueError,subprocess.CalledProcessError):
            if law not in nara:
                raise
            # The Archives independently binds the originating bill and law. Check that the
            # published GPO original is really a PDF, not an HTML error served with status 200.
            pdf=root/'law-pdf-check'/f'{pkg}.pdf'
            pdf.parent.mkdir(parents=True,exist_ok=True)
            if not pdf.exists():
                try:
                    download(f'{GPO}/content/pkg/{pkg}/pdf/{pkg}.pdf',pdf)
                except subprocess.CalledProcessError:
                    pass
            original=''
            if pdf.exists():
                with pdf.open('rb') as handle:
                    if handle.read(5)==b'%PDF-':
                        original=pkg
            print(f'{law}: exact National Archives match; '
                  + ('GPO slip PDF verified' if original else 'GPO slip PDF unavailable; not linked'))
            return law,[*nara[law],original,'pub']
        ids=set()
        for bill in m.findall('./{*}extension/{*}bill'):
            kind,num=bill.get('type','').lower(),bill.get('number','')
            if (bill.get('priority')=='primary' and bill.get('congress')==CONGRESS and
                    kind in KINDS and re.fullmatch('[1-9][0-9]*',num)):
                ids.add(f'{CONGRESS}-{kind}-{num}')
        verified=next(iter(ids)) if len(ids)==1 else ''
        title=m.findtext('./{*}extension/{*}shortTitle') or m.findtext('./{*}titleInfo/{*}title') or ''
        date=m.findtext('./{*}originInfo/{*}dateIssued') or ''
        if not verified and len(ids)>1:
            print(f'Ambiguous published originating bill for {law}; not joined')
        return law,[verified,title.strip(),date.strip(),pkg,'priv' if 'pvtl' in pkg else 'pub']

    with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
        laws=dict(pool.map(check_law,official_laws.items()))
    seen_disputes=0
    # Never carry a BILLSTATUS law-to-bill link over a conflicting primary binding on the published law.
    catalog=[]
    for key,b in sorted(items.items()):
        _,kind,num=key.split('-')
        sponsors=[x[0] for x in b['sponsor']]
        for mid in sponsors:
            members[mid][key]=1
        for mid,_name,_date,withdrawn in b['cosponsors']:
            if not withdrawn:
                members[mid].setdefault(key,2)
        safe_laws=[]
        for law,category in b['laws']:
            if law in official_laws:
                if laws[law][0]==key:
                    safe_laws.append([law,category])
                else:
                    seen_disputes+=1
                continue
            if law in laws and laws[law][0]!=key:
                laws[law]=['','','','',category]
                continue
            enacted=next((a[0] for a in b['actions']
                         if re.search(r'(?:Became (?:Public|Private) Law|Signed by President)',a[1],re.I)), '')
            laws[law]=[key,b['aliases'][0] if b['aliases'] else b['title'],enacted,'',category]
        b['laws']=safe_laws
        shards[f'{kind}-{(int(num)-1)//BLOCK}'][key]=b
        catalog.append([key,b['title'],
                        b['latest'][0] or b['introduced'],int(bool(b['laws'])),sponsors])
    for law, row in laws.items():
        measure,_,_,pkg,category=row
        if not measure or measure not in items:
            row[0]=''
            continue
        b=items[measure]
        b['laws'].append([law,category]) if [law,category] not in b['laws'] else None
    known_enacted={r[0] for r in laws.values() if r[0]}
    for row in catalog:
        row[3]=int(row[0] in known_enacted)
        row.append(int(row[3] or items[row[0]]["passed"]))
    published=sum(bool(v[3]) for v in laws.values())
    linked_published=sum(bool(v[0]) and bool(v[3]) for v in laws.values())
    if not allow_partial and (len(items)<18000 or published<100 or linked_published < published*.95):
        raise ValueError(f'Coverage dropped unexpectedly: {len(items)} measures, {linked_published}/{published} laws linked')
    day=max((b['latest'][0] or b['introduced'] for b in items.values()),default='')
    for part,data in shards.items():
        save(out/f'bill-{part}.json',data)
    for first in sorted({mid[0] for mid in members}):
        save(out/f'member-{first}.json',{mid:data for mid,data in members.items() if mid[0]==first})
    for chamber in ('house','senate'):
        save(out/f'{chamber}.json',[row for row in catalog if row[0].startswith(f'{CONGRESS}-'+('h' if chamber=='house' else 's'))])
    save(out/'index.json',dict(schema=1,congress=119,block=BLOCK,asOfAction=day,
                               byType=count_index,measures=len(items),sourceDates=source_dates,
                               currentFiles=len(announced),lawPublished=published,lawLinked=linked_published,
                               officialSummaryCount=sum(bool(b.get("summary")) for b in items.values()),
                               majorMeasureCount=sum(r[5] for r in catalog),
                               participantIds=len(members),publicationDisputes=seen_disputes,laws=laws))
    print(f'{len(items):,} bills & resolutions; {linked_published}/{published} published laws connected; {len(members)} member IDs; {len(announced)} per-item checks')


if __name__ == '__main__':
    cli=argparse.ArgumentParser(description=__doc__)
    cli.add_argument('--out',type=Path,default=Path('data/politics-legislation/119'))
    cli.add_argument('--input',type=Path,help='Use a previously downloaded official snapshot folder')
    args=cli.parse_args()
    if args.input:
        build(args.input,args.out)
    else:
        with tempfile.TemporaryDirectory() as temp:
            work=Path(temp)
            get_sources(work)
            build(work,args.out)
