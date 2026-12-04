#!/usr/bin/env python3
"""Extract NCAA-published NABC and WBCA coaches polls without breaking ties."""
import argparse
import datetime as dt
from html.parser import HTMLParser
import json
from pathlib import Path
import re
import urllib.request

MEN = 'https://www.ncaa.com/rankings/basketball-men/d2/nabc-coaches'
WOMEN = 'https://wbca.org/polls-ncaa-division-ii-coaches/'
ALIASES = {
 'men': {'dbu, texas':'dallas-baptist','point loma, calif.':'point-loma-nazarene',
         'colorado school of mines':'colorado-mines'},
 'women': {'embry-riddle':'embry-riddle-aeronautical-university-florida',
           'alabama-huntsville':'university-of-alabama-in-huntsville',
           'california state l.a.':'california-state-university-los-angeles',
           'indiana, pa':'indiana-university-of-pennsylvania',
           'maryville, mo':'maryville-university-of-saint-louis'},
}

def map_schools(gender, rows, ledger):
    if ledger.get('gender')!=gender or ledger.get('division')!='II':
        raise ValueError('Wrong team registry')
    normalize=lambda name: re.sub('[^a-z0-9]','',re.sub(r'\b(university|college|of|the)\b','',name.lower()))
    schools=[t for t in ledger['teams'] if t.get('d2_confirmed') and not t.get('not_eligible_for_dii_elo')]
    for row in rows:
        label=row['school']
        explicit=ALIASES[gender].get(label.lower())
        key=normalize(label.split(',')[0])
        matches=[t['id'] for t in schools if t['id']==explicit] if explicit else [
         t['id'] for t in schools if key and key in (normalize(t['name']),normalize(t.get('slug') or ''))]
        if len(matches)==1:
            row['team_id']=matches[0]


class Tables(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.tables, self.parts = [], []
        self.table = self.row = self.cell = None
    def handle_starttag(self, tag, attrs):
        if tag == 'table':
            self.table = []
        elif tag == 'tr' and self.table is not None:
            self.row = []
        elif tag in ('td','th') and self.row is not None:
            self.cell = []
    def handle_data(self, raw):
        if self.cell is not None:
            self.cell.append(raw)
        self.parts.append(raw)
    def handle_endtag(self, tag):
        if tag in ('td','th') and self.cell is not None:
            self.row.append(' '.join(''.join(self.cell).split()))
            self.cell = None
        elif tag == 'tr' and self.row is not None:
            self.table.append(self.row)
            self.row = None
        elif tag == 'table' and self.table is not None:
            self.tables.append(self.table)
            self.table = None

def poll(source, gender):
    p = Tables()
    p.feed(source)
    text = ' '.join(' '.join(p.parts).split())
    if gender == 'men':
        m = re.search(r'Through Games\s+([A-Z]{3})\.?\s+(\d{1,2}),\s+(20\d\d)', text, re.I)
        if not m: raise ValueError('NCAA poll did not include its through-games date')
        date = dt.datetime.strptime(' '.join(m.groups()), '%b %d %Y').date()
        kind = 'games_through'
    else:
        m = re.search(r'WBCA NCAA Division II\s+Coaches[’\x27]?\s+Poll\s*[—–-]\s*(\d{1,2}/\d{1,2}/20\d\d)',text,re.I)
        if not m: raise ValueError('WBCA poll did not include its publication date')
        date = dt.datetime.strptime(m[1],'%m/%d/%Y').date()
        kind = 'published_on'
    items, picked = [], None
    for table in p.tables:
        if table and len(table[0])>=5 and table[0][0].lower()=='rank' and 'school' in table[0][1].lower():
            picked = table[1:]
            break
    if picked is None:
        raise ValueError('Coaches poll table not found')
    for row in picked:
        if len(row)!=5 or not re.fullmatch(r'(?:T[-= ]*)?\d{1,2}t?',row[0],re.I):
            continue
        rank = int(re.search(r'\d+',row[0])[0])
        if not 1 <= rank <= 25: continue
        if gender == 'men':
            name,record,points,prior = row[1:]
            voted = re.search(r'\s*\((\d+)\)$',name)
            votes = int(voted[1]) if voted else 0
            name = re.sub(r'\s*\(\d+\)$','',name)
        else:
            name,points,prior,vote = row[1:]
            rec = re.fullmatch(r'(.+?)\s*\((\d+[–-]\d+)\)\*?',name)
            if not rec: raise ValueError(f'WBCA school record not found: {row!r}')
            name,record=rec.groups()
            votes = int(vote) if vote.isdecimal() else 0
        items.append({'rank':rank,'school':name,'record':record,'points':int(points),'previous':prior,'first_place_votes':votes})
    if len(items)<25 or len(items)>28 or items[0]['rank']!=1 or len({x['school'] for x in items})!=len(items):
        raise ValueError('Coaches poll field incomplete or unrecognized')
    for i,item in enumerate(items):
        if i and item['rank']!=items[i-1]['rank'] and item['rank']!=i+1:
            raise ValueError('Unexpected ranking sequence')
        if not re.fullmatch(r'\d+[-–]\d+',item['record']): raise ValueError('Unrecognized poll record')
    return {'gender':gender,'division':2,'season':'2026-27','poll':'NABC' if gender=='men' else 'WBCA',
            'source':MEN if gender=='men' else WOMEN,kind:date.isoformat(),'rows':items}

def refresh(gender, html, old=None):
    data = poll(html,gender)
    kind='games_through' if gender=='men' else 'published_on'
    date=dt.date.fromisoformat(data[kind])
    if not (dt.date(2026,10,1)<=date<=dt.date(2027,4,30)): raise ValueError('Wrong season')
    if old and data[kind]<old.get(kind,''): raise ValueError('Source is older than the saved poll')
    return data

def main():
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument('gender',choices=('men','women'))
    ap.add_argument('--html',type=Path)
    ap.add_argument('--out',type=Path, required=True)
    ap.add_argument('--ledger',type=Path, required=True)
    args=ap.parse_args()
    if args.html: html=args.html.read_text()
    else:
        with urllib.request.urlopen(MEN if args.gender=='men' else WOMEN,timeout=25) as f:
            html=f.read().decode('utf-8')
    old=json.loads(args.out.read_text()) if args.out.exists() else None
    data=refresh(args.gender,html,old)
    map_schools(args.gender,data['rows'],json.loads(args.ledger.read_text()))
    tmp=args.out.with_suffix('.tmp')
    tmp.write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n')
    tmp.replace(args.out)

if __name__=='__main__':
    main()
