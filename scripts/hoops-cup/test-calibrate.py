import sys
from pathlib import Path
from copy import deepcopy
import json
from calibrate import curate, model_for, score
root=Path(sys.argv[1] if len(sys.argv)>1 else '.')
def op(p):return json.loads((root/p).read_text())
def fit(models,g,cutoff):
 teams,rows,conflicts,maps,ids=models
 return model_for(g,teams,[r for r in rows if r['date']<cutoff],op,maps,ids,'2026-10-29',cutoff)
cutoff='2026-12-09'
for g,target in [('men',789),('women',798)]:
 models=curate(g,root,op,'2026-10-29','2026-12-16')
 split=fit(models,g,cutoff); poison=deepcopy(models)
 for r in poison[1]:
  if r['date']>=cutoff:
   r['homeScore']+=31;r['awayScore']+=17;r['pace']=98.5
   r['_players']={r['away']:[{'name':'Later-only test sentinel','points':90}]}
 asserted=fit(poison,g,cutoff)
 assert split==asserted, 'Future scores, pace or players contaminated the fit.'
 earlier=fit(models,g,'2026-12-08')
 assert earlier['as_of']<split['as_of']<cutoff and earlier['base']!=split['base']
 train=[r for r in models[1] if r['date']<cutoff];test=[r for r in models[1] if r['date']>=cutoff]
 assert len(test)==target and not (set(r['id'] for r in train)&set(r['id'] for r in test))
 assert all(r['divisionPair']=='22' for r in test if 'pace' in r)
 assert all('ot' not in r for r in test)
 checked=score(g,split,train,test)
 assert all(m['otConfirmedN']==0 and m['observedOvertimeRate'] is None for m in checked.values())
 print(g,'future-score poison test passed, no overlaps, no invented OT')
