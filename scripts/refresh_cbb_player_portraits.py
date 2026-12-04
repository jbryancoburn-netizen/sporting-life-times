#!/usr/bin/env python3
"""Audit the current D-I roster corpus; add only provable player-specific images.

Requires Pillow. Default reads/writes relative to the checkout. Output is sharded
by edition/team to avoid loading a national image index on each Team Desk.
"""
import argparse
import concurrent.futures
import hashlib
from html.parser import HTMLParser
from io import BytesIO
import json
from pathlib import Path
import re
import subprocess
import unicodedata
from urllib.parse import urljoin, urlsplit

from PIL import Image

SEASON = '2026-27'
PLACEHOLDER = re.compile(r'placeholder|default[-_ ]|no[-_ ]?(image|photo|headshot)|silhouette|team[-_ ]logo|missing[-_ ]', re.I)
ESPN = 'https://site.api.espn.com/apis/site/v2/sports/basketball/'
VANDERBILT = 'https://vucommodores.com/sports/mbball/roster/'
CUR_YEAR = re.compile(r'2026\s*[–—/-]\s*(?:20)?27')
def normalize(s):
    return re.sub('[^a-z0-9]', '', unicodedata.normalize('NFKD', str(s or '')).lower())
def jersey(s):
    m = re.fullmatch(r'#?\s*(\d{1,2})', str(s or '').strip())
    return int(m[1]) if m else None
def group(rows):
    out = {}
    for row in rows:
        key = normalize(row.get('name') or row.get('displayName'))
        if key:
            out.setdefault(key, []).append(row)
    return out
def permitted(url):
    if not isinstance(url, str) or len(url) > 1500:
        return False
    try:
        u = urlsplit(url)
    except ValueError:
        return False
    return u.scheme == 'https' and bool(u.hostname and '.' in u.hostname and not u.username) and not PLACEHOLDER.search(u.path + '?' + u.query)
def fetch(url, max_bytes=4000000):
    if not permitted(url):
        return b''
    try:
        p = subprocess.run(['curl','-fsSL','--proto','=https','--proto-redir','=https','--max-redirs','3',
                            '--max-time','14','--max-filesize',str(max_bytes),url],
                            capture_output=True,timeout=16)
    except (OSError, subprocess.TimeoutExpired):
        return b''
    return p.stdout if not p.returncode else b''
def fetch_json(url):
    try: return json.loads(fetch(url))
    except ValueError: return {}
def verify_image(url):
    data = fetch(url, 2500000)
    try:
        with Image.open(BytesIO(data)) as im:
            w,h = im.size
            if w < 100 or h < 100 or w > 6000 or h > 6000 or im.format not in ('JPEG','PNG','WEBP','AVIF'):
                return ''
            im.verify()
        return hashlib.sha256(data).hexdigest()
    except (ValueError, OSError, SyntaxError, Image.DecompressionBombError):
        return ''
def espn_source(gender, ident):
    url = f'{ESPN}{gender}s-college-basketball/teams/{ident}/roster?season=2027'
    data = fetch_json(url)
    if str((data.get('team') or {}).get('id')) != ident or (data.get('season') or {}).get('year') not in (2027,'2027'):
        return url,{},False
    rows = [athlete for item in data.get('athletes') or [] for athlete in (item.get('items') if isinstance(item.get('items'),list) else [item])]
    return url,group(rows),bool(rows)
def espn_candidate(player, gender, ident):
    if not player:
        return ''
    url = (player.get('headshot') or {}).get('href','')
    expected = f'https://a.espncdn.com/i/headshots/{gender}s-college-basketball/players/full/{ident}.png'
    return expected if str(ident).isdigit() and url.split('?')[0] == expected else ''
class SchoolHTML(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.in_title=False
        self.in_nuxt=False
        self.title=[]
        self.nuxt=[]
        self.photos=[]
        self.person=None
        self.sidearm=[]
    def handle_starttag(self,tag,attrs):
        a=dict(attrs)
        if tag=='title': self.in_title=True
        if tag=='script' and a.get('id')=='__NUXT_DATA__': self.in_nuxt=True
        if tag=='a':
            self.person = None
            if 'thumbnail-link' in (a.get('data-test-id') or '') and '/roster/' in (a.get('href') or ''):
                label=re.fullmatch(r'(.+?) jersey number (\d{1,2}) full bio',a.get('aria-label') or '',re.I)
                if label:self.person=(label[1],int(label[2]))
        if tag=='source' and self.person and a.get('type')=='image/webp' and a.get('srcset'):
            self.sidearm.append((*self.person,a['srcset'].split()[0]))
        if tag=='img':
            alt=(a.get('alt') or '').strip()
            cls=a.get('class') or ''
            for k in ('data-src','data-lazy','src'):
                url=a.get(k) or ''
                if url and not url.startswith('data:'):
                    self.photos.append((alt, a.get('title') or '', cls, url));break
    def handle_endtag(self,tag):
        if tag=='title':self.in_title=False
        if tag=='a':self.person=None
        if tag=='script':self.in_nuxt=False
    def handle_data(self,data):
        if self.in_title:self.title.append(data)
        if self.in_nuxt:self.nuxt.append(data)
def school_rows(url, text, gender):
    parser=SchoolHTML()
    parser.feed(text)
    title=''.join(parser.title).casefold()
    is_women="women's basketball" in title or 'women’s basketball' in title or 'womens basketball' in title
    is_men=bool(re.search(r"\bmen['’]?s basketball", title)) and not is_women
    if not (is_women if gender=='women' else is_men) or not CUR_YEAR.search(title+' '+urlsplit(url).path):
        return {}
    out={}
    def record(name, img, number=None):
        key=normalize(name)
        if not key or not img: return
        u=urljoin(url,img)
        if permitted(u):out.setdefault(key,[]).append((u,number))
    for alt, label, cls, img in parser.photos:
        if 'roster' not in cls.casefold() and not re.search(r'\b(?:headshot|portrait)\b',alt,re.I):
            continue
        if PLACEHOLDER.search(alt+' '+label): continue
        alt=re.sub(r'^(?:headshot|portrait)(?: of)?\s*[:–-]?\s*|\s+(?:headshot|portrait)$','',alt,flags=re.I)
        record(alt,img)
    for name,number,img in parser.sidearm:
        record(name,img,number)
    try: graph=json.loads(''.join(parser.nuxt))
    except ValueError: return out
    def node(i):
        return graph[i] if type(i) is int and 0<=i<len(graph) else None
    def value(obj,key):
        return node(obj.get(key)) if isinstance(obj,dict) else None
    for row in graph:
        if not isinstance(row,dict) or not {'player','photo','roster_id','relative_url'} <= set(row):continue
        link=value(row,'relative_url')
        if not isinstance(link,str) or not re.search(r'/roster/(?:season/2026-27/)?player/',link):continue
        player=value(row,'player')
        photo=value(row,'photo')
        name=value(player,'full_name')
        label=value(photo,'title') or ''
        if not name or not photo or PLACEHOLDER.search(label):continue
        sizes=value(photo,'srcset') or ''
        url_480=sizes.split(' 480w')[0] if ' 480w' in sizes else ''
        record(name,url_480 or value(photo,'url'),jersey(value(row,'jersey_number')))
    return out
def school_source(gender, ident, url):
    for x in [url] if CUR_YEAR.search(url) else [url,url.rstrip('/')+'/'+SEASON+'/']:
        if not x:continue
        data=fetch(x)
        if not data:continue
        matches=school_rows(x,data.decode('utf-8',errors='replace'),gender)
        if matches:return x,matches,True
    return url,{},False
def official_roster_url(roster):
    source = roster.get('source_url') or roster.get('source') or ''
    if permitted(source) and '/roster' in source and not urlsplit(source).hostname.endswith('espn.com'):
        return source
    roots=set()
    for p in roster.get('players',[]):
        url=p.get('profile_url') or ''
        if permitted(url) and '/roster/' in url:
            roots.add(url.split('/roster/')[0]+'/roster')
    return next(iter(roots)) if len(roots)==1 else ''

def collect(task):
    gender,ident,roster,source=task
    team={'gender':gender,'id':ident,'team':roster.get('team') or roster.get('source_school') or ident,
          'roster':len(roster.get('players',[])), 'ambiguous':[],'present':[],'misses':[],'candidates':{},'espn_checked':False,'school_checked':False}
    unique=group(roster.get('players',[]))
    seen_photos={}
    pending={}
    for key,rows in unique.items():
        if len(rows)!=1:
            team['ambiguous'].extend(p['name'] for p in rows);continue
        p=rows[0]
        img=p.get('headshot_url') or p.get('photo') or ''
        if permitted(img):
            team['present'].append(p['name']);seen_photos[key]=img
        else:pending[key]=p
    if not pending: return team
    es,espn,good=espn_source(gender,ident);team['espn_checked']=good
    for key,p in list(pending.items()):
        e=espn.get(key,[])
        ej=jersey(e[0].get('jersey')) if len(e)==1 else None
        pj=jersey(p.get('number') or p.get('jersey'))
        if len(e)!=1 or (ej is not None and pj is not None and ej!=pj):
            continue
        aid=str(e[0].get('id',''))
        img=espn_candidate(e[0],gender,aid)
        if img:
            if gender=='women' and ej is not None and pj == ej:
                # The existing women's renderer already supplies these exact matches.
                team['present'].append(p['name'])
                del pending[key]
                continue
            team['candidates'][key]={'url':img,'source':es,'kind':'espn_roster','id':aid,'name':p['name']}
            del pending[key]
    if pending and source:
        su, school, good=school_source(gender,ident,source);team['school_checked']=good
        for key,p in list(pending.items()):
            pj=jersey(p.get('number') or p.get('jersey'))
            choices={u for u,j in school.get(key,[]) if pj is None or j is None or j==pj}
            if len(choices)==1:
                e=espn.get(key,[])
                aid=str(e[0].get('id','')) if len(e)==1 and (pj is None or jersey(e[0].get('jersey')) in (None,pj)) else ''
                team['candidates'][key]={'url':choices.pop(),'source':su,'kind':'school_roster','id':aid,'name':p['name']}
                del pending[key]
    team['misses']=[p['name'] for p in pending.values()]
    return team

def run(root,out,workers,only=None):
    data=root/'data'
    def read(name):return json.loads((data/name).read_text())
    men=read('ncaam-2026-27-espn-team-crosswalk.json')['teams']
    official=read('ncaam-2026-27-official-roster-urls.json')
    women=read('ncaaw-rosters-2026-27.json')['teams']
    women={**women,**read('ncaaw-rosters-official-supplement-2026-27.json')['teams']}
    tasks=[]
    for info in men:
        ident=str(info['espn_id'])
        if not ident.isdigit():continue
        p=data/f'mbb-rosters-{SEASON}'/f'{ident}.json'
        roster=json.loads(p.read_text()) if p.exists() else {'team':info['name'],'players':[]}
        src=official_roster_url(roster) or official.get(info['name']) or (VANDERBILT if ident=='238' else '')
        tasks.append(('men',ident,roster,src))
    tasks.extend(('women',ident,t,official_roster_url(t)) for ident,t in women.items() if ident.isdigit())
    if only:tasks=[t for t in tasks if f'{t[0]}:{t[1]}' in only]
    results=[]
    out.mkdir(parents=True,exist_ok=True)
    with concurrent.futures.ThreadPoolExecutor(max_workers=workers) as pool:
        jobs={pool.submit(collect,t):t for t in tasks}
        for i,f in enumerate(concurrent.futures.as_completed(jobs),1):
            try: results.append(f.result())
            except Exception as e:
                g,ident,r,s=jobs[f]
                results.append({'gender':g,'id':ident,'team':r.get('team') or r.get('source_school') or ident,'roster':len(r.get('players',[])),'present':[],'ambiguous':[],'misses':[p['name'] for p in r.get('players',[])],'candidates':{},'espn_checked':False,'school_checked':False,'error':str(e)})
            if i%100==0 or i==len(tasks):print(f'Roster sources {i}/{len(tasks)}',flush=True)
        urls={doc['url'] for t in results for doc in t['candidates'].values()}
        # More than one name assigned to the identical bytes within an edition
        # indicate a shared placeholder or unresolved identity. Keep neither.
        validated={}
        futures={pool.submit(verify_image,url):url for url in sorted(urls)}
        for i,f in enumerate(concurrent.futures.as_completed(futures),1):
            validated[futures[f]]=f.result()
            if i%250==0 or i==len(urls):print(f'Photo checks {i}/{len(urls)}',flush=True)
    aliases={}
    for t in results:
        for key,p in t['candidates'].items():
            digest=validated.get(p['url'])
            if digest:aliases.setdefault((t['gender'],digest),set()).add(key)
    inventory={'season':SEASON,'men':[],'women':[]}
    index={'season':SEASON,'men':[],'women':[]}
    for t in sorted(results,key=lambda t:(t['gender'],int(t['id']))):
        photos={}
        for key,p in sorted(t.pop('candidates').items()):
            digest=validated.get(p['url'])
            if digest and len(aliases[t['gender'],digest])==1:
                photos[key]=p
            else:t['misses'].append(p['name'])
        gender,ident=t['gender'],t['id']
        if photos:
            folder=out/gender;folder.mkdir(exist_ok=True)
            (folder/f'{ident}.json').write_text(json.dumps(photos,ensure_ascii=False,separators=(',',':'))+'\n')
            index[gender].append(ident)
        t['new']=len(photos)
        t['already_listed']=len(t.pop('present'))
        t['misses'].sort()
        inventory[gender].append(t)
    (out/'index.json').write_text(json.dumps(index,separators=(',',':'))+'\n')
    (out/'audit.json').write_text(json.dumps(inventory,ensure_ascii=False,separators=(',',':'))+'\n')
    for g in ('men','women'):
        rows=inventory[g]
        print(g,{'teams':len(rows),'players':sum(x['roster'] for x in rows),'already_listed':sum(x['already_listed'] for x in rows),'new':sum(x['new'] for x in rows),'unresolved':sum(len(x['misses'])+len(x['ambiguous']) for x in rows),'missing_roster':sum(not x['roster'] for x in rows),'sources_espn':sum(x['espn_checked'] for x in rows),'sources_school':sum(x['school_checked'] for x in rows)},flush=True)
if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--root',type=Path,default=Path(__file__).resolve().parents[1])
    p.add_argument('--out',type=Path)
    p.add_argument('--workers',type=int,default=12)
    p.add_argument('--only',action='append',help='Restrict to gender:ESPNID for debugging; use --out outside the repository.')
    a=p.parse_args()
    if a.only and not a.out: p.error('--only requires a separate output directory')
    run(a.root,a.out or a.root/'data'/f'cbb-player-portraits-{SEASON}',a.workers,a.only)
