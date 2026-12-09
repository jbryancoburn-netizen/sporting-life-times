#!/usr/bin/env python3
"""Normalize the licensed SCDB-derived export for the public reader without dropping rows."""
import argparse
import json
from pathlib import Path

CASE_FIELDS = ('term','decided','docket','citation','case','issueArea','issue','decisionType','majorityAuthor')
VOTE_FIELDS = ('position','vote','participationEvidence','authorship','joins','unclearVote')
CASES_PATH = 'data/scotus-justice-case-catalog.json'

def write(path, obj):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(obj, ensure_ascii=False,separators=(',',':'))+'\n')

def run(history, out):
    index = json.loads((history/'scotus-justices-history.json').read_text())
    by_case = {}
    vote_total = 0
    assert len(index['justices']) == 9
    for j in index['justices']:
        votes = {}
        for path in j['historyParts']:
            src = json.loads((history/Path(path).relative_to('data')).read_text())
            assert src['id']==j['id']
            for c in src['cases']:
                k=c['caseId']
                assert isinstance(k,str) and k not in votes
                current=[c.get(col) for col in CASE_FIELDS]
                assert k not in by_case or by_case[k]==current
                by_case[k]=current
                votes[k]=[c.get(col) for col in VOTE_FIELDS]
        assert len(votes)==j['counts']['decisions']
        vote_total+=len(votes)
        path=Path(j['historyPath']).relative_to('data')
        write(out/path, {'id':j['id'],'schema':'scdb-compact-v1','voteFields':VOTE_FIELDS,'votes':votes})
        j.pop('historyParts')
    index['catalogPath']=CASES_PATH
    index['totalUniqueCases']=len(by_case)
    index['codedJusticeCaseRows']=vote_total
    index['method']['presentation']='Authorship and joinder counts are coded records, not comprehensive. Consult the complete official opinion for the authoritative set of writings.'
    index['sources']['aggregationNotice']='Filtered, normalized and indexed for Political Life and Times; not published by the Supreme Court Database.'
    write(out/'scotus-justices-history.json',index)
    write(out/Path(CASES_PATH).relative_to('data'),{'schema':'scdb-compact-v1','caseFields':CASE_FIELDS,'cases':by_case})
    print(f'{len(by_case):,} unique cases · {vote_total:,} justice-case rows · {len(index["justices"])} justice dossiers')
if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('--history',type=Path,required=True)
    p.add_argument('--out',type=Path,required=True)
    args=p.parse_args()
    run(args.history,args.out)
