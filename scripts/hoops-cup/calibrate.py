#!/usr/bin/env python3
"""Chronological backtest for the Summer Cup scoring inputs (no publishing)."""
from pathlib import Path
from collections import defaultdict, Counter
from hashlib import sha256
import argparse, json, math, statistics as st, re, unicodedata

def norm(s):
 s=''.join(c for c in unicodedata.normalize('NFKD',str(s).lower()) if not unicodedata.combining(c)).replace('&','and')
 s=re.sub(r'(?:\bst\.?$|\bst\.(?=\s*\())','state',s)
 return re.sub('[^a-z0-9]','',s)
def identity_date(a,b,day):
 return day,*sorted((a,b))
def score_order(a,b,ap,bp):
 return (ap,bp) if a<b else (bp,ap)
def dvs(a,b):return ''.join(sorted((a[0],b[0])))
def safe(x):return isinstance(x,(int,float)) and not isinstance(x,bool) and math.isfinite(x)
def clip(v,a,b):return min(b,max(a,v))
def av(xs):
 return round(st.mean(xs),4) if xs else None

def curate(g,root,op,earliest,last):
 sex='m' if g=='men' else 'w'; prefix='ncaa'+sex
 inp='inputs/'
 d1=op(inp+f'{prefix}-2026-27-retro-primary.json')
 d2=op(inp+f'd2-{g}-2026-27.json')
 d3=op(inp+f'd3-{g}-2026-27.json')
 school=op(inp+f'd3-{g}-first-party-final-evidence-2026-27.json')
 cross=op(inp+'d2-cross-division-2026-27.json')[g]
 teams=op('field.json')['editions'][g]['teams']; lookup={t['id']:t for t in teams}
 alias=defaultdict(set)
 for t in teams:
  for v in (t['name'],t['logo'],t['id'].split(':')[1] if t['div']<3 else ''):
   if v:alias[t['div'],norm(v)].add(t['id'])
 def find(div,*vs):
  k=set().union(*(alias.get((div,norm(v)),set()) for v in vs if v))
  return next(iter(k)) if len(k)==1 else None
 maps={1:{str(t['team_id']):find(1,t['team']) for t in d1['rankings']},2:{t['id']:f"2:{t['id']}" for t in d2['teams'] if f"2:{t['id']}" in lookup},3:{t['id']:f"3:{t.get('ncaa_org_id')}" for t in d3['teams'] if f"3:{t.get('ncaa_org_id')}" in lookup}}
 # Only identity fields from these tables are consumed; not their season-level efficiencies.
 male=op(inp+'cbb-retro-efficiency-men.json'); eff=op(inp+f'cbb-retro-efficiency-{g}.json')
 by_male={str(v['team_id']):v['team'] for v in male['teams']}
 for esp,cid in male['espn_to_team'].items():
  target=str(eff['espn_to_team'].get(esp,'')); 
  if not target:continue
  a=find(1,by_male[str(cid)]) if esp!='2443' else find(1,'LSU New Orleans')
  if a:maps[1][target]=a
 if g=='women':
  for item in op(inp+'wbb-espn.json')['sports'][0]['leagues'][0]['teams']:
   t=item['team']; e=str(t['id']); a=find(1,t.get('location'),t.get('shortDisplayName'))
   if a and not maps[1].get(e):maps[1][e]=a
 assert len(set(v for v in maps[1].values() if v))==len(d1['rankings'])
 outside={t['id']:find({'DI':1,'DIII':3}.get(t.get('division'),0),t['name']) for t in cross['opponents']}
 def other(t):return find(1,t) or find(2,t)
 def div3(t):return maps[3].get(t) or other(t)
 rows={}; conflicts=set()
 def add(day,a,b,ap,bp,neutral,source,url=None,rawid=None,site_known=None):
  if not (earliest<=day<=last and a in lookup and b in lookup and a!=b and type(ap) is int and type(bp) is int and 5<=min(ap,bp)<max(ap,bp)<=200):return
  k=identity_date(a,b,day); signature=score_order(a,b,ap,bp)
  if k in conflicts:return
  if k in rows:
   if signature!=rows[k]['sig']:rows.pop(k);conflicts.add(k)
   return
  row={'id':g+':'+':'.join(k),'date':day,'away':a,'home':b,'awayScore':ap,'homeScore':bp,'neutral':bool(neutral),'siteKnown':(not neutral if site_known is None else site_known), 'divisionPair':dvs(a,b),'source':source,'sig':signature}
  if url:row['sourceUrl']=url
  if rawid:row['sourceGameId']=str(rawid)
  rows[k]=row
 for v in d1['events']:
  if v.get('status','final')!='final':continue
  s=v.get('site_verified') is True
  add(v['date'][:10],maps[1].get(str(v['away_id'])),maps[1].get(str(v['home_id'])),v['away_score'],v['home_score'],v.get('neutral') or not s,'DI published finals ledger',rawid=v.get('id'),site_known=s)
 for v in d2['games']:
  if v.get('status')=='final' and v.get('verified') is True and v.get('elo_eligible') is True:
   add(v['date'][:10],maps[2].get(v['away']),maps[2].get(v['home']),v.get('away_score'),v.get('home_score'),v.get('neutral') is not False,'DII source-verified finals',v.get('source_url'),v.get('id'),type(v.get('neutral')) is bool)
 for v in school['finals']:
  if v.get('source_url'):add(v['date'][:10],f"3:{v['away_org_id']}",f"3:{v['home_org_id']}",v['away_score'],v['home_score'],v.get('neutral') is not False,'DIII first-party finals',v['source_url'],v.get('id'),type(v.get('neutral')) is bool)
 for v in d3['games']:
  if v.get('status')=='final' and v.get('source_provider')=='NCAA GraphQL' and (v.get('source_url') or '').startswith('https://www.ncaa.com/game/'):
   a,b=div3(v['away']),div3(v['home'])
   if a and b and (a.startswith('3:') or b.startswith('3:')):
    verified=not v.get('site_review_required') and type(v.get('neutral')) is bool
    add(v['date'][:10],a,b,v['away_score'],v['home_score'],v.get('neutral') or not verified,'DIII NCAA scoreboard',v['source_url'],v.get('id'),verified)
 for v in cross['games']:
  if v.get('status')=='final' and v.get('exhibition') is False and v.get('official_url'):
   add(v['date'][:10],maps[2].get(v['away']) or outside.get(v['away']),maps[2].get(v['home']) or outside.get(v['home']),v['away_score'],v['home_score'],v.get('neutral') is not False,'DII cross-division official evidence',v['official_url'],v.get('id'),type(v.get('neutral')) is bool)
 measured={}
 for f in sorted((root/'inputs').glob(f'data_d2-boxscores_{g}_*.json')):
  obj=op(str(f.relative_to(root)))
  for _,v in obj['games'].items():
   a,b=(maps[2].get(v.get(side)) for side in ('away','home'))
   day=v.get('date'); ap,bp=v.get('away_score'),v.get('home_score')
   if not (a and b and day and type(ap) is int and type(bp) is int and (v.get('official_url') or '').startswith('https://') and v.get('source_type') in ('ncaa','school','conference')):continue
   k=identity_date(a,b,day)
   if k not in rows or rows[k]['sig']!=score_order(a,b,ap,bp):continue
   p=[]; shooter=[]
   for side,pts in [('away',ap),('home',bp)]:
    s=v.get(side+'_stats') or {}
    if s.get('points')!=pts or any(not safe(s.get(x)) or s[x]<0 for x in ('fga','fta','orb','to')):break
    p.append(s['fga']+.44*s['fta']-s['orb']+s['to'])
    shooter.append((s['tpa'],s['fga']) if safe(s.get('tpa')) and s['fga']>0 and 0<=s['tpa']<=s['fga'] else None)
   if len(p)==2 and 45<=min(p)<=max(p)<=110 and abs(p[0]-p[1])<=8:
    pace=round(st.mean(p),2)
    value={'pace':pace,'paceSource':v['official_url'],'_shots':{a:shooter[0],b:shooter[1]},'_players':{a:v.get('away_players') or [],b:v.get('home_players') or []}}
    if k in measured and measured[k]['pace']!=pace:measured[k]['paceConflict']=True
    elif k not in measured: measured[k]=value
 for k,extra in measured.items():
  if not extra.get('paceConflict'): rows[k].update(extra)
 for row in rows.values():row.pop('sig')
 return teams,sorted(rows.values(),key=lambda r:(r['date'],r['id'])),len(conflicts),maps,eff['espn_to_team']

def model_for(g,teams,train,op,maps,espn_map,earliest,cutoff):
 means={}; histories=defaultdict(list); o=defaultdict(float); d=defaultdict(float)
 for div in '123':
  totals=[r['homeScore']+r['awayScore'] for r in train if r['divisionPair']==div*2]
  if not totals:raise ValueError(f'{g}: no pre-cutoff D{div} games')
  means[div]=st.mean(totals)/2
 for r in train:
  a,b,ap,bp=(r[k] for k in ('away','home','awayScore','homeScore'))
  if a[0]!=b[0]:continue
  h=0 if r['neutral'] else 1.5
  histories[a].append((b,ap+h,bp-h));histories[b].append((a,bp-h,ap+h))
 for _ in range(18):
  for a,fixtures in histories.items():
   u=means[a[0]]
   o[a]=sum(p-u+d[b] for b,p,_ in fixtures)/(6+len(fixtures))
   d[a]=sum(u+o[b]-p for b,_,p in fixtures)/(6+len(fixtures))
 prior=(13 if g=='men' else 15)
 bridge={}; bridge_n={}; bridge_sd={}
 for c in ('12','13','23'):
  res=[]
  for r in train:
   if r['divisionPair']!=c:continue
   a,b,ap,bp=(r[k] for k in ('away','home','awayScore','homeScore'))
   m=ap-bp+(0 if r['neutral'] else 3)-(o[a]+d[a]-o[b]-d[b])
   res.append(m if a[0]==c[0] else -m)
  bridge[c]=round(clip((sum(clip(m,-20,55) for m in res)+8*(int(c[1])-int(c[0]))*prior)/(len(res)+8),0,55),4)
  bridge_n[c]=len(res)
  bridge_sd[c]=round(st.pstdev(res),4) if len(res)>2 else None
 pace=defaultdict(list); shots=defaultdict(list); player=defaultdict(dict); player_games=defaultdict(set)
 def observe(a,name,pts,fga,fta,rawid):
  if not a or not name or not safe(pts) or pts<0:return
  r=player[a].setdefault(name,[0,0,0]);r[0]+=pts;r[1]+=1;r[2]+=(max(0,fga) if safe(fga) else 0)+.44*(max(0,fta) if safe(fta) else 0);player_games[a].add(rawid)
 d1=op('inputs/cbb-game-impact-'+g+'.json')['games']
 train_by_id={r.get('sourceGameId','').removeprefix('espn:'):r for r in train if r['divisionPair']=='11'}
 for id,z in d1.items():
  day=z.get('day','')
  assert isinstance(day,str)
  if not earliest<=day<cutoff or not z.get('signature') or str(id) not in train_by_id:continue
  game=train_by_id[str(id)]; sig=z['signature']
  if len(sig)!=4 or day!=game['date'] or sig[2:]!=[game['homeScore'],game['awayScore']]:continue
  for j,side in enumerate(('home','away')):
   a=maps[1].get(str(espn_map.get(str(sig[j]),'')))
   if game[side]!=a:continue
   for row in z.get(side,[]):
    if len(row)>=11:observe(a,row[1],row[2],row[9],row[10],id)
 for r in train:
  if 'pace' not in r:continue
  for a in (r['away'],r['home']):
   z=r.get('_shots',{}).get(a)
   if z:shots[a].append(z)
   pace[a].append(r['pace'])
   for p in r.get('_players',{}).get(a,[]):observe(a,p.get('name'),p.get('points'),p.get('fga'),p.get('fta'),r['id'])
 profiles={}
 for t in teams:
  a=t['id']; roster=player[a]; pts=sum(v[0] for v in roster.values()); sample=len(player_games[a]); p=pace[a]
  players=[]
  if sample>=3 and pts>=80:
   players=[[n,round(q/pts,5),round(q/k,3),round(q/u,4) if u else None] for n,(q,k,u) in sorted(roster.items(),key=lambda x:-x[1][0])[:6] if q>0 and k>=2]
  p3=shots[a]; prior_attempts=200
  profiles[a]={'o':round(o[a],4),'d':round(d[a],4),'n':len(histories[a]),'p':round((sum(p)+6*69)/(len(p)+6),4) if p else None,
  'three':round((sum(row[0] for row in p3)+prior_attempts*.36)/(sum(row[1] for row in p3)+prior_attempts),4) if p3 else None,'players':players,'box':sample if players else 0,'roster':0}
 return {'edition':g,'as_of':max(r['date'] for r in train),'cutoff':cutoff,'base':{k:round(v,4) for k,v in means.items()},'bridge':bridge,'bridge_n':bridge_n,'bridge_sd':bridge_sd,'teams':profiles}

def score(g,model,train,test):
 report={}; prior=(13 if g=='men' else 15)
 for c in ('11','22','33','12','13','23'):
  tr=[r for r in train if r['divisionPair']==c]
  te=[r for r in test if r['divisionPair']==c]
  if not te:
   report[c]={'n':0,'trainingGames':len(tr),'warning':'No verified joined holdout in this cohort.'}
   continue
  rows=[]; totals=[]; pace=[]; ot=[]
  same=c[0]==c[1]
  for r in te:
   a,b,ap,bp=(r[k] for k in ('away','home','awayScore','homeScore'))
   x,y=model['teams'][a],model['teams'][b]
   h=0 if r['neutral'] else 3; sign=1 if b[0]<a[0] else -1
   base=(model['base'][a[0]]+model['base'][b[0]])/2
   bdelta=0 if same else (int(c[1])-int(c[0]))*prior*sign
   bridge=0 if same else model['bridge'][c]*sign
   pa=clip(base+x['o']-y['d']-bridge/2-h/2,36,116)
   pb=clip(base+y['o']-x['d']+bridge/2+h/2,36,116)
   favorite=pb-pa
   actual=bp-ap
   rows.append((actual,favorite,h+bdelta,min(x['n'],y['n'])>=2,r['siteKnown']))
   totals.append((abs(ap+bp-pa-pb),abs(ap+bp-2*base)))
   if 'pace' in r:
    pace.append((abs(r['pace']-((x['p'] or 69)+(y['p'] or 69))/2),abs(r['pace']-69)))
   if 'ot' in r:ot.append(r['ot']>0)
  est=lambda x,which:av([abs(r[0]-r[which]) for r in x])
  favorite=[r for r in rows if abs(r[1])>=.5]
  significant=[r for r in rows if abs(r[1])>=5]
  basefavorite=[r for r in rows if abs(r[2])>=.5]
  warm=[r for r in rows if r[3]]
  report[c]={'n':len(te),'trainingGames':len(tr),'bothTeams2PreCutoffGames':len(warm),
      'crossBridgeTrainingGames':model['bridge_n'].get(c) if not same else None,'sitesKnown':sum(r[4] for r in rows),
      'marginMAE':est(rows,1),'baselineMarginMAE':est(rows,2),'marginMAEWarm':est(warm,1),'baselineMarginMAEWarm':est(warm,2),
      'totalMAE':av([r[0] for r in totals]),'baselineTotalMAE':av([r[1] for r in totals]),'paceN':len(pace),'paceMAE':av([r[0] for r in pace]),'baselinePaceMAE':av([r[1] for r in pace]),
      'upsetEligibleModelN':len(favorite),'upsetRateAgainstModelFavorite':av([int(r[0]*r[1]<0) for r in favorite]),
      'upsetEligibleModel5PointN':len(significant),'upsetRateAgainstModel5PointFavorite':av([int(r[0]*r[1]<0) for r in significant]),
      'upsetEligibleBaselineN':len(basefavorite),'upsetRateAgainstBaselineFavorite':av([int(r[0]*r[2]<0) for r in basefavorite]),
      'otConfirmedN':len(ot),'observedOvertimeRate':av(ot)}
  if not same and len(te)<30:report[c]['warning']='Sparse or schedule-selected crossover sample; do not infer precision or generalize to neutral national pods.'
 return report

def main():
 parser=argparse.ArgumentParser(description=__doc__)
 parser.add_argument('--staged',type=Path,default=Path('.'))
 parser.add_argument('--cutoff',default='2026-12-09',help='held-out date starts at this ISO date; train on days strictly earlier')
 parser.add_argument('--start',default='2026-10-29')
 parser.add_argument('--end',default='2026-12-16')
 parser.add_argument('--output',type=Path,default=Path('holdout.json'))
 parser.add_argument('--summary',type=Path,default=Path('calibration-summary.json'))
 args=parser.parse_args()
 from datetime import date
 if not date.fromisoformat(args.start)<date.fromisoformat(args.cutoff)<=date.fromisoformat(args.end):parser.error('pretraining start must precede cutoff; end must reach cutoff')
 files={}
 def op(path):
  p=args.staged/path
  b=p.read_bytes(); files[path]=sha256(b).hexdigest()
  return json.loads(b)
 doc={'trainStart':args.start,'cutoff':args.cutoff,'observationEnd':args.end,'editions':{}}
 summary={**doc,'editions':{}}
 for g in ('men','women'):
  teams,rows,conflicts,maps,espn_map=curate(g,args.staged,op,args.start,args.end)
  train=[r for r in rows if r['date']<args.cutoff]
  test=[r for r in rows if r['date']>=args.cutoff]
  model=model_for(g,teams,train,op,maps,espn_map,args.start,args.cutoff)
  assert model['as_of']<args.cutoff
  assert all(r['date']>=args.cutoff for r in test)
  doc['editions'][g]={'model':model,'games':[{k:v for k,v in r.items() if not k.startswith('_')} for r in test]}
  summary['editions'][g]={'fitThrough':model['as_of'],'training':len(train),'tests':len(test),'conflictingScoresWithheld':conflicts,
       'trainingNamedProfiles':sum(bool(v['players']) for v in model['teams'].values()),
       'trainingPaceProfiles':sum(v['p'] is not None for v in model['teams'].values()),
       'trainingSources':dict(Counter(r['source'] for r in train)),'testSources':dict(Counter(r['source'] for r in test)),
       'metrics':score(g,model,train,test)}
 doc['sourcesSha256']=files
 args.output.write_text(json.dumps(doc,separators=(',',':'),ensure_ascii=False)+'\n')
 args.summary.write_text(json.dumps(summary,indent=2,ensure_ascii=False)+'\n')
 for g,v in summary['editions'].items():
  print(g, f"trained on {v['training']}, tested {v['tests']}, {v['trainingNamedProfiles']} named profiles, {v['trainingPaceProfiles']} box-pace profiles")
  for c,m in v['metrics'].items(): print(c,m.get('n'),m.get('marginMAE'),m.get('baselineMarginMAE'),m.get('totalMAE'),m.get('baselineTotalMAE'),m.get('paceN'))
if __name__=='__main__':main()
