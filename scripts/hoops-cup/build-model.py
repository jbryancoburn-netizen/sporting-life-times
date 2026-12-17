"""Build hypothetical Cup inputs from December 2026 public evidence; no live data writes."""
import json,glob,statistics as st,re,unicodedata,collections,pathlib,math
from collections import defaultdict,Counter
def rd(f):return json.loads(pathlib.Path(f).read_text())
def norm(s):
 s=''.join(c for c in unicodedata.normalize('NFKD',str(s).lower()) if not unicodedata.combining(c)).replace('&','and')
 s=re.sub(r'(?:\bst\.?$|\bst\.(?=\s*\())','state',s)
 return re.sub('[^a-z0-9]','',s)
def make(g):
 sex='m' if g=='men' else 'w'; prefix='ncaa'+sex
 d1=rd(f'inputs/{prefix}-2026-27-retro-primary.json'); d2=rd(f'inputs/d2-{g}-2026-27.json'); d3=rd(f'inputs/d3-{g}-2026-27.json'); ev3=rd(f'inputs/d3-{g}-first-party-final-evidence-2026-27.json')
 cross=rd('inputs/d2-cross-division-2026-27.json')[g]
 teams=rd('field.json')['editions'][g]['teams']; lookup={t['id']:t for t in teams}
 alias=defaultdict(set)
 for t in teams:
  for v in (t['name'],t['logo'],t['id'].split(':')[1] if t['div']<3 else ''):
   if v:alias[t['div'],norm(v)].add(t['id'])
 def find(div,*vs):
  ids=set().union(*(alias.get((div,norm(v)),set()) for v in vs if v)); return next(iter(ids)) if len(ids)==1 else None
 maps={1:{str(t['team_id']):find(1,t['team']) for t in d1['rankings']},2:{t['id']:f"2:{t['id']}" for t in d2['teams'] if f"2:{t['id']}" in lookup},3:{t['id']:f"3:{t.get('ncaa_org_id')}" for t in d3['teams'] if f"3:{t.get('ncaa_org_id')}" in lookup}}
 male=rd('inputs/cbb-retro-efficiency-men.json')
 eff=rd(f'inputs/cbb-retro-efficiency-{g}.json')
 by_male={str(v['team_id']):v['team'] for v in male['teams']}
 for esp,cid in male['espn_to_team'].items():
  target=str(eff['espn_to_team'].get(esp,''))
  if not target:continue
  a=find(1,by_male[str(cid)]) if esp!='2443' else find(1,'LSU New Orleans')
  if a:maps[1][target]=a
 if g=='women':
  for item in rd('inputs/wbb-espn.json')['sports'][0]['leagues'][0]['teams']:
   t=item['team']; e=str(t['id']); a=find(1,t.get('location'),t.get('shortDisplayName'))
   if a and not maps[1].get(e):maps[1][e]=a
 assert len(set(v for v in maps[1].values() if v))==len(d1['rankings'])
 di_eff={maps[1].get(str(t['team_id'])):t for t in eff['teams']}
 d2_eff={maps[2].get(t['team_id']):t for t in d2['retro_efficiency']['teams']}
 outside={t['id']:find({'DI':1,'DIII':3}.get(t['division'],0),t['name']) for t in cross['opponents']}
 def resolve_other(t):return find(1,t) or find(2,t)
 samples={}; conflicts=set()
 def add(date,a,b,ap,bp,neutral,source):
  if not (a in lookup and b in lookup and a!=b and isinstance(ap,int) and isinstance(bp,int) and 5<=min(ap,bp)<max(ap,bp)<=200 and '2026-10-29'<=date<='2026-12-16'):return
  k=(date,*sorted([a,b])); signature=(ap,bp) if a<b else (bp,ap)
  if k in conflicts:return
  if k in samples and samples[k][1]!=signature:
   samples.pop(k);conflicts.add(k);return
  if k not in samples:samples[k]=((date,a,b,ap,bp,neutral,source),signature)
 for v in d1['events']:
  add(v['date'][:10],maps[1].get(str(v['away_id'])),maps[1].get(str(v['home_id'])),v['away_score'],v['home_score'],bool(v.get('neutral') or not v.get('site_verified')),'DI verified finals')
 for v in d2['games']:
  if v.get('status')=='final' and v.get('verified') is True and v.get('elo_eligible') is True:
   add(v['date'][:10],maps[2].get(v['away']),maps[2].get(v['home']),v.get('away_score'),v.get('home_score'),bool(v.get('neutral')),'DII verified finals')
 for v in ev3['finals']:
  if v.get('source_url'):
   add(v['date'][:10],f"3:{v['away_org_id']}",f"3:{v['home_org_id']}",v['away_score'],v['home_score'],bool(v.get('neutral')),'DIII school finals')
 for v in d3['games']:
  if v.get('status')=='final' and v.get('source_provider')=='NCAA GraphQL' and v.get('source_url','').startswith('https://www.ncaa.com/game/'):
   def ident(t):return maps[3].get(t) or resolve_other(t)
   a,b=ident(v['away']),ident(v['home'])
   if a and b and (a.startswith('3:') or b.startswith('3:')):add(v['date'][:10],a,b,v.get('away_score'),v.get('home_score'),bool(v.get('neutral')),'NCAA DIII scoreboard')
 for v in cross['games']:
  if v.get('status')=='final' and v.get('exhibition') is False and v.get('official_url'):
   add(v['date'][:10],maps[2].get(v['away']) or outside.get(v['away']),maps[2].get(v['home']) or outside.get(v['home']),v.get('away_score'),v.get('home_score'),bool(v.get('neutral')),'DII cross-division official evidence')
 rows=[v[0] for v in samples.values()]
 same=[v for v in rows if v[1][0]==v[2][0]]; bridge=[v for v in rows if v[1][0]!=v[2][0]]
 def fit(tr):
  mu={i:st.mean((ap+bp)/2 for _,a,b,ap,bp,_,_ in tr if int(a[0])==int(b[0])==i) for i in (1,2,3)}
  o=defaultdict(float);d=defaultdict(float);h=defaultdict(list)
  for _,a,b,ap,bp,n,_ in tr:
   if a[0]!=b[0]:continue
   h[a].append((b,ap+(0 if n else 1.5),bp-(0 if n else 1.5)));h[b].append((a,bp-(0 if n else 1.5),ap+(0 if n else 1.5)))
  for _ in range(18):
   for a,z in h.items():
    u=mu[int(a[0])];o[a]=sum(p-u+d[b] for b,p,_ in z)/(6+len(z));d[a]=sum(u+o[b]-p for b,_,p in z)/(6+len(z))
  return mu,o,d,h
 print(g,Counter((a[0],b[0]) for _,a,b,ap,bp,_,_ in same), {k:sum(bool(v) for v in x.values()) for k,x in maps.items()},flush=True)
 mu,o,de,h=fit(same)
 tr=[r for r in same if r[0]<'2026-12-09']; te=[r for r in same if r[0]>='2026-12-09']
 tm,to,td,th=fit(tr)
 actual=[];base=[]
 for _,a,b,ap,bp,n,_ in te:
  if len(th[a])<2 or len(th[b])<2:continue
  margin=bp-ap-(0 if n else 3); estimate=to[b]+td[b]-to[a]-td[a];actual.append(abs(margin-estimate));base.append(abs(margin))
 adj={};bridge_n={};bridge_sd={}
 for i,j in [(1,2),(1,3),(2,3)]:
  z=[]
  for _,a,b,ap,bp,n,_ in bridge:
   if {int(a[0]),int(b[0])}!={i,j}:continue
   m=ap-bp+(0 if n else 3)-(o[a]+de[a]-o[b]-de[b]);z.append(m if int(a[0])==i else -m)
  k=f'{i}{j}';bridge_n[k]=len(z)
  prior=(j-i)*(13 if g=='men' else 15)
  adj[k]=round(max(0,(sum(max(-20,min(55,v)) for v in z)+8*prior)/(len(z)+8)),2)
  bridge_sd[k]=round(st.pstdev(z),1) if len(z)>2 else None
 roster=defaultdict(dict); roster_games=defaultdict(set); pace=defaultdict(list); shot=defaultdict(list)
 def observe(team,name,points,fga,fta,id):
  if team not in lookup or not name or not isinstance(points,(int,float)) or points<0:return
  rr=roster[team].setdefault(name,[0,0,0]); rr[0]+=points; rr[1]+=1;rr[2]+=max(0, int(fga or 0))+.44*max(0,int(fta or 0))
  roster_games[team].add(id)
 if g=='men':
  for id,players in rd('mbb-current-player-stats.json')['games'].items():
   for v in players:observe(maps[1].get(str(v['team_id'])),v.get('name'),v.get('pts'),v.get('fga'),v.get('fta'),id)
 if g=='women':
  for id,v in rd(f'inputs/cbb-game-impact-{g}.json')['games'].items():
   if not '2026-10-29'<=v.get('day','')<='2026-12-16':continue
   for j,side in enumerate(('home','away')):
    if not v.get('signature'):continue
    a=maps[1].get(str(eff['espn_to_team'].get(str(v['signature'][j]),'')))
    for k in v.get(side,[]):
     if len(k)>=10:observe(a,k[1],k[2],k[9],0,id)
 for f in glob.glob(f'inputs/data_d2-boxscores_{g}_*.json'):
  for id,v in rd(f)['games'].items():
   for side in ('home','away'):
    a=maps[2].get(v.get(side)); s=v.get(side+'_stats') or {}
    if a and s.get('fga') and all(isinstance(s.get(k),(int,float)) for k in ('fga','fta','orb','to')):
     p=s['fga']+.44*s['fta']-s['orb']+s['to']
     if 45<=p<=100:pace[a].append(p)
     if isinstance(s.get('tpa'),(int,float)):shot[a].append(s['tpa']/s['fga'])
    for k in v.get(side+'_players') or []:observe(a,k.get('name'),k.get('points'),k.get('fga'),k.get('fta'),id)
 listed={}
 if g=='women':
  rr=rd('inputs/ncaaw-rosters-2026-27.json')['teams']|rd('inputs/ncaaw-rosters-official-supplement-2026-27.json')['teams']
  listed={maps[1].get(str(k)):len(v.get('players',[])) for k,v in rr.items()}
 out={}
 for a in lookup:
  v=roster.get(a,{}); sample=len(roster_games[a]); pts=sum(q[0] for q in v.values())
  total_opps=sum(q[2] for q in v.values())
  players=[]
  if sample>=3 and pts>=80:
   for n,(p,k,u) in sorted(v.items(),key=lambda x:-x[1][0])[:6]:
    if k>=2 and p>0:players.append([n,round(p/pts,4),round(p/k,1),round(p/u,2) if u>0 else None])
  pp=pace[a]
  ee=di_eff.get(a) or d2_eff.get(a) or {}
  measured=ee.get('possessions_per_game')
  rate=eff.get('league_efficiency') if a[0]=='1' else d2['retro_efficiency'].get('league_rate')
  good=ee.get('adj_o') is not None and ee.get('adj_d') is not None and isinstance(rate,(int,float))
  w=.35*min(1,ee.get('games',0)/7) if good else 0
  off=(1-w)*o[a]+w*.69*(ee.get('adj_o',0)-rate) if good else o[a]
  defense=(1-w)*de[a]+w*.69*(rate-ee.get('adj_d',0)) if good else de[a]
  out[a]={'o':round(off,2),'d':round(defense,2),'n':len(h[a]),'p':round(measured,1) if measured else round((sum(pp)+6*69)/(len(pp)+6),1) if pp else None,'three':round((sum(shot[a])+6*.36)/(len(shot[a])+6),3) if shot[a] else None,'players':players,'box':sample if players else 0,'roster':listed.get(a,0)}
 print(g,dict((d,sum(v['n']>0 for a,v in out.items() if a.startswith(str(d)))) for d in (1,2,3)),len(same),bridge_n,adj,len(te),sum(v['box']>0 for v in out.values()),dict(Counter(x[-1] for x in rows)),flush=True)
 return dict(teams=out,base={k:round(v,2) for k,v in mu.items()},bridge=adj,bridge_n=bridge_n,bridge_sd=bridge_sd,games=len(rows),sources=dict(Counter(r[-1] for r in rows)),holdout=dict(n=len(actual),margin_mae=round(st.mean(actual),2),neutral_mae=round(st.mean(base),2)),join={str(k):sum(v in lookup for v in m.values()) for k,m in maps.items()})
for g in ('men','women'):
 x=make(g); pathlib.Path('model-'+g+'.json').write_text(json.dumps({'as_of':'2026-12-16','edition':g,**x},separators=(',',':'),ensure_ascii=False)+'\n')
