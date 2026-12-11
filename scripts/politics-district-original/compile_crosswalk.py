#!/usr/bin/env python3
"""Run only on a reviewed geography/config refresh, not during collection."""
import argparse, concurrent.futures, hashlib, json, re, shutil, sys, tempfile, time
from pathlib import Path
from urllib.request import Request, urlopen
from osgeo import ogr
ogr.UseExceptions()
HERE=Path(__file__).parent
ROOT='https://www2.census.gov/geo/tiger/TIGER2026/'
E=1e-9

def digest(p):
    with p.open('rb') as f: return hashlib.file_digest(f,'sha256').hexdigest()
def atom(path,text):
    path.parent.mkdir(parents=True,exist_ok=True)
    tmp=path.with_suffix(path.suffix+'.tmp')
    tmp.write_text(text,encoding='utf-8')
    tmp.replace(path)
def cached(cache,key,folder,basename):
    dest=cache/key
    uri=f'{ROOT}{folder}/{basename}'
    if not dest.is_file():
        for i in range(3):
            try:
                with urlopen(Request(uri,headers={'User-Agent':'CivicLocalWire crosswalk compilation'}),timeout=35) as f, dest.with_suffix('.part').open('wb') as out:
                    if f.read(2)!=b'PK': raise ValueError(f'Non-ZIP {uri}')
                    out.write(b'PK')
                    shutil.copyfileobj(f,out)
                dest.with_suffix('.part').replace(dest)
                break
            except Exception:
                if i==2: raise
                time.sleep(1+i)
    return dest,uri,digest(dest)
def open_zip(p):
    z=ogr.Open('/vsizip/'+str(p.resolve()))
    if not z: raise ValueError(f'Cannot read TIGER/Line ZIP {p}')
    return z
def rows_from(p,kind,state):
    z=open_zip(p); f=state['fips']; selected={}
    names={x['name'] for x in state['places']}
    counties=set(state['county_geoids'])
    for row in z.GetLayer(0):
        if row['STATEFP']!=f:continue
        if kind=='place':
            if row['NAME'] not in names:continue
            key=row['NAME']
        elif kind=='county':
            if row['GEOID'] not in counties: continue
            key=row['NAMELSAD']
        else:
            if row['CDSESSN']!='120':raise ValueError(f"Wrong Congress {row['CDSESSN']}")
            if not re.fullmatch(r'\d\d',row['CD120FP']):continue
            key=row['CD120FP']
        if key in selected: raise ValueError(('ambiguous duplicate official label',f,key))
        g=row.GetGeometryRef()
        if not g or not g.IsValid() or g.GetArea()<=0:raise ValueError(('invalid official geometry',f,key))
        selected[key]=(row['GEOID'],g.Clone())
    if kind=='place' and selected.keys()!=names:raise ValueError(('place labels missing',f,names-set(selected)))
    if kind=='county' and {gid for gid,_ in selected.values()}!=counties:raise ValueError(('counties missing',f))
    if kind=='cd' and not selected: raise ValueError(('districts missing',f))
    return selected

def compile_state(item,cache,county):
    abbr,state=item;s=state['fips']
    cd=cached(cache,s+'-cd.zip','CD',f'tl_2026_{s}_cd120.zip')
    place=cached(cache,s+'-place.zip','PLACE',f'tl_2026_{s}_place.zip')
    districts=rows_from(cd[0],'cd',state)
    places=rows_from(place[0],'place',state)
    counties=rows_from(county[0],'county',state)
    cfg={x['name']:x for x in state['places']}
    proofs={}
    for kind,by_name,source in [('place',places,place),('county',counties,county)]:
        for n,(gid,g) in sorted(by_name.items()):
            if n in proofs: raise ValueError(('county and place ambiguous same name',abbr,n))
            area=g.GetArea()
            overlaps={abbr+'-'+i:cdg.Intersection(g).GetArea()/area for i,(_,cdg) in districts.items() if cdg.Intersects(g)}
            overlaps={i:r for i,r in overlaps.items() if r>E}
            entire=False
            if len(overlaps)==1:
                [(winner,ratio)]=overlaps.items()
                entire=abs(ratio-1)<E and g.Difference(districts[winner[3:]][1]).GetArea()/area<E
            proofs[n]={'place':n,'geoid':gid,'featureType':kind,'districts':sorted(overlaps),
                       'entire':entire,'coverageRatios':{i:round(r,12) for i,r in sorted(overlaps.items())},
                       'state_required':bool(cfg.get(n,{}).get('state_required') or n in state.get('ambiguous_names',[])),
                       'timezone':(state.get('timezone_overrides',{}).get(n) or state['timezone']),
                       'sources':[cd[1],source[1]]}
    return abbr,{'fips':s,'state_names':state['state_names'],'districts':[abbr+'-'+i for i in sorted(districts)],
                 'proofs':proofs},{src[1]:src[2] for src in (cd,place,county)}

def main():
    p=argparse.ArgumentParser()
    p.add_argument('--places',type=Path,default=HERE/'places.json')
    p.add_argument('--cache',type=Path,required=True)
    p.add_argument('--out',type=Path,default=HERE/'crosswalk.json')
    a=p.parse_args();spec=json.loads(a.places.read_bytes())
    if (spec.get('schema'),spec.get('vintage'),spec.get('congress'))!=(1,'TIGER/Line 2026',120):
        raise ValueError('Wrong geography format or vintage')
    a.cache.mkdir(parents=True,exist_ok=True)
    county=cached(a.cache,'county.zip','COUNTY','tl_2026_us_county.zip')
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as w:
        states={};hashes={}
        for st,data,h in w.map(lambda item:compile_state(item,a.cache,county),sorted(spec['states'].items())):
            states[st]=data;hashes.update(h)
    record={'schema':1,'congress':120,'vintage':spec['vintage'],'compiled_from_sha256':digest(a.places),
            'source_sha256':dict(sorted(hashes.items())),'states':states}
    atom(a.out,json.dumps(record,ensure_ascii=False,separators=(',',':'),sort_keys=True)+'\n')
    atom(a.out.with_suffix('.sha256'),digest(a.out)+'\n')
    print({s:(len(x['districts']),len(x['proofs']),sum(k['entire'] for k in x['proofs'].values())) for s,x in states.items()})
if __name__=='__main__': main()
