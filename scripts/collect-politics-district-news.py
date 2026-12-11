#!/usr/bin/env python3
"""Refresh 435 district news desks using first-party RSS plus targeted discovery.

No article bodies; keep publisher headlines, dates, source links and the exact
district/roster evidence. A general state story or a name mention in the body
is not enough to put an article on a district's desk.
"""
from __future__ import annotations

import concurrent.futures
import datetime as dt
from email.utils import parsedate_to_datetime
import json
import os
from pathlib import Path
import re
from urllib.parse import urlencode, urlsplit
from urllib.request import Request, urlopen
import xml.etree.ElementTree as ET

from politics_district_sources import FEEDS, LOW_SIGNAL, SOURCE_BLOCK, exact_title_members, feed_items, identity_index, member_aliases, scalar, source_scope, textkey

ROOT=Path(__file__).resolve().parent.parent
ATLAS=ROOT/"politics-house-atlas.json"
ROSTER=ROOT/"data/politics-house-media.json"
OUT=ROOT/"data/politics-district-news.json"
BASE="https://news.google.com/rss/search?"
BATCH=int(os.environ.get("DISTRICT_NEWS_BATCH","75"))
MAX_ARTICLES=12
# Pilot vetted first-party coverage. State/national publishers rely on the
# shared registry. Adding a district requires explicit, reviewed geography
# and original outlets, never copying every state headline to every seat.
IN03_LOCAL_FEEDS=(
    ("https://www.wane.com/news/local-news/feed/", "WANE 15", "local", "IN", None),
    ("https://www.21alivenews.com/arc/outboundfeeds/rss/?outputType=xml", "21Alive", "local", "IN", None),
    ("https://www.wboi.org/news.rss", "WBOI", "local", "IN", None),
)
def public_rss(host,category):
    return f"https://{host}/search/?"+urlencode({"f":"rss","t":"article","c":category,"l":50,"s":"start_time","sd":"desc"})

# These are the publishers' advertised public RSS endpoints. Use original
# headlines, timestamps, and links; don't fetch subscription article bodies.
# Name, exact canonical section path, and unambiguous regional anchors.
IN03_NEWSPAPERS={
    public_rss("www.journalgazette.net","local/*"): (
        "The Journal Gazette","/local/",
        r"allen county|fort wayne|new haven high school|east allen county schools|northwest allen county schools",
    ),
    public_rss("www.kpcnews.com","thestar"): (
        "The Star","/thestar/",r"dekalb county|dekalb airport|auburn indiana|garrett indiana",
    ),
    public_rss("www.kpcnews.com","heraldrepublican"): (
        "The Herald Republican","/heraldrepublican/",r"steuben county|angola indiana|city of angola|pokagon state park",
    ),
    public_rss("www.thepostandmail.com","news"): (
        "The Post & Mail","/news/",r"whitley county|churubusco|columbia city indiana|south whitley",
    ),
    public_rss("www.decaturdailydemocrat.com","news"): (
        "Decatur Daily Democrat","/news/",r"adams county|decatur indiana|berne indiana|south adams",
    ),
    public_rss("www.thecr.com","news"): (
        "The Commercial Review","/news/",r"jay county|city of portland indiana",
    ),
}
IN03_LISTINGS=re.compile(r"\b(?:jail bookings|police blotter|church bulletin|legal notice|public notices|daily obituaries)\b",re.I)
IN03_NEWSPAPER_FEEDS=tuple((url,v[0],"local","IN",None) for url,v in IN03_NEWSPAPERS.items())
IN03_LOCAL_URLS={f[0] for f in (*IN03_LOCAL_FEEDS,*IN03_NEWSPAPER_FEEDS)}
IN03_ANCHORS=(
    ("Fort Wayne", r"\bfort wayne\b"),
    ("Northeast Indiana", r"\b(?:northeast|northeastern) indiana\b"),
    ("Indiana city", r"\b(?:angola|auburn|columbia city|decatur|huntington|kendallville|lagrange|new haven|warsaw) indiana\b"),
    ("Indiana county", r"\b(?:adams|allen|blackford|dekalb|huntington|jay|lagrange|noble|steuben|wells|whitley) county indiana\b"),
)
MAX_AGE=dt.timedelta(days=35)
NOW=dt.datetime.now(dt.timezone.utc)
POLITICS=re.compile(r"\b(?:congress(?:ional)?|house|representative|rep\.?|election|campaign|ballot|legislat[a-z]*|district|vote|voting|democrat[a-z]*|republican[a-z]*|politic[a-z]*|primary)\b",re.I)
ORD={1:"st",2:"nd",3:"rd"}

def ordinal(n):
    return str(n)+("th" if n%100 in (11,12,13) else ORD.get(n%10,"th"))

def pull(url):
    req=Request(url,headers={"User-Agent":"Political Life & Times district desk (public source-linked RSS)","Accept":"application/rss+xml, application/xml, text/xml, */*"})
    with urlopen(req,timeout=15) as f:
        raw=f.read(4_000_001)
        if len(raw)>4_000_000: raise ValueError("Feed exceeds bound")
        return raw

def iso(when):
    return when.isoformat(timespec="seconds").replace("+00:00","Z")

def candidate_names(row):
    snapshot=row.get("official_2026_candidate_snapshot") or {}
    return [name for c in snapshot.get("candidates",[]) if (name:=str(c.get("name") or "").strip()) and len(name)>10 and " " in name]

def explicit_district(title,row,state_name):
    district=int(row["district"])
    suffix=ordinal(district)
    label=re.escape(state_name)
    number=f"0?{district}"
    federal=r"(?:congressional|U\.?S\.?\s+House|United States House)"
    phrases=[
        rf"\b{label}(?:'s|’s)?\s+(?:{suffix}|{number})\s+{federal}\s+district\b",
        rf"\b{label}(?:'s|’s)?\s+{federal}\s+district\s+{number}\b",
        rf"\b(?:{suffix}|{number})\s+{federal}\s+district\s+(?:of|in)\s+{label}\b",
        rf"\b{label}(?:'s|’s)?\s+(?:{suffix}|{number})\s+congressional\s+seat\b",
    ]
    if any(re.search(x,title,re.I) for x in phrases):return "named_2026_district"
    if row["at_large"] and re.search(rf"\b{label}(?:'s|’s)?\s+at[- ]large\b",title,re.I) and re.search(federal,title,re.I):
        return "state_at_large_seat"
    return None

def relevance(title,row,state_name,index,include_candidates=True):
    if why:=explicit_district(title,row,state_name):
        return why
    if row["id"] in exact_title_members(title,index):
        return "verified_current_house_member"
    if include_candidates and POLITICS.search(title):
        t=" "+textkey(title)+" "
        if any(" "+textkey(name)+" " in t for name in candidate_names(row)):
            return "verified_2026_ballot_candidate"
    return None

def query_for(row,state_name,member):
    district=int(row["district"])
    terms=[f'"{state_name} {ordinal(district)} congressional district"',f'"{state_name} congressional district {district}"']
    if member and member.get("name"):
        # The Clerk's unambiguous alias handles middle names/initials omitted
        # by a headline, while retaining the source's official identity.
        names=sorted(member_aliases(member),key=lambda s:(len(s),s))
        terms+=['"'+a+'"' for a in names]
    for name in candidate_names(row)[:3]:
        terms.append('"'+name+'"')
    if row["at_large"]:terms.append('"'+state_name+' at-large"')
    q=" OR ".join(dict.fromkeys(terms))+" when:21d"
    return BASE+urlencode({"q":q,"hl":"en-US","gl":"US","ceid":"US:en"})

def item(title,publisher,url,when,district,why,source_kind,scope,source_url):
    return {"title":title,"source":publisher,"url":url,"published_at":iso(when),
            "topic":"CANDIDATE & GOVERNMENT" if why=="verified_2026_ballot_candidate" else "HOUSE & DISTRICT",
            "district_id":district,"match_reason":why,"source_kind":source_kind,
            "scope":scope,"source_url":source_url,
            "via":"Original publisher RSS" if source_kind=="publisher" else "Google News RSS / original publisher attributed"}

def current(when):
    return NOW-MAX_AGE <= when <= NOW+dt.timedelta(hours=2)

def search(row,state_name,index,member,get=pull):
    url=query_for(row,state_name,member)
    found=[]
    try:
        rss=ET.fromstring(get(url))
        if rss.find("channel") is None: raise ValueError("Missing RSS channel")
        for node in rss.findall("./channel/item"):
            source=node.find("source")
            publisher=scalar(source.text if source is not None else "")
            raw_title=scalar(node.findtext("title"))
            suffix=" - "+publisher
            title=raw_title[:-len(suffix)] if raw_title.lower().endswith(suffix.lower()) else raw_title
            try:
                when=parsedate_to_datetime(node.findtext("pubDate"))
                link=scalar(node.findtext("link"))
                u=urlsplit(link)
                if when.tzinfo is None or not current(when) or u.scheme!="https" or not u.hostname or u.username or u.password:continue
            except (TypeError,ValueError,OverflowError):
                continue
            if not publisher or publisher.casefold() in SOURCE_BLOCK or LOW_SIGNAL.search(title) or not 16<=len(title)<=230:
                continue
            if why:=relevance(title,row,state_name,index):
                found.append(item(title,publisher,link,when,row["id"],why,"discovery",source_scope(publisher),url))
        return row["id"],found,None
    except (ET.ParseError,TimeoutError,OSError,ValueError) as err:
        return row["id"],[],type(err).__name__

def district_geography(entry, row, scope, feed):
    if row["id"]!="IN-03" or scope not in {"local","state","national"}:
        return None
    if scope=="local" and feed not in IN03_LOCAL_URLS:
        return None
    # For national stories, only a geographic identifier in the headline
    # qualifies; a publisher location/dateline is not a local connection.
    # Locally vetted publishers can also match their own article description.
    title=textkey(entry["title"])
    candidates=[title]
    if scope!="national":
        candidates.append(textkey((entry.get("metadata") or "")[:420]))
    paper=IN03_NEWSPAPERS.get(feed)
    if paper and not urlsplit(entry.get("url") or "").path.startswith(paper[1]):
        return None
    for candidate in candidates:
        if paper and (hit:=re.search(r"\b(?:"+paper[2]+r")\b",candidate)):
            name=hit.group(0).title()
            return name.replace("Dekalb","DeKalb")
        for label,pattern in IN03_ANCHORS:
            if match:=re.search(pattern,candidate):
                return label if label in ("Fort Wayne","Northeast Indiana") else match.group(0).title()
    return None


def collect_original(rows,states,index,get=pull):
    def one(spec):
        feed,publisher,scope,state,_=spec
        try:
            return feed,publisher,scope,state,feed_items(get(feed),feed),None
        except (ET.ParseError,TimeoutError,OSError,ValueError) as err:
            return feed,publisher,scope,state,[],type(err).__name__
    articles={};health={};available={}
    with concurrent.futures.ThreadPoolExecutor(max_workers=5) as pool:
        for feed,publisher,scope,state,entries,error in pool.map(one,(*FEEDS,*IN03_LOCAL_FEEDS,*IN03_NEWSPAPER_FEEDS)):
            health[feed]={"name":publisher,"scope":scope,"state":state,"status":error or "reachable"}
            if error:continue
            checked=iso(NOW)
            health[feed]["checked_at"]=checked
            available[state]=available.get(state,0)+1
            for r in entries:
                if not current(r["published_at"]):continue
                # KPC shares headlines across publication feeds; attribute a
                # story to the original publication path, never the syndicator.
                if feed in IN03_NEWSPAPERS and (IN03_LISTINGS.search(r["title"])
                        or not urlsplit(r["url"]).path.startswith(IN03_NEWSPAPERS[feed][1])):
                    continue
                matches=exact_title_members(r["title"],index,state)
                for row in rows:
                    if state and row["state"]!=state:continue
                    why=explicit_district(r["title"],row,states[row["state"]])
                    if not why and row["id"] in matches:why="verified_current_house_member"
                    place=None if why else district_geography(r,row,scope,feed)
                    if place:
                        why="verified_district_geography"
                    if why:
                        record=item(r["title"],publisher,r["url"],r["published_at"],row["id"],why,"publisher",scope,feed)
                        if place:
                            record.update(geography=place, topic="REGIONAL REPORTING")
                        if feed in IN03_NEWSPAPERS:
                            record["medium"]="newspaper"
                        articles.setdefault(row["id"],[]).append(record)
    return articles,health,available

def combine(incoming,old,*,balance_scopes=False):
    # Prefer the publisher's URL to a discovery redirect for a duplicate,
    # retain dates and metadata from the selected source, never overwrite other districts.
    seen={}
    for row in incoming+old:
        try:
            when=dt.datetime.fromisoformat(row["published_at"].replace("Z","+00:00"))
            if not current(when) or row["source"].casefold() in SOURCE_BLOCK or LOW_SIGNAL.search(row["title"]):continue
        except (AttributeError,TypeError,ValueError,KeyError):
            continue
        k=textkey(row["title"])
        if not k:continue
        r={**row,"scope":row.get("scope") or source_scope(row["source"]),"source_kind":row.get("source_kind") or ("discovery" if "news.google.com/" in row["url"] else "publisher")}
        incumbent=seen.get(k)
        if not incumbent or (r["source_kind"]=="publisher",r["published_at"])>(incumbent["source_kind"]=="publisher",incumbent["published_at"]):
            seen[k]=r
    ranked=sorted(seen.values(),key=lambda r:(r["published_at"],r["source_kind"]=="publisher",r["title"]),reverse=True)
    urls=set()
    unique=[]
    for r in ranked:
        if r["url"] not in urls:
            urls.add(r["url"])
            unique.append(r)
    if balance_scopes:
        # A busy local news day must not erase the separate statewide and
        # national choices. Reserve space only when a source has a match.
        reserved=set()
        papers={}
        for i,r in enumerate(unique):
            if r["scope"]=="local" and r.get("medium")=="newspaper" and r["source_kind"]=="publisher":
                papers.setdefault(r["source"],i)
        # Keep one recent link per local paper when articles qualify. Four
        # slots suffice to balance those papers and the wider news sources.
        lead="The Journal Gazette"
        if lead in papers:
            reserved.add(papers.pop(lead))
        reserved.update(list(papers.values())[:MAX_ARTICLES//3-len(reserved)])
        for scope in ("local","state","national"):
            indices=[i for i,r in enumerate(unique) if r["scope"]==scope and r["source_kind"]=="publisher"]
            available=MAX_ARTICLES//3-(len(reserved) if scope=="local" else 0)
            reserved.update([i for i in indices if i not in reserved][:available])
        for i in range(len(unique)):
            if len(reserved)>=MAX_ARTICLES:
                break
            reserved.add(i)
        return [unique[i] for i in sorted(reserved)]
    return unique[:MAX_ARTICLES]

def build(atlas, roster, obj, batch=BATCH, get=pull):
    rows=atlas["districts"]
    ids={r["id"] for r in rows}
    if len(rows)!=435 or len(ids)!=435:raise ValueError("Expected exactly 435 unique voting districts")
    if set(roster)!=ids:raise ValueError("Clerk roster does not cover all districts")
    if not 0<=batch<=125:raise ValueError("Batch must be 0..125")
    states={s["code"]:s["name"] for s in atlas["states"]}
    index,_=identity_index(roster)
    cursor=int(obj.get("next_index",0))%435
    window=[rows[(cursor+i)%435] for i in range(batch)]
    ledger=obj.setdefault("districts",{})
    if set(ledger)-ids:raise ValueError("Unexpected district in existing news ledger")
    direct,health,available=collect_original(rows,states,index,get)
    ok=0;failures=[];discovered={}
    if window:
        print("District queue:",window[0]["id"],"to",window[-1]["id"],flush=True)
        with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
            tasks=[pool.submit(search,row,states[row["state"]],index,(roster[row["id"]].get("member") or {}),get) for row in window]
            for future in concurrent.futures.as_completed(tasks):
                did,latest,err=future.result()
                entry=ledger.setdefault(did,{})
                entry["news_attempted_at"]=iso(NOW)
                if err:
                    failures.append([did,err])
                    entry["last_attempt_error"]=err
                else:
                    ok+=1
                    discovered[did]=latest
                    entry["news_checked_at"]=iso(NOW)
                    entry.pop("last_attempt_error",None)
    for did in sorted(ids):
        entry=ledger.setdefault(did,{})
        sources=available.get(None,0)+available.get(did[:2],0)
        if sources:
            entry.update(publisher_sources_checked_at=iso(NOW),publisher_feeds_checked=sources)
        entry["articles"]=combine(direct.get(did,[])+discovered.get(did,[]),entry.get("articles",[]),balance_scopes=did=="IN-03")
    if batch and cursor+batch>=435:
        # A traversal is not a guarantee that every request worked.
        obj["last_completed_cycle"]=iso(NOW)
    obj.update(schema_version=1,next_index=(cursor+batch)%435,updated_at=iso(NOW),district_count=435,
               districts_checked_this_batch=ok,districts_with_articles=sum(bool(x["articles"]) for x in ledger.values()),
               districts_checked_total=sum(bool(x.get("news_checked_at")) for x in ledger.values()),
               last_error_count=len(failures),last_errors=sorted(failures)[:20],publisher_feed_health=health,
               source_method="Direct publisher RSS and district/name-matched public discovery; dates and links reflect source metadata.")
    return obj

def main():
    atlas=json.loads(ATLAS.read_text(encoding="utf-8"))
    roster=json.loads(ROSTER.read_text(encoding="utf-8"))["districts"]
    obj=json.loads(OUT.read_text(encoding="utf-8")) if OUT.exists() else {"districts":{}}
    build(atlas,roster,obj)
    OUT.parent.mkdir(parents=True,exist_ok=True)
    temp=OUT.with_suffix(".json.tmp")
    temp.write_text(json.dumps(obj,ensure_ascii=False,separators=(",",":"),sort_keys=True)+"\n",encoding="utf-8")
    temp.replace(OUT)
    print("Verified district searches",obj["districts_checked_this_batch"],"/",BATCH,
          "retained coverage",obj["districts_with_articles"],"of 435 districts",
          "publisher feeds",sum(x["status"]=="reachable" for x in obj["publisher_feed_health"].values()),
          "search errors",obj["last_error_count"],flush=True)

if __name__=="__main__":main()
