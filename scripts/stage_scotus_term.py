#!/usr/bin/env python3
"""Stage official term data while preserving the individually curated D.V.D. links."""
import argparse
import base64
import gzip
import hashlib
import json
from pathlib import Path

ANCHORS = {'26-426','26A406','24A1153'}
def load(path): return json.loads(path.read_text())
def write(path,value):
    path.parent.mkdir(parents=True,exist_ok=True)
    path.write_text(json.dumps(value,ensure_ascii=False,separators=(',',':'))+'\n')
def bundleslot(docket):
    return hashlib.sha256(docket.encode()).digest()[0] % 8
def stage(fetched,out):
    current=load(fetched/'scotus-term-2026.json')
    curated=load(out/'scotus-term-curated-2026.json')
    prior={x['id']:x for x in curated['cases']}
    if (old:=out/'scotus-term-2026.json').exists():
        old_index=load(old)
        # Never silently discard case identifiers already published in this term.
        old_merits={c['id'] for c in old_index['cases'] if c['kind']=='merits'}
        new_merits={c['id'] for c in current['cases'] if c['kind']=='merits'}
        if not old_merits.issubset(new_merits):
            raise ValueError(f'Court snapshot dropped published merits dockets: {sorted(old_merits-new_merits)}')
    facts={x['id']:x for x in current['cases']}
    # Past linked docket kept under its own entry even outside the term's tracked emergency scan.
    facts.setdefault('24A1153',prior['24A1153'])
    if '25-238' in facts:
        facts['25-238']['aliases']=['Viramontes v. Cook County']
    if '25-566' in facts and facts.get('25-238',{}).get('links',{}).get('audio') == facts['25-566'].get('links',{}).get('audio') and facts['25-566'].get('links',{}).get('audio'):
        facts['25-566']['shared_argument_with']='25-238'
    for docket in ANCHORS:
        old_record=prior[docket]
        latest=facts[docket]
        keep={key:old_record[key] for key in ('lower_court_records','argument_time','related') if old_record.get(key)}
        # If the broad index has a new related docket, show it along with the editorial cross-references.
        if 'related' in keep: keep['related']=list(dict.fromkeys(keep['related']+(latest.get('related') or [])))
        latest.update(keep)
        latest['links']={**old_record.get('links',{}),**latest.get('links',{})}
        if not latest.get('lower_court',{}).get('url') and old_record.get('lower_court',{}).get('url'):
            latest['lower_court']['url']=old_record['lower_court']['url']
    gather={slot:{} for slot in range(8)}
    for docket,c in facts.items():
        path=fetched/'scotus-cases'/f'{docket}.json'
        if not path.exists() and docket in ANCHORS: path=out/'scotus-cases'/f'{docket}.json'
        d=load(path)
        if d['id']!=docket or len(d['filings'])!=c['filing_count']:
            raise ValueError(f'Docket did not match index: {docket}')
        if docket in ANCHORS:
            write(out/'scotus-cases'/f'{docket}.json',d)
        else:
            slot=bundleslot(docket)
            c['detail_pack']=f'data/scotus-term-packs/2026-{slot}.json'
            gather[slot][docket]=d
    for slot,cases in gather.items():
        raw=json.dumps({'term':2026,'cases':cases},ensure_ascii=False,separators=(',',':')).encode()
        zipped=gzip.compress(raw,compresslevel=9,mtime=0)
        assert json.loads(gzip.decompress(zipped))['cases'].keys()==cases.keys()
        write(out/'scotus-term-packs'/f'2026-{slot}.json',{'format':'gzip-base64','payload':base64.b64encode(zipped).decode()})
    current['cases']=list(facts.values())
    if old.exists():
        old_index=load(old)
        if {k:v for k,v in current.items() if k!='fetched_at'}=={k:v for k,v in old_index.items() if k!='fetched_at'}:
            current['fetched_at']=old_index['fetched_at']
    write(old,current)
    count=sum(len(v) for v in gather.values())
    print(f'{len(facts)} dockets · {count} bundled case records · 3 preserved standalone dockets')
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--fetched',type=Path,required=True);p.add_argument('--out',type=Path,required=True)
    args=p.parse_args();stage(args.fetched,args.out)
