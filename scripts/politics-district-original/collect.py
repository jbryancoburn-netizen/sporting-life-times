#!/usr/bin/env python3
"""Bounded, native district publisher evidence; no deployment or GIS on this path."""
from __future__ import annotations
import argparse, concurrent.futures as cf, hashlib, json, os, re, tempfile, unicodedata
from datetime import UTC, datetime, timedelta
from email.utils import parsedate_to_datetime
from html import unescape
from pathlib import Path
from urllib.parse import urljoin,urlsplit,urlunsplit
from urllib.request import Request,build_opener,HTTPRedirectHandler
from xml.etree import ElementTree as ET
from zoneinfo import ZoneInfo
from lxml import html
EXTERNAL=re.compile(r'\b(?:associated press|reuters|bloomberg|cnn newsource|cbs newspath|nbc news|ap staff|ap news|the national desk|gray news staff|gray dc|national desk|the new york times)\b|\(ap\)',re.I)
REJECT_HEAD=re.compile(r'\b(?:sponsored|advertorial|paid content|obituar\w+|horoscope|gift guide|opinion|editorial|letter[s]? to the editor|album review|game recap|first alert forecast)\b',re.I)
SUBJECT=re.compile(r'\b(?:shelters?|overdose|settlement|ambulance|pedestrian|stormwater|donors?|fined|assembly|airports?|annex\w*|public safety|workforce|plann\w*|construction|grant|zoning|traffic|budget|commission|council(?:l?ors?)?|approve[ds]?|ordinance|health|school[s]?|deport\w*|utilities|treatment|election|housing|homele\w*|tax\w*|library|transit|community|traffic|street[s]?|road[s]?|railroad|fire|contract|data cent(?:er|re)\w*|public|permit|development|reserve|clinic|water|park[s]?)\b',re.I)
def norm(v):
 return ' '.join(unescape(str(v or '')).split())
def low(v): return unicodedata.normalize('NFKC',norm(v)).casefold()
def emitter(v): return datetime.fromisoformat(v.replace('Z','+00:00'))
def date(v):
 if not isinstance(v,str): return None
 try:d=emitter(v)
 except (ValueError,TypeError):
  try:d=parsedate_to_datetime(v)
  except (ValueError,TypeError):return None
 return d.astimezone(UTC) if d.utcoffset() is not None else None
def iso(now):return now.astimezone(UTC).isoformat(timespec='seconds').replace('+00:00','Z')
def hostname(u):
 try: return (urlsplit(u).hostname or '').lower().removeprefix('www.')
 except ValueError:return ''

US_STATE_WORDS=set('alabama alaska arizona arkansas california colorado connecticut delaware florida georgia hawaii idaho illinois indiana iowa kansas kentucky louisiana maine maryland massachusetts michigan minnesota mississippi missouri montana nebraska nevada new north ohio oklahoma oregon pennsylvania rhode south tennessee texas utah vermont virginia washington west wisconsin wyoming al ak az ar ca co ct de fl ga hi id il in ia ks ky la me md ma mi mn ms mo mt ne nv nh nj nm ny nc nd oh ok or pa ri sc sd tn tx ut vt va wa wv wi wy'.split())
class DomainRedirect(HTTPRedirectHandler):
    max_repeats=2
    max_redirections=3
    def __init__(self, base):self.host=hostname(base)
    def redirect_request(self,req,fp,code,msg,headers,newurl):
        check_origin(newurl,self.host)
        return super().redirect_request(req,fp,code,msg,headers,newurl)

def check_origin(url,host):
    q=urlsplit(url)
    if q.scheme!='https' or q.port not in (443,None) or q.username or q.password or not host or hostname(url)!=host:
        raise ValueError('URL/redirect is outside configured HTTPS publisher origin')
    return url

def pull(url,origin,timeout=8,lim=2300000):
    req=Request(check_origin(url,hostname(origin)),headers={'User-Agent':'Mozilla/5.0 (CivicLocalWire; source links, not article text)','Accept':'application/rss+xml,application/xml,text/html,*/*'})
    with build_opener(DomainRedirect(origin)).open(req,timeout=timeout) as r:
        check_origin(r.url,hostname(origin))
        data=r.read(lim+1)
        if len(data)>lim:raise ValueError('response over cap')
        return data,r.url
def canonical(source,u):
 try:
  q=urlsplit(urljoin(source['url'],u))
  if q.scheme!='https' or q.port not in (443,None) or q.username or q.password or hostname(q.geturl())!=hostname(source['url']) or not re.fullmatch(source['articlePattern'],q.path): return None
  return urlunsplit((q.scheme,q.netloc,q.path,'',''))
 except ValueError:return None
def qualify(place,title):
 return bool(re.search(r'(?<![\w])'+re.escape(low(place))+r'(?![\w])',low(title)))
def mentions(source,cross,title):
 spots=[]
 for g in cross[source['state']].values():
  spans=re.finditer(r'(?<![\w])'+re.escape(low(g['place']))+r'(?![\w])',low(title))
  spots.extend((m.start(),m.end(),g) for m in spans)
 return [g for i,j,g in spots if not any(a<=i and j<=b and b-a>j-i for a,b,_ in spots)]
def match(source,cross,title):
 m=mentions(source,cross,title)
 if not m:return None,'no_exact_headline_place'
 if any(len(g['districts'])!=1 or not g['entire'] for g in m):return None,'split_or_unresolved_place'
 ids={g['districts'][0] for g in m}
 if len(ids)>1:return None,'multiple_districts_in_headline'
 return sorted(m,key=lambda g:len(g['place']),reverse=True)[0],None
def list_items(src,raw):
 if src['kind']=='section':
  return [(a.get('href'),norm(a.text_content()),None) for a in html.fromstring(raw).xpath('//a[@href]')]
 doc=ET.fromstring(raw)
 if doc.tag.lower().endswith('rss'):
  return [(node.findtext('link'),norm(node.findtext('title')),date(node.findtext('pubDate'))) for node in doc.findall('./channel/item')]
 if doc.tag.lower().endswith('feed'):
  return [(next((a.get('href') for a in node.findall('{*}link') if a.get('rel','alternate')=='alternate'),None),norm(node.findtext('{*}title')),date(node.findtext('{*}published'))) for node in doc.findall('{*}entry')]
 raise ValueError('not RSS or Atom')
# Athletics belongs on its own desk; a visiting team's town does not locate a civic story.
ATHLETIC_HEAD=re.compile(r"\b(?:water polo|basketball|football|volleyball|baseball|softball|soccer|lacrosse|hockey)\b.*\b(?:roundup|team upsets?|win over|victory over|defeats?|scores?)\b",re.I)

def parse_article(source,u,cross,now,listed_title=None):
 h,final=pull(u,source['url'])
 if not canonical(source,final):return None,'untrusted_redirect'
 doc=html.fromstring(h)
 meta={e.get('property') or e.get('name'):e.get('content') for e in doc.xpath('//meta[@content]')}
 c=doc.xpath('//link[@rel="canonical"]/@href')
 target=canonical(source,c[0]) if c else None
 if not target or canonical_key(target)!=canonical_key(final):return None,'canonical_different'
 def ld_articles(v):
  if isinstance(v,dict):
   typ=v.get('@type',[])
   if isinstance(typ,str):typ=[typ]
   if any(t in ('NewsArticle','Article','ReportageNewsArticle','OpinionNewsArticle') for t in typ):yield v
   for x in v.get('@graph',[]):yield from ld_articles(x)
  elif isinstance(v,list):
   for x in v:yield from ld_articles(x)
 rawld=[]
 for raw in doc.xpath('//script[@type="application/ld+json"]/text()'):
  try:rawld.extend(ld_articles(json.loads(raw)))
  except (TypeError,ValueError):pass
 article=rawld[0] if rawld else {}
 if not article and meta.get('og:type')!='article':return None,'not_article'
 if 'OpinionNewsArticle' in str(article.get('@type')):return None,'opinion'
 h1=doc.xpath('//h1[normalize-space()][1]')
 title=norm(h1[0].text_content()) if h1 else norm(article.get('headline'))
 if len(title)<16 or len(title)>220 or REJECT_HEAD.search(title): return None,'unwanted_headline'
 if not SUBJECT.search(title) or ATHLETIC_HEAD.search(title):return None,'not_civic_topic'
 if listed_title and re.search(r'(?:opinion|guest column|editorial|sponsored)',listed_title,re.I):return None,'labelled_nonreporting'
 topic,gap=match(source,cross,title)
 if not topic:return None,gap
 if re.search(r'(?i)\b(?:near|outside|beyond|north(?:west|east)? of|south(?:west|east)? of|east of|west of)\s+'+re.escape(topic['place'])+r'\b',title):return None,'location_near_not_proved_inside'
 published=date(article.get('datePublished')) or date(meta.get('article:published_time')) or date(meta.get('datePublished'))
 if not published:return None,'article_date_missing'
 if not now-timedelta(days=21)<=published<=now:return None,'outside_freshness'
 author=article.get('author',[])
 if not isinstance(author,list):author=[author]
 byline=', '.join(norm(x.get('name')) if isinstance(x,dict) else norm(x) for x in author).strip(' ,')
 if not byline:byline=norm(meta.get('author'))
 if not byline:
  bn=doc.xpath('//*[contains(concat(" ",normalize-space(@class)," ")," byline ") or @rel="author"]')
  byline=norm(bn[0].text_content()) if bn else ''
 if not byline or len(byline)>150:return None,'source_byline_missing'
 if EXTERNAL.search(byline) or (source.get('excludeAuthorPattern') and re.search(source['excludeAuthorPattern'],byline)):return None,'wire_reprint'
 sections=low(' '.join(doc.xpath('//meta[@property="article:section"]/@content | //meta[@name="article:section"]/@content'))+' '+str(article.get('articleSection','')))
 if REJECT_HEAD.search(sections):return None,'nonreporting_section'
 paras=[norm(p.text_content()) for p in doc.xpath(source.get('paragraphXPath','//article//p[normalize-space()]'))[:6]]
 lede=' '.join(paras)[:1700]
 if not lede:return None,'body_unverified'
 brands=source.get('brands') or ([source['brand']] if source.get('brand') else [])
 if brands and not any(re.search(r'\('+re.escape(b)+r'\)',lede[:450],re.I) for b in brands):return None,'affiliate_origin_unverified'
 if EXTERNAL.search(lede[:140]):return None,'wire_reprint'
 # Dateline/lede is corroboration, not standalone place proof. A headline title and a
 # distinct substantive reference to the same subject locality in the published story are required.
 if not qualify(topic['place'],lede):return None,'place_not_in_reporting'
 # Known common US names must be state-qualified in the title/lede or specifically signposted
 # via the publisher station's own dateline. Reject a conflicting state in a direct dateline.
 # Prefer an explicit state name, matching byline alone does not resolve Springfield.
 combined=title+' '+lede[:450]
 sa=source['_state_names']
 pattern=r'(?i)'+re.escape(topic['place'])+r',\s*([A-Za-z.]+(?:\s+[A-Za-z.]+)?)(?=[\s.,:(-])'
 explicit=re.search(pattern,combined)
 def same_state(name):
  name=low(name).strip('.')
  return any(name==x or name.startswith(x+' ') for x in sa)
 has_state=bool(explicit and same_state(explicit.group(1)))
 state_conflict=bool(explicit and not has_state and (
  re.search(r'^'+re.escape(topic['place'])+r',',lede.strip(),re.I) or
  low(explicit.group(1)).strip('.').split()[0] in US_STATE_WORDS))
 if state_conflict:return None,'different_or_unconfirmed_state_name'
 if topic.get('state_required') and not has_state:return None,'ambiguous_generic_name'
 d=topic['districts'][0]
 row=dict(district_id=d,title=title,source=source['name'],url=target,published_at=iso(published),published_local_date=str(published.astimezone(ZoneInfo(topic['timezone'])).date()),collected_at=iso(now),topic='REGIONAL REPORTING',match_reason='verified_district_geography',scope='local',source_kind='publisher',source_url=source['url'],source_id=source['id'],geography=topic['place'],geography_geoid=topic['geoid'],geography_feature_type=topic['featureType'],geography_vintage='120th Congress',geography_proof=topic['sources'],byline=byline)
 return row,None
HERE=Path(__file__).parent
AGE=21
OUTLET_ITEMS=10
STORY_FALLBACKS=4
MAX_ROWS=30
MAX_PER_PUBLISHER=12
DENOMINATOR=435
REQUIRED_PROTECTED={'FL-12','IN-03'}

def canonical_key(u):
 q=urlsplit(u)
 return (hostname(u),q.path.rstrip('/') or '/')

def load_configuration(registry,crosswalk,lock):
 r=json.loads(registry.read_bytes())
 digest=hashlib.sha256(crosswalk.read_bytes()).hexdigest()
 if not re.fullmatch(r'[0-9a-f]{64}',lock.read_text().strip()) or digest!=lock.read_text().strip():
  raise ValueError('Crosswalk SHA-256 differs from its reviewed sidecar')
 c=json.loads(crosswalk.read_bytes())
 if (r.get('schema'),r.get('congress'))!=(1,120) or (c.get('schema'),c.get('congress'),c.get('vintage'))!=(1,120,'TIGER/Line 2026'):
  raise ValueError('Registry/crosswalk schema or district vintage mismatch')
 source_hashes=c.get('source_sha256') or {}
 if not source_hashes or any(not u.startswith('https://www2.census.gov/geo/tiger/TIGER2026/') or not re.fullmatch('[a-f0-9]{64}',h) for u,h in source_hashes.items()):
  raise ValueError('Missing or non-Census geography provenance')
 protected=set(r.get('protected_districts') or ())
 if not REQUIRED_PROTECTED.issubset(protected):raise ValueError('Protected district IDs missing')
 cross={}
 for state,g in c['states'].items():
  if not re.fullmatch('[A-Z]{2}',state) or not g['districts'] or not g['proofs'] or not g['state_names']:raise ValueError(f'Empty/invalid geography: {state}')
  districts=set(g['districts'])
  if any(not re.fullmatch(state+r'-\d{2}',d) for d in districts):raise ValueError(f'Wrong-state district: {state}')
  for label,x in g['proofs'].items():
   typ=x['featureType']; gi=x['geoid']
   if label!=x['place'] or typ not in ('county','place') or not re.fullmatch(g['fips']+r'\d{'+('3' if typ=='county' else '5')+'}',gi):raise ValueError(f'Bad geographic identity: {state}/{label}')
   if not set(x['districts']).issubset(districts) or set(x['districts'])!=set(x['coverageRatios']):raise ValueError(f'Bad district overlap identity: {state}/{label}')
   if x['entire'] and (len(x['districts'])!=1 or abs(next(iter(x['coverageRatios'].values()))-1)>1e-9):raise ValueError(f'False entire geographic proof: {state}/{label}')
   if not x['sources'] or not all(u in source_hashes for u in x['sources']):raise ValueError(f'Unknown geographic proof source: {state}/{label}')
   ZoneInfo(x['timezone'])
  cross[state]=g['proofs']
 seen=set()
 outlets=[]
 for src in r['outlets']:
  if not re.fullmatch(r'[a-z0-9][a-z0-9-]{1,79}',src['id']) or src['id'] in seen:raise ValueError('Duplicated or invalid outlet ID')
  seen.add(src['id'])
  if src['state'] not in cross or src['kind'] not in ('rss','section') or not src['name']:raise ValueError(f"Unrecognized outlet state/kind: {src['id']}")
  re.compile(src['articlePattern'])
  h=hostname(src['url'])
  check_origin(src['url'],h)
  if '.' not in h or h=='google.com' or h.endswith('.google.com'):raise ValueError('Search/invalid publisher not supported')
  fallback=src.get('fallback_endpoints') or []
  if len(fallback)>2 or len(src.get('singletons') or [])>STORY_FALLBACKS:raise ValueError('Unbounded outlet fallback list')
  u_set={src['url']}
  for endpoint in fallback:
   if endpoint['kind'] not in ('rss','section') or endpoint['url'] in u_set:raise ValueError('Invalid/duplicate endpoint')
   check_origin(endpoint['url'],h)
   u_set.add(endpoint['url'])
  if any(canonical(src,u)!=u for u in src.get('singletons',[])):raise ValueError('Exact story fallback is not publisher canonical')
  x=dict(src,_state_names=tuple(map(low,c['states'][src['state']]['state_names'])))
  outlets.append(x)
 return outlets,cross,c,digest,protected

def collect(src,cross,now,protected):
 health={'name':src['name'],'state':src['state'],'url':src['url'],'checked_at':iso(now),'endpoints':[]}
 candidates={}
 for ep in [src,*src.get('fallback_endpoints',[])]:
  endpoint={'url':ep['url'],'kind':ep['kind']}
  try:
   raw,final=pull(ep['url'],src['url'],lim=3000000)
   for u,t,fd in list_items(ep,raw):
    if not u or not SUBJECT.search(t) or REJECT_HEAD.search(t):continue
    link=canonical(src,urljoin(final,u))
    if not link or (fd and not now-timedelta(days=AGE)<=fd<=now):continue
    proof,_=match(src,cross,t)
    if not proof or proof['districts'][0] in protected:continue
    candidates.setdefault(canonical_key(link),(link,t,ep['kind'],ep['url']))
    if len(candidates)>=OUTLET_ITEMS:break
   endpoint.update(status='reachable',eligible=len(candidates))
  except Exception as e:
   endpoint.update(status='unavailable',reason=f'{type(e).__name__}: {e}'[:300])
  health['endpoints'].append(endpoint)
  if candidates:break
 for u in src.get('singletons',[]):
  candidates.setdefault(canonical_key(u),(u,None,'exact article fallback',u))
 rows=[]; rejected={}
 for url,title,via,endpoint in candidates.values():
  try: row,why=parse_article(src,url,cross,now,title)
  except Exception as e:row,why=None,f'{type(e).__name__}: {e}'[:300]
  if row and row['district_id'] not in protected:
   row['via']={'rss':'Original publisher RSS','section':'Original publisher section','exact article fallback':'Verified exact publisher article fallback'}[via]
   row['discovered_from']=endpoint
   rows.append(row)
  else:rejected[url]=why or 'protected_curated_district'
 health.update(status=('reachable' if any(e.get('status')=='reachable' for e in health['endpoints']) else 'unavailable'),
               verified=len(rows),checked_articles=len(candidates),rejected=rejected)
 return rows,health

ADMISSION_FIELDS={'district_id','title','source','url','published_at','published_local_date','collected_at','topic','match_reason','scope',
'source_kind','source_url','source_id','geography','geography_geoid','geography_feature_type','geography_vintage','geography_proof','via','byline','discovered_from'}
SEED_MATCH_FIELDS={'source_id','discovered_from'}
def validate_prior(row,outlets,cross,now,protected,legacy=False):
 # Bootstrap accepts the earlier pilot shape only with explicit --seed. Never copy
 # unknown fields such as screenshots, article bodies, Google links or summaries.
 try:
  row=dict(row)
  if legacy:
   same=[s for s in outlets.values() if row['source']==s['name'] and row['source_url']==s['url'] and canonical(s,row['url'])==row['url']]
   if len(same)!=1:return None
   row['source_id']=same[0]['id']
   row['discovered_from']=same[0]['url']
  if set(row.keys())!=ADMISSION_FIELDS:return None
  src=outlets[row['source_id']];d=row['district_id']
  if d in protected or not d.startswith(src['state']+'-') or row['source']!=src['name'] or row['source_url']!=src['url']:return None
  if (row['source_kind'],row['scope'],row['match_reason'],row['geography_vintage'])!=('publisher','local','verified_district_geography','120th Congress'): return None
  if canonical(src,row['url'])!=row['url']:return None
  check_origin(row['discovered_from'],hostname(src['url']))
  if row['via'] not in {'Original publisher RSS','Original publisher section','Original publisher news section','Verified exact publisher article fallback','Verified original publisher article'}:return None
  proof,reason=match(src,cross,row['title'])
  if reason or not proof or row['topic']!='REGIONAL REPORTING' or not SUBJECT.search(row['title']) or REJECT_HEAD.search(row['title']) or ATHLETIC_HEAD.search(row['title']):return None
  if proof['districts']!=[d] or proof['place']!=row['geography'] or proof['geoid']!=row['geography_geoid'] or proof['featureType']!=row['geography_feature_type']:return None
  if not row['byline'] or EXTERNAL.search(row['byline']):return None
  pub,verified=(date(row.get(k)) for k in ('published_at','collected_at'))
  if not pub or not verified or not now-timedelta(days=AGE)<=pub<=verified<=now:return None
  row['published_local_date']=str(pub.astimezone(ZoneInfo(proof['timezone'])).date())
  row['geography_proof']=proof['sources']
  return row
 except (KeyError,TypeError,ValueError): return None

def title_key(title):
 return re.sub(r'[^\w]+',' ',low(title),flags=re.UNICODE).strip()

def combine(fresh,prior,outlets,cross,now,protected):
 fresh_urls={canonical_key(row['url']) for row in fresh}
 all_by_url={}
 # Retain last fully verified data during a transient source failure (but no expired rows).
 for row in sorted([*prior,*fresh],key=lambda r:(r['collected_at'],r['published_at'])):
  valid=validate_prior(row,outlets,cross,now,protected)
  if valid:
   key=canonical_key(valid['url'])
   old=all_by_url.get(key)
   if old:
    # Preserve public metadata when the same canonical story is simply rechecked.
    # Freshness of the run itself is recorded privately, not as an hourly site commit.
    compare=('title','source','url','published_at','published_local_date','geography','geography_geoid','byline')
    if all(old.get(k)==valid.get(k) for k in compare):
     continue
   all_by_url[key]=valid
 titles=set(); packed={}; outlet_count={}; dedup=0
 def ranking(row):return (row['published_at'],row['collected_at'],row['source_id'],row['url'])
 for r in sorted(all_by_url.values(),key=ranking,reverse=True):
  d=r['district_id'];t=(d,title_key(r['title']));by=(d,hostname(r['url']))
  if t in titles:dedup+=1;continue
  bucket=packed.setdefault(d,[])
  if len(bucket)>=MAX_ROWS or outlet_count.get(by,0)>=MAX_PER_PUBLISHER:continue
  bucket.append(r)
  outlet_count[by]=outlet_count.get(by,0)+1
  titles.add(t)
 all_rows=[r for lst in packed.values() for r in lst]
 counts={'rows':len(all_rows),'districts':len(packed),'publishers':len({hostname(r['url']) for r in all_rows}),
     'reverified':sum(canonical_key(r['url']) in fresh_urls for r in all_rows),
     'retained':sum(canonical_key(r['url']) not in fresh_urls for r in all_rows),
     'title_duplicates':dedup,'districts_with_multiple_publishers':sum(len({hostname(r['url']) for r in rs})>1 for rs in packed.values())}
 return dict(sorted(packed.items())),counts

def load_previous(out,states):
 rows=[]
 for state in sorted(states):
  f=out/f'{state.lower()}.json'
  if not f.exists():continue
  j=json.loads(f.read_bytes())
  if (j.get('schema'),j.get('congress'),j.get('state'),j.get('dataset'))!=(1,120,state,'original-local'):
   raise ValueError(f'Stop instead of overwriting foreign or wrong-vintage snapshot: {f}')
  for district,b in j['districts'].items():
   if not district.startswith(state+'-'):raise ValueError(f'Wrong state in previous snapshot: {f}')
   for row in b['articles']:
    if row.get('district_id')!=district:raise ValueError(f'Wrong district in previous snapshot: {f}')
    rows.append(row)
 return rows

def atomic(path,content):
 path.parent.mkdir(parents=True,exist_ok=True)
 data=json.dumps(content,ensure_ascii=False,separators=(',',':'),sort_keys=True)+'\n'
 if path.exists() and path.read_text(encoding='utf-8')==data:return
 with tempfile.NamedTemporaryFile(mode='w',encoding='utf-8',dir=path.parent,prefix='.'+path.name+'.',delete=False) as f:
  tmp=Path(f.name)
  try:f.write(data)
  except Exception:tmp.unlink(missing_ok=True);raise
 try:os.replace(tmp,path)
 finally:tmp.unlink(missing_ok=True)

def main():
 p=argparse.ArgumentParser(description=__doc__)
 p.add_argument('--registry',type=Path,default=HERE/'registry.json')
 p.add_argument('--crosswalk',type=Path,default=HERE/'crosswalk.json')
 p.add_argument('--crosswalk-sha256',type=Path)
 p.add_argument('--out',type=Path,required=True)
 p.add_argument('--audit',type=Path,required=True)
 p.add_argument('--as-of')
 p.add_argument('--states',nargs='+')
 p.add_argument('--seed',type=Path,help='one-time explicit ingest of the reviewed immutable pilot evidence')
 p.add_argument('--verify-only',action='store_true',help='no publisher requests; revalidate, deduplicate and expire')
 p.add_argument('--workers',type=int,choices=range(1,9),default=6)
 a=p.parse_args()
 now=date(a.as_of) if a.as_of else datetime.now(UTC)
 if not now:raise ValueError('As-of must have a timezone')
 outlets,cross,meta,digest,protected=load_configuration(a.registry,a.crosswalk,a.crosswalk_sha256 or a.crosswalk.with_suffix('.sha256'))
 chosen=set(a.states or cross)
 if not chosen.issubset(cross):raise ValueError(f'No compiled district geographies: {sorted(chosen-set(cross))}')
 outmap={s['id']:s for s in outlets}
 previous=load_previous(a.out,cross)
 if a.seed:
  seed=json.loads(a.seed.read_bytes())
  if seed.get('schema_version')!=1:raise ValueError('Seed evidence schema mismatch')
  for val in seed['districts'].values():
   for row in val['articles']:
    valid=validate_prior(row,outmap,cross,now,protected,legacy=True)
    if valid:previous.append(valid)
 selected=[s for s in outlets if s['state'] in chosen] if not a.verify_only else []
 with cf.ThreadPoolExecutor(max_workers=a.workers) as pool: got=list(pool.map(lambda s:collect(s,cross,now,protected),selected))
 new=[r for rows,h in got for r in rows]
 packed,counts=combine(new,previous,outmap,cross,now,protected)
 for state in sorted(cross):
  blob={'schema':1,'congress':120,'state':state,'vintage':meta['vintage'],'dataset':'original-local',
        'geography_sha256':digest,
        'districts':{d:{'articles':rs} for d,rs in packed.items() if d.startswith(state+'-')}}
  # Validate every shard before writing. A console/log file is not an input story.
  if len(blob['districts'])>len(meta['states'][state]['districts']):raise ValueError(f'Implausible district count {state}')
  atomic(a.out/f'{state.lower()}.json',blob)
 atomic(a.out/'index.json',{'schema':1,'congress':120,'dataset':'original-local','geography_sha256':digest,'states':[s.lower() for s in sorted(cross)]})
 cover={'schema':1,'dataset':'original-local','congress':120,'checked_at':iso(now),
   'geography_sha256':digest,'dataset_denominator':DENOMINATOR,'protected_districts':sorted(protected),
   'registered_states':sorted(cross),'checked_outlets':len(got),'reachable_outlets':sum(h['status']=='reachable' for _,h in got),
   'state_district_denominator':{s:len(v['districts']) for s,v in meta['states'].items()},
   'counts':counts,'by_district':{d:{'verified_rows':len(rs),'publisher_count':len({hostname(r['url']) for r in rs}),'latest_local_date':max(r['published_local_date'] for r in rs)} for d,rs in packed.items()},
   'outlet_checks':{src['id']:h for src,(_,h) in zip(selected,got)}}
 atomic(a.audit,cover)
 print(json.dumps({k:cover[k] for k in ('checked_at','counts','reachable_outlets','checked_outlets','by_district')},indent=2))
if __name__=='__main__':main()
