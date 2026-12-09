#!/usr/bin/env python3
"""Merge case reading sidecars, preserving direct official documents and source labels."""
import argparse
from collections import Counter
import json
from pathlib import Path
from urllib.parse import urlparse

KINDS={'lower-court','reporting','analysis','scholarship'}
def merge(inputs, index, out):
    valid={c['id'] for c in json.loads(index.read_text())['cases']}
    merits={c['id'] for c in json.loads(index.read_text())['cases'] if c['kind']=='merits'}
    table={}
    for src in inputs:
        for docket, entries in json.loads(src.read_text())['cases'].items():
            assert docket in valid,docket
            dest=table.setdefault(docket,{})
            for row in entries:
                link=urlparse(row['url'])
                assert link.scheme=='https' and link.hostname and not link.username,(src,row)
                assert row['kind'] in KINDS and row['title'] and row['source'],(src,row)
                dest.setdefault(row['url'],row)
    nice={k:sorted(v.values(),key=lambda x:(x['kind']!='lower-court',x['kind'],x.get('date',''),x['title']))
          for k,v in sorted(table.items())}
    lower={k for k,v in nice.items() if any(r['kind']=='lower-court' for r in v)}
    absent=sorted(merits-lower)
    if absent: raise SystemExit('Missing at least one underlying court record: '+', '.join(absent))
    counts=Counter(x['kind'] for v in nice.values() for x in v)
    out.write_text(json.dumps({'cases':nice},ensure_ascii=False,separators=(',',':'))+'\n')
    print(f'All {len(merits)} merits cases have a lower-court record. {sum(counts.values())} source links:',dict(counts))
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--index',type=Path,required=True);p.add_argument('--out',type=Path,required=True)
    p.add_argument('inputs',nargs='+',type=Path);a=p.parse_args();merge(a.inputs,a.index,a.out)
