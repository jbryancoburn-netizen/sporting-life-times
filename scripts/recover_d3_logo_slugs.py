#!/usr/bin/env python3
"""Recover NCAA DIII team logos by exact NCAA.com school-name matching only.

No fuzzy aliases or guessed team colors. Output is an NCAA-org-ID-keyed overlay.
"""
import json, re, urllib.request, unicodedata
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]
DATA=ROOT/'data'
URL='https://www.ncaa.com/json/schools'
def norm(v):
    v=unicodedata.normalize('NFKD',str(v or '')).encode('ascii','ignore').decode().lower()
    return re.sub(r'[^a-z0-9]+',' ',v).strip()

# Only explicitly state-qualified names may use this secondary normalization.
# Never remove geographic qualifiers or treat a bare campus name as equivalent.
STATE_CODES=dict(zip(
    ('alabama alaska arizona arkansas california colorado connecticut delaware florida georgia hawaii idaho illinois indiana iowa kansas kentucky louisiana maine maryland massachusetts michigan minnesota mississippi missouri montana nebraska nevada new_hampshire new_jersey new_mexico new_york north_carolina north_dakota ohio oklahoma oregon pennsylvania rhode_island south_carolina south_dakota tennessee texas utah vermont virginia washington west_virginia wisconsin wyoming').split(),
    'al ak az ar ca co ct de fl ga hi id il in ia ks ky la me md ma mi mn ms mo mt ne nv nh nj nm ny nc nd oh ok or pa ri sc sd tn tx ut vt va wa wv wi wy'.split()))
def qualified_key(value):
    m=re.fullmatch(r'\s*(.*?)\s*\(([^()]+)\)\s*',str(value or ''))
    if not m:return None
    state=norm(m.group(2)).replace(' ','_')
    code=STATE_CODES.get(state,state if state in STATE_CODES.values() else None)
    if not code:return None
    base=re.sub(r'\b(?:college|university)\b','',norm(m.group(1)))
    base=' '.join(base.split())
    return (base,code) if base else None

def collect(node):
    if isinstance(node,list):
        for x in node: yield from collect(x)
    elif isinstance(node,dict):
        if isinstance(node.get('slug'),str) and any(isinstance(node.get(k),str) for k in ('name','school','title','fullName','school_name','long_name')):
            yield node
        for v in node.values():
            if isinstance(v,(list,dict)):yield from collect(v)

def main():
    req=urllib.request.Request(URL,headers={'User-Agent':'Mozilla/5.0 (school identity verification)'})
    with urllib.request.urlopen(req,timeout=30) as resp: schools=json.load(resp)
    by_name={}
    by_qualified={}
    for x in collect(schools):
        for k in ('name','school','title','fullName','school_name','long_name'):
            n=norm(x.get(k))
            slug=str(x.get('slug',''))
            if n and re.fullmatch(r'[a-z0-9-]+',slug):
                by_name.setdefault(n,set()).add(slug)
                key=qualified_key(x.get(k))
                if key:by_qualified.setdefault(key,set()).add(slug)
    if len(by_name)<100:
        raise ValueError('NCAA school list format changed; refusing unverified logo matching')
    teams={}
    for gender in ('men','women'):
        document=json.loads((DATA/f'd3-{gender}-2026-27.json').read_text())
        for t in document['teams']:
            if t.get('d3_confirmed') and isinstance(t.get('ncaa_org_id'),int):
                teams.setdefault(t['ncaa_org_id'],set()).add(t['name'])
    verified,ambiguous={},{}
    for org,names in teams.items():
        matches=set().union(*(by_name.get(norm(name),set()) for name in names))
        if not matches:
            matches=set().union(*(by_qualified.get(qualified_key(name),set()) for name in names))
        if len(matches)==1:
            verified[str(org)]={'slug':next(iter(matches)),'source':URL,'match':'exact_normalized_name'}
        elif len(matches)>1:ambiguous[str(org)]=sorted(matches)
    # Reject any cross-school slug collision; keep both schools unresolved.
    owners={}
    for org,row in verified.items():owners.setdefault(row['slug'],[]).append(org)
    for slug,orgs in owners.items():
        if len(orgs)>1:
            for org in orgs:
                ambiguous[org]=[slug]
                del verified[org]
    assert qualified_key('Anderson University (Indiana)')==qualified_key('Anderson (IN)')
    assert qualified_key('Augustana College (Illinois)')!=qualified_key('Augustana (SD)')
    assert qualified_key('Bethel') is None
    result={'source':URL,'matching':'exact_normalized_school_name_only','unique_programs':len(teams),
            'verified_logo_slugs':len(verified),'unmatched':len(teams)-len(verified),
            'ambiguous':ambiguous,'schools':verified}
    (DATA/'d3-verified-logo-slugs-2026-27.json').write_text(json.dumps(result,indent=2)+'\n')
    print('NCAA DIII logo slugs verified',len(verified),'of',len(teams),'distinct schools; ambiguous',len(ambiguous))

if __name__=='__main__':main()
