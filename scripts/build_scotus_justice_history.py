#!/usr/bin/env python3
"""Build the case-level historical voting data for the current Supreme Court."""

from __future__ import annotations
import argparse
from collections import Counter, defaultdict
import csv
from datetime import datetime
import hashlib
import html
import io
import json
from pathlib import Path
import re
from urllib.parse import urlencode, urlparse
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
RELEASE = 'SCDB_2026_01'
COMMON = 'https://scdb.la.psu.edu/'
RELEASE_URL = COMMON + 'data/2026-release-01/'
CITE_URL = COMMON + 'how-to-cite-us/'
LICENSE_URL = 'https://creativecommons.org/licenses/by-nc/3.0/us/'
OATH_URL = 'https://www.supremecourt.gov/about/members_text.aspx'
CODEBOOK = COMMON + 'online-codebook/'
CITATION = ('Harold J. Spaeth, Lee Epstein, Michael J. Nelson, Andrew D. Martin, Jeffrey A. Segal, '
            'Theodore J. Ruger, and Sara C. Benesh. 2026. Supreme Court Database, Version 2026 Release 01.')
SCDB_CASE_SHA256 = '4d8f34d56363f8c140917bb556c530ee120aaaed6ed564a27866c0e5155e73f7'
SCDB_JUSTICE_SHA256 = 'c2298a2672068ad6edefe0132224e85378d2b35b0729781004bedb14186d8c12'
CASE_ROWS, JUSTICE_ROWS = 9409, 84256
PART_CAP = 240_000
OFFICIAL_DOC_HOSTS = {'www.supremecourt.gov', 'supremecourt.gov', 'www.govinfo.gov',
                      'govinfo.gov', 'www.loc.gov', 'loc.gov', 'tile.loc.gov'}
RE_DOCKET = re.compile(r'\d{2}-\d{1,6}')
RE_CASE_ID = re.compile(r'\d{4}-\d{3,}')
VOTE_CODES = {
    1: 'With the majority or plurality',
    2: 'Dissent',
    3: 'Concurrence supporting opinion and outcome',
    4: 'Concurrence in the judgment',
    5: 'Judgment of the Court',
    6: 'Dissent from an order',
    7: 'Jurisdictional dissent',
    8: 'Equally divided vote',
}
AUTH_CODES = {
    'court_opinion_or_judgment': 'Court opinion or judgment author',
    'separate_opinion': 'Wrote a separate opinion',
    'co_authored_opinion': 'Co-wrote an opinion',
    'none': 'No writing recorded',
    'unknown': 'Authorship not coded',
}
CURRENT = [
    (111, 'roberts', 'John G. Roberts, Jr.', '2005-09-29', 'Chief Justice'),
    (108, 'thomas', 'Clarence Thomas', '1991-10-23', 'Associate Justice'),
    (112, 'alito', 'Samuel A. Alito, Jr.', '2006-01-31', 'Associate Justice'),
    (113, 'sotomayor', 'Sonia Sotomayor', '2009-08-08', 'Associate Justice'),
    (114, 'kagan', 'Elena Kagan', '2010-08-07', 'Associate Justice'),
    (115, 'gorsuch', 'Neil M. Gorsuch', '2017-04-10', 'Associate Justice'),
    (116, 'kavanaugh', 'Brett M. Kavanaugh', '2018-10-06', 'Associate Justice'),
    (117, 'barrett', 'Amy Coney Barrett', '2020-10-27', 'Associate Justice'),
    (118, 'jackson', 'Ketanji Brown Jackson', '2022-06-30', 'Associate Justice'),
]
SERVING_SINCE = min(j[3] for j in CURRENT)

METHOD = {
    'caseUnit': 'One SCDB citation-organized dispute per justice. A consolidated case is not counted again for each alternate docket. Only cases decided on or after that justice’s judicial oath are included.',
    'voting': 'Vote detail uses SCDB vote; broad alignment uses SCDB majority (2 majority, 1 dissent). The percentage denominator is cases with a classified majority/dissent vote. Equally divided votes, jurisdictional dissents, missing votes, and unrecorded alignment are excluded from that denominator. A concurrence can count with the majority on the judgment without joining its reasoning.',
    'participation': 'No vote shown is not proof of recusal. A blank in an existing row and an absent justice row are distinguished. SCDB treats jurisdictional dissents separately; the specific vote remains visible.',
    'authorship': 'SCDB majOpinWriter records the named author of the Court opinion or judgment; opinion separately records whether a justice wrote or co-wrote an opinion. Counts are cases with a coded writing, not a count of distinct opinions. A coded separate opinion is not assumed to be a particular concurrence or dissent based solely on the vote.',
    'joinders': 'SCDB firstAgreement and secondAgreement record up to two named agreements with someone else’s concurrence or dissent. This is not a full list of all opinion joins, and does not establish that a justice joined all parts of a writing.',
    'scope': 'SCDB does not code all routine orders or unexplained emergency dispositions. Case captions and topic codes are metadata, not legal summaries. Official Court opinion links are displayed only when separately matched and verified.',
    'sourceTerms': 'Historical metadata was filtered and reformatted from the Supreme Court Database; retain attribution and use only noncommercially under CC BY-NC 3.0 US. No SCDB opinion prose is republished.',
}


def compact(value):
    return json.dumps(value, ensure_ascii=False, separators=(',', ':')).encode('utf-8') + b'\n'


def save(path: Path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_suffix('.json.tmp')
    temp.write_bytes(compact(value))
    temp.replace(path)


def clean(v):
    return ' '.join((v or '').split()) or None


def number(v):
    return int(v) if v and str(v).isdecimal() else None


def date_iso(v):
    return datetime.strptime(v,'%m/%d/%Y').date().isoformat() if v else None


def verify_sha(path, expected):
    actual = hashlib.sha256(path.read_bytes()).hexdigest()
    if expected and actual != expected:
        raise ValueError(f'Unexpected checksum ({actual}) for {path.name}')
    return actual


def csv_zip(path, member, sha):
    verify_sha(path, sha)
    with ZipFile(path) as zipped:
        if zipped.namelist() != [member] or zipped.getinfo(member).file_size > 40_000_000:
            raise ValueError(f'Archive contains an unexpected member or size: {path.name}')
        raw = zipped.read(member)
    return list(csv.DictReader(io.StringIO(raw.decode('utf-8-sig'),newline='')))


def code_table(path, columns):
    # The publisher's codebook label tables have numeric first cells (and only
    # two or three columns). Strip markup; do not copy explanatory prose.
    out = {}
    data = path.read_text(encoding='utf-8')
    for r in re.findall(r'<tr(?:\s[^>]*)?>(.*?)</tr>',data,re.S|re.I):
        values = [clean(html.unescape(re.sub(r'<[^>]*>','',x))) for x in
                  re.findall(r'<td(?:\s[^>]*)?>(.*?)</td>',r,re.S|re.I)]
        if len(values)==columns and values[0] and values[0].isdigit():
            code = int(values[0])
            if code in out and values[1:] != out[code]:
                raise ValueError(f'Duplicate divergent code {code} in {path.name}')
            out[code] = values[1:]
    return out


def person_label(spelling):
    text = re.split(r'\s*\(\s*\d{2}/',spelling,maxsplit=1)[0].strip()
    if ', ' in text:
        last, first = text.split(', ',1)
        return f'{first} {last}'
    return text


def is_official_opinion(url):
    parsed = urlparse(url or '')
    if parsed.scheme != 'https' or parsed.hostname not in OFFICIAL_DOC_HOSTS or parsed.username or parsed.password:
        return False
    path = parsed.path.lower()
    if parsed.hostname in {'www.supremecourt.gov','supremecourt.gov'}:
        return bool(re.fullmatch(r'/opinions/(?:\d{2}pdf|preliminaryprint|boundvolumes)/[^/]+\.pdf',path))
    if parsed.hostname.endswith('govinfo.gov'):
        return bool(re.search(r'/usreports-',path))
    return bool(re.search(r'(?:usreport|usrep)',path))


def opinion_urls(path):
    if not path:
        return {}
    value = json.loads(path.read_text(encoding='utf-8'))
    if not isinstance(value,dict):
        raise ValueError('Official opinion map must be keyed by caseId')
    for k,url in value.items():
        if not RE_CASE_ID.fullmatch(k) or not isinstance(url,str) or not is_official_opinion(url):
            raise ValueError(f'Unrecognized official opinion reference: {k}: {url!r}')
    return value


def align_vote(vote, majority, decision):
    if vote is None:
        return 'nonparticipation'
    if vote==7 or vote==8:
        return 'other'
    if majority==2:
        return 'majority'
    if majority==1:
        return 'dissent'
    return 'unknown'


def authored_opinion(writer, justice, raw):
    if writer==justice:
        return 'court_opinion_or_judgment'
    if raw==3:
        return 'co_authored_opinion'
    if raw==2:
        return 'separate_opinion'
    if raw==1:
        return 'none'
    return 'unknown'


def normalize_docket(value):
    if not value:
        return None
    return re.split(r'[,;]',value,maxsplit=1)[0].strip().replace('–','-').replace('—','-')


def docket_search(docket, term):
    if term<2001 or not docket or not RE_DOCKET.fullmatch(docket):
        return None
    return 'https://www.supremecourt.gov/docket/docket.aspx?' + urlencode({'Search':docket})


def cases_index(cases):
    keyed={}
    for row in cases:
        caseid = row['caseId']
        if not RE_CASE_ID.fullmatch(caseid) or caseid in keyed:
            raise ValueError(f'Invalid or duplicated case-centered ID: {caseid}')
        keyed[caseid]=row
    return keyed


def justice_index(justice_rows, cases, known_ids):
    keyed={}
    check = ('term','dateDecision','docketId','voteId','majOpinWriter','issue','issueArea')
    for row in justice_rows:
        cid = row['caseId']
        case = cases.get(cid)
        jid = number(row['justice'])
        if not case or jid not in known_ids:
            raise ValueError(f'Invalid linked justice-centered row: {cid}/{jid}')
        key = cid,jid
        if key in keyed:
            raise ValueError(f'Duplicated case–justice row: {cid}/{jid}')
        # Case-centered is canonical for case facts. The citation releases
        # sometimes carry a different first issue on a justice row for a
        # split-vote case; keep that row's vote but not its issue as a second
        # case or a silently altered Court-opinion attribution.
        if any(row[x]!=case[x] for x in check[:2]):
            raise ValueError(f'Date/term mismatch between citation cohorts: {cid}/{jid}')
        keyed[key]=row
    return keyed


def build_row(case, vote_row, jid, names, op_map):
    code=None
    auth=None
    alignment=None
    directed=[]
    if vote_row:
        code=number(vote_row['vote'])
        auth=number(vote_row['opinion'])
        alignment=number(vote_row['majority'])
        if code not in set(VOTE_CODES)|{None} or auth not in {1,2,3,None} or alignment not in {1,2,None}:
            raise ValueError(f'Unsupported SCDB code: {case["caseId"]}/{jid}')
        for key in ('firstAgreement','secondAgreement'):
            other=number(vote_row[key])
            if other and other not in names:
                raise ValueError(f'Unknown SCDB agreement ID on {case["caseId"]}: {other}')
            if other and other not in directed:
                directed.append(other)

    writer=number(case['majOpinWriter'])
    if writer and writer not in names:
        raise ValueError(f'Unknown court opinion writer on {case["caseId"]}: {writer}')
    if writer==jid and not vote_row:
        raise ValueError(f'Court opinion has no corresponding justice row: {case["caseId"]}/{jid}')

    why=VOTE_CODES.get(code) if code else ('No vote coded' if vote_row else 'No corresponding justice row')
    court_opinion=op_map.get(case['caseId'])
    term=int(case['term'])
    docket=normalize_docket(clean(case['docket']))
    return {
        'caseId':case['caseId'],
        'term':term,
        'decided':date_iso(case['dateDecision']),
        'docket':clean(case['docket']),
        'citation':clean(case['usCite']),
        'case':clean(case['caseName']),
        'issueArea':number(case['issueArea']),
        'issue':number(case['issue']),
        'decisionType':number(case['decisionType']),
        'vote':code,
        'position':align_vote(code,alignment,number(case['decisionType'])),
        'voteReason':why,
        'participationEvidence':'coded_vote' if code else 'row_unmarked' if vote_row else 'not_listed',
        'majorityAuthor':names.get(writer),
        'authorship':authored_opinion(writer,jid,auth),
        'joins':[names[id] for id in directed],
        'unclearVote':str(case.get('voteUnclear'))=='1',
        'source':court_opinion,
        'docketSearch':docket_search(docket,term),
    }


def aggregate(rows):
    a=Counter(r['position'] for r in rows)
    w=Counter(r['authorship'] for r in rows)
    m=a['majority']; d=a['dissent']; n=m+d
    return {
        'decisions':len(rows), 'recordedVotes':sum(r['vote'] is not None for r in rows),
        'participated':sum(r['vote'] is not None and r['vote']!=7 for r in rows),
        'classifiedVotes':n,
        'majority':m, 'dissent':d,'other':a['other'],'nonparticipation':a['nonparticipation'],
        'unknown':a['unknown'],'jurisdictionalDissent':sum(r['vote']==7 for r in rows),
        'equalDivision':sum(r['vote']==8 for r in rows),
        'unlisted':sum(r['participationEvidence']=='not_listed' for r in rows),
        'majorityRate':round(m/n,6) if n else None,'dissentRate':round(d/n,6) if n else None,
        'courtOpinionOrJudgment':w['court_opinion_or_judgment'],
        'separateOpinions':w['separate_opinion'],'coAuthoredOpinions':w['co_authored_opinion'],
        'authoredCases':sum(w[k] for k in ('court_opinion_or_judgment','separate_opinion','co_authored_opinion')),
        'authorshipUnknown':w['unknown'],
        'joinedSeparateOpinionCases':sum(bool(r['joins']) for r in rows),
        'joinEdges':sum(len(r['joins']) for r in rows),
        'officialOpinionLinks':sum(bool(r['source']) for r in rows),
    }


def shards(id, rows, cap=PART_CAP):
    prefix=len(compact({'id':id,'cases':[]}))
    current=[]
    bytes_=prefix
    for r in rows:
        n=len(compact(r)) - 1
        extra=n+(1 if current else 0)
        if bytes_ + extra > cap:
            if not current:
                raise ValueError(f'Single case row exceeds size limit for {id}')
            yield current
            current=[]
            bytes_=prefix
        current.append(r)
        bytes_+=n+(1 if len(current)>1 else 0)
    if current:
        yield current


def produce(source_dir, output, case_zip, justice_zip, official_map=None):
    cases=csv_zip(case_zip, f'{RELEASE}_caseCentered_Citation.csv',SCDB_CASE_SHA256)
    votes=csv_zip(justice_zip, f'{RELEASE}_justiceCentered_Citation.csv',SCDB_JUSTICE_SHA256)
    if len(cases)!=CASE_ROWS or len(votes)!=JUSTICE_ROWS:
        raise ValueError('Unexpected official release row counts')
    casebook=cases_index(cases)
    name_rows=code_table(source_dir/'justice-id.html',3)
    names={k:person_label(values[1]) for k,values in name_rows.items()}
    if len(names)!=118:
        raise ValueError('Unrecognized SCDB Justice IDs')
    names.update({j[0]:j[2] for j in CURRENT})
    for k in ('issue-area','issue','decision-type','the-vote-in-the-case','opinion'):
        if not (source_dir/f'{k}.html').exists():
            raise ValueError(f'Required codebook source missing: {k}')
    issue_areas={k:v[0] for k,v in code_table(source_dir/'issue-area.html',2).items()}
    issues={k:v[0] for k,v in code_table(source_dir/'issue.html',2).items()}
    decisions={k:v[0] for k,v in code_table(source_dir/'decision-type.html',2).items()}
    if len(issue_areas)!=14 or len(issues)<270 or not set(decisions)>={1,2,4,5,6,7} or set(code_table(source_dir/'the-vote-in-the-case.html',2))!=set(VOTE_CODES):
        raise ValueError('Primary codebook shape changed')
    if set(code_table(source_dir/'opinion.html',2))!={1,2,3}:
        raise ValueError('Opinion authorship codes changed')
    voters=justice_index(votes,casebook,names)
    op=opinion_urls(official_map)
    invalid=set(op)-set(casebook)
    if invalid:
        raise ValueError(f'Official opinion map refers to absent SCDB case IDs: {sorted(invalid)[:8]}')
    modern=sorted((r for r in casebook.values() if date_iso(r['dateDecision'])>=SERVING_SINCE),
                  key=lambda r:(date_iso(r['dateDecision']),r['caseId']),reverse=True)
    histories={}
    for jid,id,name,start,role in CURRENT:
        rows=[build_row(r,voters.get((r['caseId'],jid)),jid,names,op) for r in modern if date_iso(r['dateDecision'])>=start]
        expected={r['caseId'] for r in modern if date_iso(r['dateDecision'])>=start}
        if expected!={r['caseId'] for r in rows} or not rows:
            raise ValueError(f'Coverage audit failed for {name}')
        histories[id]=(rows, {
            'id':id,'scdbJusticeId':jid,'name':name,'appointed':start,'role':role,
            'counts':aggregate(rows),'lastCodedDecision':next((r['decided'] for r in rows if r['vote'] is not None),None),
            'historyPath':f'data/scotus-justice-history/{id}.json',
        })
    known_issue={r['issue'] for rows, _ in histories.values() for r in rows if r['issue']}
    if known_issue-set(issues):
        raise ValueError(f'Case codes missing issue labels: {sorted(known_issue-set(issues))}')
    roster=[]
    for id,(rows,profile) in histories.items():
        parts=[]
        for i,chunk in enumerate(shards(id,rows),1):
            path=f'scotus-justice-history/{id}-{i}.json'
            data={'id':id,'cases':chunk}
            if len(compact(data))>PART_CAP:
                raise ValueError(f'Shard size exceeded on {path}')
            save(output/path,data)
            parts.append(f'data/{path}')
        profile['historyParts']=parts
        save(output/f'scotus-justice-history/{id}.json', profile)
        roster.append(profile)
    latest=max(date_iso(r['dateDecision']) for r in casebook.values())
    index={
        'release':RELEASE,'releaseDate':'2026-09-07','lastCodedTerm':2025,'lastDecisionDate':latest,
        'coverage': 'Appointment through October Term 2025; current-term official opinions are a separate record.',
        'method':METHOD,
        'sources':{
            'release':RELEASE_URL,'citation':CITATION,'citeGuide':CITE_URL,'license':LICENSE_URL,
            'oaths':OATH_URL,'codebook':CODEBOOK,'vote':CODEBOOK+'the-vote-in-the-case/',
            'authorship':CODEBOOK+'opinion/','courtOpinionWriter':CODEBOOK+'majority-opinion-writer/',
            'firstAgreement':CODEBOOK+'first-agreement/','secondAgreement':CODEBOOK+'second-agreement/',
            'majorityAlignment':CODEBOOK+'majority-and-minority-voting-by-justice/',
            'caseArchiveSHA256':SCDB_CASE_SHA256,'justiceArchiveSHA256':SCDB_JUSTICE_SHA256,
        },
        'voteCodes':VOTE_CODES,'authorshipCodes':AUTH_CODES,'issueAreas':issue_areas,
        'issues':{k:issues[k] for k in sorted(known_issue)},'decisionTypes':decisions,
        'justices':roster,
    }
    save(output/'scotus-justices-history.json',index)
    return index


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--sources',type=Path,default=ROOT/'source')
    p.add_argument('--output-dir',type=Path,default=ROOT/'data')
    p.add_argument('--case-zip',type=Path)
    p.add_argument('--justice-zip',type=Path)
    p.add_argument('--official-opinion-map',type=Path)
    a=p.parse_args()
    index=produce(a.sources,a.output_dir,a.case_zip or a.sources/'case.zip',a.justice_zip or a.sources/'fresh.download',a.official_opinion_map)
    print(json.dumps({j['id']:{'counts':j['counts'],'parts':len(j['historyParts'])} for j in index['justices']},indent=2))


if __name__=='__main__':
    main()
