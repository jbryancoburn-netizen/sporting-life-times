#!/usr/bin/env python3
"""Validate only the public state-shard files and manifest; never calls the network."""
import argparse,json,re
from datetime import datetime,UTC
from pathlib import Path
import collect as c
def verify(folder,registry,crosswalk,now,atlas=None):
 outlets,geo,meta,digest,protected=c.load_configuration(registry,crosswalk,crosswalk.with_suffix('.sha256'))
 outmap={x['id']:x for x in outlets}
 manifest=json.loads((folder/'index.json').read_bytes())
 expected={'schema':1,'congress':120,'dataset':'original-local','geography_sha256':digest,'states':[s.lower() for s in sorted(geo)]}
 if manifest!=expected:raise ValueError('Manifest/crosswalk schema or shard list differs')
 if {f.name for f in folder.glob('*.json')}!={'index.json',*(s+'.json' for s in expected['states'])}:
  raise ValueError('Shards missing, or audit/nondata JSON accidentally bundled')
 ids={d for v in meta['states'].values() for d in v['districts']}
 if atlas:
  valid={r['id'] for r in json.loads(atlas.read_text())['districts']}
  if len(valid)!=435 or not ids.issubset(valid):raise ValueError('District ID conflicts with 435-seat site atlas')
 rows=c.load_previous(folder,geo)
 found=set();titles=set(); hostcounts={};dc={}
 for abbr in sorted(geo):
  f=folder/f'{abbr.lower()}.json'; b=json.loads(f.read_bytes())
  if f.stat().st_size>2_200_000 or b['geography_sha256']!=digest or b['vintage']!=meta['vintage']:
   raise ValueError(f'Shard {abbr} outside cap or discusses wrong geography')
  for d,slot in b['districts'].items():
   if d in protected or d not in ids or not 1<=len(slot['articles'])<=c.MAX_ROWS:
    raise ValueError(f'Invalid town/district articles slot {d}')
 for r in rows:
  d=r['district_id']; hostc=(d,c.hostname(r['url']));key=c.canonical_key(r['url']);tk=(d,c.title_key(r['title']))
  if key in found or tk in titles or not c.validate_prior(r,outmap,geo,now,protected) or r['district_id'] not in ids:
   raise ValueError(f"Nonverifiable or duplicate shard article: {r.get('url')}")
  found.add(key);titles.add(tk);hostcounts[hostc]=hostcounts.get(hostc,0)+1
  if hostcounts[hostc]>c.MAX_PER_PUBLISHER:raise ValueError('Per-outlet public cap exceeded')
  dc[d]=dc.get(d,0)+1
 return {'rows':len(rows),'districts':dc,'states':len(geo),'sha256':digest}
def main():
 p=argparse.ArgumentParser()
 p.add_argument('--out',type=Path,required=True)
 p.add_argument('--registry',type=Path,default=c.HERE/'registry.json')
 p.add_argument('--crosswalk',type=Path,default=c.HERE/'crosswalk.json')
 p.add_argument('--atlas',type=Path)
 p.add_argument('--as-of')
 a=p.parse_args()
 now=c.date(a.as_of) if a.as_of else datetime.now(UTC)
 if not now:raise ValueError('As-of must have a timezone')
 print(json.dumps(verify(a.out,a.registry,a.crosswalk,now,a.atlas),sort_keys=True))
if __name__=='__main__':main()
