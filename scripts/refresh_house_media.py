"""Publish only source-linked House appearances. Refresh first-party roster and narrow feeds."""
import argparse
from concurrent.futures import ThreadPoolExecutor
import datetime as dt
from email.utils import parsedate_to_datetime
import hashlib
import html
from html.parser import HTMLParser
import json
from pathlib import Path
import re
import unicodedata
from urllib.parse import urljoin, urlsplit
from urllib.request import Request, urlopen
import xml.etree.ElementTree as ET
from zoneinfo import ZoneInfo

from politics_district_sources import FEEDS, ISO_DATE_LEAD, feed_items, identity_index, textkey

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "data/politics-house-media.json"
ATLAS = ROOT / "politics-house-atlas.json"
CLERK = "https://clerk.house.gov/xml/lists/MemberData.xml"
PBS = "https://www.pbs.org/newshour/feeds/rss/politics"
ABC = "https://abcnews.com/ThisWeek"
ABC_PRESS = "https://www.detpress.com/abcnews/shows/thisweekwithgeorgestephanopoulos/press-releases/"
ET_ZONE = ZoneInfo("America/New_York")
DIST = re.compile(r"[A-Z]{2}-\d{2}\Z")
BIO = re.compile(r"[A-Z]\d{6}\Z")
DAY = re.compile(r"20\d\d-\d\d-\d\d\Z")
BOOKING_DAY = re.compile(r"(?:airing|airs|will air|to air)\s+(?:on\s+)?(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday),?\s+([A-Za-z]+ \d{1,2},\s*20\d{2})",re.I)
ROLE = r"(?:(?:U\.S\.\s*)?(?:Rep\.|Representative|Congressm[ae]n|Congresswoman))"
TODAY = dt.datetime.now(ET_ZONE).date()

def safe_url(url):
    if not isinstance(url,str) or re.search(r"[\s<>]",url):
        return False
    p=urlsplit(url)
    return p.scheme=="https" and bool(p.hostname) and not p.username and not p.password

def remote(url):
    request=Request(url,headers={"User-Agent":"Political Life and Times media desk (public sources)","Accept":"*/*"})
    with urlopen(request,timeout=12) as response:
        data=response.read(5_000_001)
        if len(data)>5_000_000:
            raise ValueError("response exceeded source limit")
        return data

def load_atlas(path=ATLAS):
    ids={r["id"] for r in json.loads(path.read_text())["districts"]}
    if len(ids)!=435 or not all(DIST.fullmatch(x) for x in ids):
        raise ValueError("Expected all 435 voting districts")
    return ids

def clerk_roster(xml, ids):
    dom=ET.fromstring(xml)
    vintage=dt.datetime.strptime(dom.attrib["publish-date"],"%B %d, %Y").date()
    rows={}
    known_people=set()
    for row in dom.findall("members/member"):
        raw=row.findtext("statedistrict") or ""
        key=raw[:2]+"-"+raw[2:]
        if key not in ids:
            continue
        name=(" ".join((row.findtext("member-info/official-name") or "").split()))
        bio=(row.findtext("member-info/bioguideID") or "").strip()
        last=(row.findtext("member-info/lastname") or "").strip()
        if key in rows or bool(name)!=bool(bio) or bio and (not BIO.fullmatch(bio) or not last or bio in known_people):
            raise ValueError("Malformed or ambiguous Clerk record: "+key)
        if bio:known_people.add(bio)
        rows[key]={"member":{"name":name,"bioguide":bio,"last":last} if name else None}
    if rows.keys()!=ids:
        raise ValueError("Incomplete Clerk coverage")
    return vintage.isoformat(),dict(sorted(rows.items()))

def scalar(x):
    return " ".join(html.unescape(x or "").split())

def norm(value):
    s=unicodedata.normalize("NFKD",value.casefold())
    return re.sub(r"[^a-z0-9]+"," ",s.encode("ascii","ignore").decode()).strip()

def lookup_people(districts):
    names={}
    for district,row in districts.items():
        member=row["member"]
        if not member:continue
        tokens=member["name"].replace(",","").split()
        n=set([norm(member["name"]),norm(tokens[0]+" "+member["last"]),norm(member["last"])])
        for value in n:
            names.setdefault(value,[]).append((district,member))
    return {key:v[0] for key,v in names.items() if len(v)==1}

def record(district,member,status,date,program,outlet,format,scope,url,summary,**extra):
    key="|".join([district,member["bioguide"],status,date,url])
    return {"id":hashlib.sha256(key.encode()).hexdigest()[:20],"district":district,"member_id":member["bioguide"],
           "name":member["name"],"status":status,"date":date,"program":program,"outlet":outlet,
           "format":format,"scope":scope,"url":url,"summary":summary,**extra}

def pbs_rows(xml, districts, today):
    people=lookup_people(districts)
    for entry in ET.fromstring(xml).findall("./channel/item"):
        title=scalar(entry.findtext("title"))
        url=scalar(entry.findtext("link"))
        description=scalar(entry.findtext("description"))
        if not safe_url(url) or urlsplit(url).hostname!="www.pbs.org" or not urlsplit(url).path.startswith("/newshour/show/"):
            continue
        if re.search(r"\b(?:watch live|floor speech|campaign ad|campaign rally|archiv(?:e|al))\b",title,re.I):
            continue
        # Require a singular House subject in the title and explicit on-air
        # evidence in the broadcaster's description; ordinary mentions fail.
        match=re.match(r"^(?:Democratic |Republican |GOP )?"+ROLE+r"\s+(.+?)\s+(?:on|discusses|explains|talks about)\s+(.+)$",title,re.I)
        if not match or not (who:=people.get(norm(match[1]))):continue
        district,member=who
        surname=re.escape(member["last"])
        direct=bool(re.search(r"\b"+surname+r"\b.{0,65}\b(?:joins|joined|spoke with|speaks with|sat down with)\b",description,re.I)) or bool(re.search(r"\b(?:spoke (?:with|to)|speaks (?:with|to)|interviewed|talks with)\b.{0,55}\b"+surname+r"\b",description,re.I))
        if not direct:continue
        try: day=parsedate_to_datetime(entry.findtext("pubDate")).astimezone(ET_ZONE).date()
        except (TypeError, ValueError):continue
        if not today-dt.timedelta(days=45)<=day<=today:continue
        topic=scalar(match[2]).strip(".")
        if not topic or len(topic.split())>16:continue
        yield record(district,member,"aired",day.isoformat(),"PBS News Hour","PBS News Hour","tv","national",url,
                     "PBS News Hour lists this interview as a discussion of "+topic[:180]+".",
                     date_basis="published",source_kind="pbs_rss")

def radio_rows(xml, spec, districts, today):
    """Only exact named interview participants in first-party program metadata."""
    feed,outlet,scope,state,format=spec
    if format!="radio":return
    full,surnames=identity_index(districts)
    programs={
        "https://www.iowapublicradio.org/podcast/river-to-river/rss.xml":"River to River",
        "https://www.wusf.org/podcast/florida-matters/rss.xml":"Florida Matters Live & Local",
    }
    for r in feed_items(xml,feed):
        day=r["published_at"].astimezone(ET_ZONE).date()
        if not today-dt.timedelta(days=45)<=day<=today:continue
        title=ISO_DATE_LEAD.sub("",r["title"])
        details=r["metadata"]
        # A hosted episode needs on-air evidence, not a news story announcing
        # a visit or merely quoting a member. A state affiliate's rebroadcast
        # isn't a local independent appearance.
        if not (r["has_audio"] or re.search(r"\b(?:interview|transcript|speaks with|spoke with|spoke to|joins us|joined us|tells us)\b",details,re.I)):
            continue
        if scope!="national" and (re.search(r"\b(?:courtesy of NPR|NPR's|from NPR|NPR News)\b",details,re.I) or r["attribution"].upper()=="NPR"):
            continue
        match=re.match(r"^"+ROLE+r"\s+(.+?)(?:,\s*[DRI]-(?:[A-Z][a-z.]+)?,)?\s+(?:on|talks about|discusses|speaks about|joins)\s+.+",title,re.I)
        if not match:continue
        alias=textkey(match[1])
        who=full.get(alias)
        if not who and state:
            people=[x for x in surnames.get(alias,[]) if x[0][:2]==state]
            if len(people)==1:who=people[0]
        if not who:continue
        district,member=who
        if state and district[:2]!=state:continue
        surname=re.escape(member["last"])
        is_guest=(
            bool(re.search(r"\b(?:interviews?|speaks? with|spoke with|spoke to|talks? with|sat down with|speaks? to)\b.{0,90}\b"+surname+r"\b",details,re.I)) or
            bool(re.search(r"\b"+surname+r"\b.{0,65}\b(?:joins us|joined us|joins the show|joined the show|joins|joined|tells us)\b",details,re.I))
        )
        if not is_guest:continue
        program=programs.get(feed)
        if not program and outlet=="NPR":
            if re.search(r"\bMorning Edition\b",details,re.I):program="Morning Edition"
            elif re.search(r"\bAll Things Considered\b",details,re.I):program="All Things Considered"
        yield record(district,member,"aired",day.isoformat(),program or outlet+" interview",outlet,"radio",scope,r["url"],
                     r["title"],date_basis="published",source_kind="broadcaster_rss",source_headline=r["title"])


class HTMLHeadings(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.links=[]
        self.text=[]
        self.active=None
    def handle_starttag(self,tag,attrs):
        attrs=dict(attrs)
        if tag=="a" and attrs.get("href"):self.links.append(attrs["href"])
        if tag in ("h1","h2","p") and self.active is None:self.active=(tag,[])
    def handle_data(self,v):
        if self.active:self.active[1].append(v)
    def handle_endtag(self,tag):
        if self.active and self.active[0]==tag:
            self.text.append((tag,scalar("".join(self.active[1]))))
            self.active=None

def abc_booking_rows(text,url,districts,today):
    parser=HTMLHeadings();parser.feed(text)
    title=next((value for tag,value in parser.text if tag=="h1"),"")
    # This is the network's explicit dated guest-release format. A headline
    # quote, transcript, generic grid or unnamed slot isn't a booking.
    if not re.search(r"\b(?:sunday|saturday)\s+on\b",title,re.I) or not re.search(r"\bthis week\b",title,re.I):
        return
    date_match=next((m for tag,value in parser.text[:28] if tag=="p" and (m:=BOOKING_DAY.search(value))),None)
    if not date_match:return
    try: day=dt.datetime.strptime(date_match[1],"%B %d, %Y").date()
    except ValueError:return
    if not today<=day<=today+dt.timedelta(days=14):return
    names=lookup_people(districts)
    seen=set()
    for tag,value in parser.text[:45]:
        if tag!="p":continue
        guest=re.fullmatch(ROLE+r"\s+([^,;]+)",value,re.I)
        found=names.get(norm(guest[1])) if guest else None
        if not found:continue
        district,member=found
        with_title=norm(title)
        if norm(guest[1]) not in with_title or district in seen:continue
        seen.add(district)
        yield record(district,member,"scheduled",day.isoformat(),"This Week","ABC News","tv","national",url,
                     "ABC News names "+member["name"]+" as a guest. It does not give an individual segment time.",
                     timezone="America/New_York",watch_url=ABC,source_kind="abc_guest_release")

def validate(data, ids):
    if data.get("schema")!=1 or set(data.get("districts",{}))!=ids:
        raise ValueError("District index is incomplete")
    seen=set()
    for r in data["appearances"]:
        if r["id"] in seen:raise ValueError("Duplicate appearance ID")
        seen.add(r["id"])
        if (r["district"] not in ids or not BIO.fullmatch(r["member_id"]) or not r["name"].strip() or
            not DAY.fullmatch(r["date"]) or not r["program"].strip() or not r["outlet"].strip() or
            not r["summary"].strip() or len(r["summary"])>450 or not safe_url(r["url"]) or
            r["format"] not in {"tv","radio","podcast","audio"} or r["scope"] not in {"national","state","local"} or r["status"] not in {"aired","scheduled"}):
            raise ValueError("Invalid appearance: "+str(r))
        dt.date.fromisoformat(r["date"])
        for key in ("watch_url","transcript_url"):
            if r.get(key) and not safe_url(r[key]):raise ValueError("Unsafe source URL")
        if r["status"]=="scheduled":
            zone=ZoneInfo(r["timezone"])
            if r.get("start"):
                stamp=dt.datetime.fromisoformat(r["start"])
                if not stamp.tzinfo or stamp.astimezone(zone).date().isoformat()!=r["date"]:
                    raise ValueError("Booking timezone/date does not agree")
        elif r["date_basis"] not in {"aired","published"}:
            raise ValueError("Past date basis must be explicit")
    for src in data["sources"]:
        if not src["name"] or not safe_url(src["url"]):raise ValueError("Invalid source")

def collect(data, get=remote, today=TODAY):
    source_health={}
    try:
        age,roster=clerk_roster(get(CLERK),set(data["districts"]))
        if age>=data["roster_vintage"]:
            data.update(roster_vintage=age,roster_verified=today.isoformat(),districts=roster)
        source_health["clerk"]="checked"
    except Exception as error:source_health["clerk"]=type(error).__name__
    new=[]
    try:
        new.extend(pbs_rows(get(PBS),data["districts"],today));source_health["pbs"]="checked"
    except Exception as error:source_health["pbs"]=type(error).__name__
    # Bounded parallel reads keep the scheduled job within its budget.
    broadcasters=[spec for spec in FEEDS if spec[-1]=="radio"]
    def one_radio(spec):
        try:return spec[0],list(radio_rows(get(spec[0]),spec,data["districts"],today)),"checked"
        except Exception as error:return spec[0],[],type(error).__name__
    with ThreadPoolExecutor(max_workers=4) as workers:
        for url,rows,state in workers.map(one_radio,broadcasters):
            source_health[url]=state
            new.extend(rows)
    candidates=set()
    for source in (ABC_PRESS,ABC):
        try:
            parser=HTMLHeadings();parser.feed(get(source).decode("utf-8","replace"))
            for ref in parser.links:
                url=urljoin(source,ref);p=urlsplit(url)
                if safe_url(url) and p.hostname in {"abcnews.com","www.detpress.com"} and (
                   re.search(r"sunday|monday|tuesday|wednesday|thursday|friday|saturday|this-week|week-with",p.path,re.I) and
                   ("guest" in p.path or "sunday" in p.path or "/pressrelease/" in p.path)) and url!=source:
                    candidates.add(url)
            source_health[source]="checked"
        except Exception as error:source_health[source]=type(error).__name__
    if candidates:
        looked_up=0
        for url in sorted(candidates)[:8]:
            try:
                new.extend(abc_booking_rows(get(url).decode("utf-8","replace"),url,data["districts"],today));looked_up+=1
            except Exception:continue
        if looked_up:data["automated_booking_checked"]=today.isoformat()
    # Keep prior verified records when sources fail. Automatic entries never
    # overwrite editor-reviewed appearances.
    existing={(r["member_id"],r["status"],r["url"]):r for r in data["appearances"]}
    by_guest_day={(r["member_id"],r["status"],r["date"],r["outlet"]) for r in data["appearances"]}
    for row in new:
        key=(row["member_id"],row["status"],row["url"])
        similar=(row["member_id"],row["status"],row["date"],row["outlet"])
        if key in existing and existing[key].get("source_kind")==row.get("source_kind") and row["status"]=="scheduled":
            existing[key]=row
        elif key not in existing and similar not in by_guest_day:
            existing[key]=row;by_guest_day.add(similar)
    data["appearances"]=sorted(existing.values(),key=lambda r:(r["date"],r["district"],r["id"]),reverse=True)
    data["collector_health"]=source_health
    return data

def main():
    p=argparse.ArgumentParser()
    p.add_argument("--verify-only",action="store_true");p.add_argument("--file",type=Path,default=OUT)
    p.add_argument("--atlas",type=Path,default=ATLAS)
    opts=p.parse_args();data=json.loads(opts.file.read_text());ids=load_atlas(opts.atlas)
    validate(data,ids)
    if not opts.verify_only:
        collect(data);validate(data,ids)
        serialized=json.dumps(data,ensure_ascii=False,separators=(",",":"))+"\n"
        if opts.file.read_text()!=serialized:opts.file.write_text(serialized)
    print(json.dumps({"districts":len(ids),"recordings":sum(x["status"]=="aired" for x in data["appearances"]),
        "bookings":sum(x["status"]=="scheduled" and x["date"]>=TODAY.isoformat() for x in data["appearances"]),
        "recording_districts":len({x["district"] for x in data["appearances"] if x["status"]=="aired"}),"health":data.get("collector_health",{})}))

if __name__=="__main__":main()
