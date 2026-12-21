#!/usr/bin/env python3
"""Build separate NCAA Division II men/women newspaper datasets from NCAA game feeds.
This collector does not invent membership, location, conference, color or player details.
Old Casablanca endpoints were retired for basketball; use NCAA GraphQL with API fallback.
"""
import argparse
import copy
import datetime as dt
import hashlib
import json
import os
import re
import sys
import time
import urllib.parse
import urllib.request
import unicodedata
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor, as_completed
from zoneinfo import ZoneInfo

ROOT=Path(__file__).resolve().parents[1]
DATA=ROOT/"data"
HASH="7287cda610a9326931931080cb3a604828febe6fe3c9016a7e4a36db99efdb7c"
try:
    from scripts.d2_elo_chronology import game_sort_key
    from scripts.d2_mens_retro_forecasts import publish as publish_mens_forecasts
    from scripts.d2_verified_boxscores import publish_boxscores, reconcile_verified_scores
except ModuleNotFoundError:  # direct python scripts/<name>.py invocation
    from d2_elo_chronology import game_sort_key
    from d2_mens_retro_forecasts import publish as publish_mens_forecasts
    from d2_verified_boxscores import publish_boxscores, reconcile_verified_scores

SEASON="2026-27"
USER_AGENT="SportingLifeTimes/1.0 (+https://github.com/jbryancoburn-netizen/sporting-life-times)"
def get_json(url):
    req=urllib.request.Request(url,headers={"User-Agent":USER_AGENT,"Accept":"application/json"})
    with urllib.request.urlopen(req,timeout=18) as response:
        return json.load(response)
def ncaa_scoreboard_season_year(day):
    """The NCAA scoreboard uses the season's starting year (August rollover)."""
    return day.year - (day.month < 8)


def fetch_day(gender, day):
    """Union the available NCAA and DII-only secondary scoreboards by date.

    IMPORTANT: A nonempty NCAA response can still be PARTIAL. The former
    first-nonempty-source rule silently discarded other fixtures on that day.
    ESPN group=51 is consulted only as an *additional* candidate source:
    both opponents must still resolve uniquely to the DII team registry,
    and the game ledger deduplicates same-day canonical matchups.
    """
    sport="MBB" if gender=="men" else "WBB"
    date=day.strftime("%Y/%m/%d")
    params={"sportCode":sport,"division":2,"seasonYear":ncaa_scoreboard_season_year(day),"contestDate":date}
    qs=urllib.parse.urlencode({"extensions":json.dumps({"persistedQuery":{"version":1,"sha256Hash":HASH}},separators=(',',':')),
        "variables":json.dumps(params,separators=(',',':'))})
    game_sport="mens-college-basketball" if gender=="men" else "womens-college-basketball"
    espn_url=(f"https://site.api.espn.com/apis/site/v2/sports/basketball/{game_sport}/scoreboard?"
              +urllib.parse.urlencode({"groups":51,"limit":1000,"dates":day.strftime("%Y%m%d")}))
    sources=[
        ("NCAA official GraphQL","https://sdataprod.ncaa.com/?"+qs),
        ("NCAA open scoreboard mirror","https://ncaa-api.henrygd.me/scoreboard/basketball-"+gender+"/d2/"+date),
        ("ESPN Division II scoreboard",espn_url)]
    errors=[];empty_source=None;collected=[];providers=[]
    for source,url in sources:
        try:
            raw=get_json(url)
            if not isinstance(raw,dict) or raw.get("errors"):
                raise ValueError(f"{source}: invalid or error response")
            if source=="NCAA official GraphQL":
                contests=raw.get("data",{}).get("contests")
                if not isinstance(contests,list):raise ValueError("Missing NCAA contests")
                records=[normalise_contest(c,date,gender) for c in contests]
            elif source=="NCAA open scoreboard mirror":
                contests=raw.get("games")
                if not isinstance(contests,list):raise ValueError("Missing NCAA mirror games")
                records=[normalise_legacy(g.get("game",g),date,gender) for g in contests]
            else:
                contests=raw.get("events")
                if not isinstance(contests,list):raise ValueError("Missing ESPN events")
                records=[normalise_espn_game(g,date,gender) for g in contests]
            records=[item for item in records if item]
            if records:
                for game,away,home in records:
                    game["source_provider"]=source
                    game["source"]=("ESPN DII scoreboard (canonical DII opponents)"
                                    if source=="ESPN Division II scoreboard"
                                    else "NCAA scoreboard")
                    collected.append((game,away,home))
                providers.append(source)
            else:
                empty_source=empty_source or source
        except Exception as exc:
            errors.append(str(exc)[:180])
    if collected:
        # The caller's canonical date/team identity guard merges repeated
        # provider events. Keep the NCAA sources first for source provenance.
        return collected," + ".join(providers)
    if empty_source:
        return [],empty_source+" (no games)"
    raise RuntimeError(f"{gender} {date}: all sources failed: {errors[:3]}")

def display_et_time(raw):
    """Render published absolute timestamps in US Eastern, including DST."""
    value=str(raw or "").strip()
    if len(value)>=19 and value[4]=="-" and value[7]=="-" and value[10]=="T":
        try:
            when=dt.datetime.fromisoformat(value.replace("Z","+00:00"))
            if when.tzinfo is not None:
                return when.astimezone(ZoneInfo("America/New_York")).strftime("%I:%M %p").lstrip("0")+" ET"
        except ValueError:
            pass
    return value


def enrich_published_details_from_espn(records, url, gender, date):
    """Use ESPN DII only as a secondary metadata source, never identity authority.

    Match the exact date and both normalized team names, not event order or a
    fuzzy score. This retains the NCAA game ID, original source and results.
    """
    try:
        data=get_json(url)
        if not isinstance(data,dict) or not isinstance(data.get("events"),list):
            return records
        secondary=[normalise_espn_game(x,date,gender) for x in data["events"]]
        lookup={}
        ambiguous=set()
        for item in secondary:
            if not item:
                continue
            game,away,home=item
            key=(game["date"],frozenset((normalize_school_name(away["name"]),
                                         normalize_school_name(home["name"]))))
            if len(key[1])!=2 or not all(key[1]):
                continue
            if key in lookup:ambiguous.add(key)
            else:lookup[key]=game
        for current,a,h in records:
            key=(current["date"],frozenset((normalize_school_name(a["name"]),
                                            normalize_school_name(h["name"]))))
            if key in ambiguous or key not in lookup:
                continue
            other=lookup[key]
            if not current.get("network") and other.get("network"):
                current["network"]=other["network"]
                current["broadcast_source_url"]=other.get("source_url") or url
            if not current.get("start_time") and other.get("start_time"):
                current["start_time"]=other["start_time"]
    except (OSError,ValueError,TypeError,KeyError):
        # NCAA data stays publishable if ESPN's optional secondary feed fails.
        pass
    return records


NON_DII_CHARLESTON_GAMES = {
    "401931655": "https://cofcsports.com/sports/mens-basketball/stats/2026/southern-wesleyan/boxscore/13195",
    "401926813": "https://cofcsports.com/sports/mens-basketball/stats/2026/newberry/boxscore/13193",
}


def quarantine_non_dii_charleston(games, gender):
    """College of Charleston is DI; Charleston (WV) is a different school."""
    excluded = []
    if gender != "men":
        return excluded
    for key,g in list(games.items()):
        eid = str(g.get("provider_game_id") or str(key).removeprefix("espn-d2-"))
        if eid in NON_DII_CHARLESTON_GAMES and g.get("home")=="charleston":
            excluded.append({"espn_id":eid,"source":NON_DII_CHARLESTON_GAMES[eid]})
            del games[key]
    return excluded


def normalise_espn_game(event,date,gender):
    """Parse site-v2 ESPN scoreboard event; verify DII status on canonical match."""
    if gender=="men" and str(event.get("id")) in NON_DII_CHARLESTON_GAMES:
        return None
    competitions=event.get("competitions") or []
    if not competitions:return None
    comp=competitions[0]
    competitors=comp.get("competitors") or []
    away=next((x for x in competitors if x.get("homeAway")=="away"),None)
    home=next((x for x in competitors if x.get("homeAway")=="home"),None)
    if not away or not home:return None
    if gender=="men" and any(
            str((row.get("team") or {}).get("id"))=="232" or
            str((row.get("team") or {}).get("displayName","")).strip().lower() in
            ("charleston cougars","college of charleston cougars")
            for row in (away,home)):
        return None
    def institution(row):
        provider=row.get("team") or {}
        n=provider.get("location") or provider.get("shortDisplayName") or ""
        return {"id":slug(n),"name":n,"slug":"","d2_confirmed":False,
                "source":"ESPN Division II scoreboard"}
    def score(row):
        raw=row.get("score")
        return raw.get("value",raw.get("displayValue")) if isinstance(raw,dict) else raw
    status=((event.get("status") or {}).get("type") or {})
    state=str(status.get("state") or "").lower()
    if status.get("completed") is True or state=="post":
        game_state="final"
    elif state=="in":
        game_state="live"
    else:
        game_state="scheduled"
    key=str(event.get("id") or "")
    link=(event.get("links") or [{}])
    url=link[0].get("href","") if link and isinstance(link[0],dict) else ""
    if not url and key.isdigit():
        url=f"https://www.espn.com/{'mens' if gender=='men' else 'womens'}-college-basketball/game/_/gameId/{key}"
    normalized={"id":"espn-d2-"+key,"url":url,"startTime":event.get("date") or "",
                "neutralSite":comp.get("neutralSite") is True,
                "network":",".join(x.get("names",[""])[0] for x in comp.get("broadcasts",[])
                                   if x.get("names"))}
    item=game_record(normalized,institution(away),institution(home),date,game_state,
                     score(away),score(home),False,False,gender)
    if item:
        item[0]["source"]="ESPN Division II scoreboard"
        item[0]["provider_game_id"]=key
    return item

def slug(value):
    return re.sub(r"[^a-z0-9]+","-",str(value or "").lower()).strip("-")
def school(record):
    names=record.get("names") or {}
    name=record.get("nameShort") or names.get("full") or names.get("short") or record.get("name") or ""
    ident=record.get("seoname") or names.get("seo") or record.get("teamId") or slug(name)
    conf=record.get("conferences") or []
    conference=(conf[0].get("conferenceName") if conf and isinstance(conf[0],dict) else "") or ""
    div=record.get("division") or record.get("divisionCode") or record.get("teamDivision")
    return {"id":slug(ident),"name":name,"slug":slug(record.get("seoname") or names.get("seo") or ident),
        "official_ncaa_slug":slug(record.get("seoname") or names.get("seo")),
        "conference":conference,"d2_confirmed":str(div).lower() in ("2","ii","d2"),"source":"NCAA game scoreboard"}
def normalise_contest(c,date,gender):
    teams=c.get("teams") or []
    home=next((t for t in teams if t.get("isHome") is True),None)
    away=next((t for t in teams if t.get("isHome") is False),None)
    if not home or not away:return None
    aa,hh=school(away),school(home)
    status={"F":"final","I":"live","P":"scheduled"}.get(str(c.get("gameState") or "").upper(),"scheduled")
    # GraphQL's short time is not a timestamp. Its epoch is authoritative
    # only when NCAA confirms that the tipoff time is known.
    contest={**c,"startTime":""}
    epoch=c.get("startTimeEpoch")
    if c.get("hasStartTime") is True and isinstance(epoch,(int,float)) and not isinstance(epoch,bool):
        try:
            contest["startTime"]=dt.datetime.fromtimestamp(epoch,dt.timezone.utc).isoformat()
        except (OverflowError,OSError,ValueError):
            pass
    return game_record(contest,aa,hh,date,status,away.get("score"),home.get("score"),bool(away.get("isWinner")),bool(home.get("isWinner")),gender)
def normalise_legacy(c,date,gender):
    away,home=c.get("away") or {},c.get("home") or {}
    if not away or not home:return None
    status={"final":"final","live":"live","pre":"scheduled"}.get(str(c.get("gameState") or "").lower(),"scheduled")
    return game_record(c,school(away),school(home),date,status,away.get("score"),home.get("score"),bool(away.get("winner")),bool(home.get("winner")),gender)
def game_record(c,away,home,date,status,away_score,home_score,away_win,home_win,gender):
    if not away["name"] or not home["name"]:return None
    key=str(c.get("contestId") or c.get("gameID") or c.get("id") or f'{date}-{away["id"]}-{home["id"]}')
    try: away_score=int(away_score)
    except (ValueError,TypeError):away_score=None
    try: home_score=int(home_score)
    except (ValueError,TypeError):home_score=None
    if status=="final" and (away_score is None or home_score is None or away_score==home_score):
        status="unverified"
    url=c.get("url") or ""
    if url and url.startswith("/"):url="https://www.ncaa.com"+url
    if not url and key.isdigit():url="https://www.ncaa.com/game/"+key
    eligible=away["d2_confirmed"] and home["d2_confirmed"]
    game={"id":key,"date":date.replace("/","-"),"away":away["id"],"home":home["id"],
        "away_score":away_score,"home_score":home_score,"status":status,"start_time":display_et_time(c.get("startTime")),
        "network":c.get("broadcasterName") or c.get("network") or "",
        "source_url":url,"venue":"","neutral":any(c.get(k) is True for k in ("neutralSite","isNeutralSite","isNeutral")),"elo_eligible":eligible}
    if status=="live":
        # NCAA uses currentPeriod/contestClock; do not guess a missing half or clock.
        for field,value in (("period",c.get("currentPeriod")),("clock",c.get("contestClock"))):
            if isinstance(value,str) and value.strip():
                game[field]=value.strip()
    return game,away,home

def seed_directory(gender):
    """Public 2026-27 name/conference facts, independent of NCAA scoreboard game availability.
    The NCAA sport-by-sport directory remains the certification authority.
    """
    from bs4 import BeautifulSoup
    urls={
        "men":"https://en.wikipedia.org/wiki/List_of_NCAA_Division_II_men%27s_basketball_programs",
        "women":"https://www.ncaawomensbasketball.com/blog/d2-womens-basketball-schools-by-state",
    }
    url=urls[gender]
    req=urllib.request.Request(url,headers={"User-Agent":USER_AGENT,"Accept":"text/html"})
    with urllib.request.urlopen(req,timeout=24) as response:
        soup=BeautifulSoup(response.read(),"html.parser")
    entries=[]
    for table in soup.select("table"):
        headings=" ".join(t.get_text(" ",strip=True) for t in table.select("tr:first-child th")).lower()
        if gender=="men":
            if not ("team" in headings and "conference" in headings and "city" in headings):
                continue
        else:
            if not ("school" in headings and "conference" in headings and "city" in headings):
                continue
        for tr in table.select("tr"):
            cells=tr.find_all(["th","td"],recursive=False)
            if len(cells)<4 or cells[0].name!="td":continue
            values=[c.get_text(" ",strip=True) for c in cells[:4]]
            if gender=="men":
                name,city,conference=values[0],values[1],values[3]
            else:
                name,city,conference=values[1],values[2],values[3]
            if not name or name.lower() in ("school","team"):continue
            # The membership is a preliminary published roster, not confirmation
            # that all programs are championship eligible.
            entries.append({"id":slug(name),"slug":"","name":name,"city":city,
                            "conference":conference,"d2_confirmed":True,
                            "source":url})
    unique={e["id"]:e for e in entries}
    if len(unique)<250 or len(unique)>310:
        raise RuntimeError(f"Unsafe {gender} directory extraction: {len(unique)} programs from {url}")
    return unique, url


def supplement_verified_lsc_mens_directory(gender,teams):
    # The Wikipedia men's basketball roster omits TWO confirmed current NCAA
    # Division II programs. Never let its incomplete extraction erase official
    # NCAA membership or Lone Star Conference fixture access.
    # These identities are NCAA-directory confirmed (not guessed from standings).
    # Source alias repair also re-runs the LSC audit until all 17 teams match.
    if gender!="men":return {"added":0,"ids":[]}
    official_lsc_missing={
        "university-of-texas-at-dallas":{
            "id":"university-of-texas-at-dallas","name":"University of Texas at Dallas",
            "city":"Richardson","conference":"LSC","slug":"texas-dallas",
            "logo_source":"NCAA schools index","d2_confirmed":True,
            "membership_status":"NCAA Division II active member, Lone Star Conference",
            "membership_source":"https://web3.ncaa.org/directory/orgDetail?id=23121",
            "source":"https://web3.ncaa.org/directory/orgDetail?id=23121"},
        "the-university-of-texas-at-tyler":{
            "id":"the-university-of-texas-at-tyler",
            "name":"The University of Texas at Tyler",
            "city":"Tyler","conference":"LSC","slug":"texas-tyler",
            "logo_source":"NCAA schools index","d2_confirmed":True,
            "membership_status":"NCAA Division II active member, Lone Star Conference",
            "membership_source":"https://web3.ncaa.org/directory/orgDetail?id=30028",
            "source":"https://web3.ncaa.org/directory/orgDetail?id=30028"}}
    added=[]
    for ident,verified_school in official_lsc_missing.items():
        if ident not in teams:
            teams[ident]=verified_school
            added.append(ident)
    return {"added":len(added),"ids":added,"source":"NCAA institutional directory"}

def normalize_school_name(value):
    """Conservative NCAA school-index match: never choose a fuzzy nearest neighbor."""
    value=unicodedata.normalize("NFKD",str(value or "")).encode("ascii","ignore").decode("ascii").lower()
    value=value.replace("&"," and ")
    value=re.sub(r"\b(university|college|of|at|the)\b"," ",value)
    return re.sub(r"[^a-z0-9]","",value)

def seed_official_logos(teams):
    """Match NCAA's authoritative school names to its own SVG logo slugs.

    Ambiguous or absent names remain initials, NEVER another program's logo.
    Both men's and women's editions use the same NCAA school slug for the same
    institution, rather than maintaining different team-specific images.
    """
    sources=["https://www.ncaa.com/json/schools","https://ncaa-api.henrygd.me/schools-index"]
    schools=None;used=None;errors=[]
    for url in sources:
        try:
            candidate=get_json(url)
            if isinstance(candidate,dict):
                candidate=candidate.get("schools") or candidate.get("data")
            if not isinstance(candidate,list) or len(candidate)<800:
                raise ValueError("NCAA school index incomplete or wrong schema")
            schools=candidate;used=url;break
        except Exception as exc:
            errors.append(str(exc)[:180])
    if schools is None:
        return {"matched":sum(bool(t.get("slug")) for t in teams.values()),
                "index_source":None,"error":"NCAA school index unavailable; existing images preserved"}
    by_name={}
    for item in schools:
        slug_value=item.get("slug")
        if not isinstance(slug_value,str) or not re.fullmatch(r"[a-z0-9-]+",slug_value):
            continue
        for label in (item.get("name"),item.get("long_name"),item.get("long")):
            name=normalize_school_name(label)
            if name and len(name)>=5:
                by_name.setdefault(name,set()).add(slug_value)
    matched=0;ambiguous=0
    for t in teams.values():
        if t.get("slug") and t.get("logo_source")=="NCAA schools index":
            matched+=1;continue
        identity=normalize_school_name(t.get("name",""))
        slugs=by_name.get(identity,set())
        if len(slugs)==1:
            t["slug"]=next(iter(slugs))
            t["logo_source"]="NCAA schools index"
            matched+=1
        elif len(slugs)>1:
            ambiguous+=1
    return {"matched":matched,"unmatched":len(teams)-matched,
            "ambiguous":ambiguous,"index_source":used}


def seed_cross_gender_logos(gender,teams):
    """Share the same NCAA institution's SVG, even across published name styles.

    Requires a UNIQUE DII program in the same city in the other-gender
    registry, and an independently matching distinctive school-name token.
    Never borrow an emblem from a different school in a multi-school city.
    """
    counterpart="women" if gender=="men" else "men"
    file=DATA/f"d2-{counterpart}-2026-27.json"
    if not file.exists():return {"added":0,"status":"counterpart unavailable"}
    other=json.loads(file.read_text()).get("teams",[])
    by_city={}
    for t in other:
        city=normalize_school_name(t.get("city"))
        if city:by_city.setdefault(city,[]).append(t)

    def school_tokens(value):
        plain=unicodedata.normalize("NFKD",str(value or "")).encode("ascii","ignore").decode("ascii").lower()
        bits=re.findall(r"[a-z0-9]+",plain)
        common={"university","college","state","school","north","south",
                "eastern","western","northern","southern","the","and",
                "saint","pennsylvania","georgia","california","texas"}
        return {v for v in bits if len(v)>=4 and v not in common}

    added=0
    for t in teams.values():
        if t.get("slug"):continue
        city=normalize_school_name(t.get("city"))
        alternatives=by_city.get(city,[]) if city else []
        if len(alternatives)!=1:continue
        candidate=alternatives[0]
        if not candidate.get("slug") or "NCAA schools index" not in candidate.get("logo_source",""):
            continue
        left=normalize_school_name(t.get("name"))
        right=normalize_school_name(candidate.get("name"))
        overlapping=school_tokens(t.get("name")) & school_tokens(candidate.get("name"))
        same_name=(len(left)>=6 and len(right)>=6 and (left in right or right in left))
        if not same_name and not overlapping:continue
        t["slug"]=candidate["slug"]
        t["logo_source"]="NCAA schools index via uniquely matched DII institution, city and school name"
        added+=1
    return {"added":added,"method":"unique same-city school with matching distinctive institutional name"}

def nonwhite_color(value):
    """Valid, visible hexadecimal palette color; pure/near-white is not a ring."""
    value=str(value or "").strip().lstrip("#")
    if not re.fullmatch(r"[a-fA-F0-9]{6}",value):
        return None
    rgb=[int(value[i:i+2],16) for i in (0,2,4)]
    if min(rgb)>231:
        return None
    return "#"+value.lower()

def tonal_accent(primary):
    """Editorial darker/lighter accent if ESPN reports white-only secondary.

    This color is NEVER described as an official school secondary.
    """
    rgb=[int(primary[i:i+2],16) for i in (1,3,5)]
    bright=sum(rgb)/3
    if bright<110:
        new=[int(x*0.6+255*0.4) for x in rgb]
    else:
        new=[int(x*0.66) for x in rgb]
    return "#"+"".join(f"{max(0,min(255,x)):02x}" for x in new)

def espn_team_entries(payload):
    """Extract published team objects from ESPN's public site-v2 teams list."""
    if not isinstance(payload,dict):
        return []
    sports=payload.get("sports") or []
    for sport in sports:
        for league in sport.get("leagues",[]):
            teams=league.get("teams") or []
            if isinstance(teams,list):
                return [x.get("team",x) for x in teams if isinstance(x,dict)]
    # Allows locally supplied snapshots with the same nested team shapes.
    return [x.get("team",x) for x in payload.get("teams",[]) if isinstance(x,dict)]

def seed_espn_dii_branding(gender,teams):
    """Only import colors after strict ESPN Division II institutional matching.

    Men and women are separate ESPN leagues; only group=51 (DII) is queried.
    Unmatched/ambiguous schools keep neutral logos instead of false colors.
    """
    sport="mens-college-basketball" if gender=="men" else "womens-college-basketball"
    url=f"https://site.api.espn.com/apis/site/v2/sports/basketball/{sport}/teams?group=51&limit=1000"
    try:
        entries=espn_team_entries(get_json(url))
        if not 25<=len(entries)<=330:
            raise ValueError(f"ESPN DII team-list data unverified ({len(entries)} teams); rejecting mismatched division")
    except Exception as exc:
        return {"matched":sum(bool(t.get("primary") and t.get("secondary")) for t in teams.values()),
                "directory_teams":0,"source":url,"error":str(exc)[:200]}
    registry={}
    for key,team in teams.items():
        for label in (team.get("name",""),):
            normalized=normalize_school_name(label)
            if normalized:registry.setdefault(normalized,set()).add(key)
    matches=0;ambiguous=0;editorial=0;two_school_colors=0
    for provider in entries:
        # ESPN 'name' is usually mascot; 'location' is the school name.
        names=(provider.get("location",""),provider.get("shortDisplayName",""))
        keys={k for label in names for k in registry.get(normalize_school_name(label),set())
              if normalize_school_name(label)}
        if len(keys)!=1:
            if len(keys)>1:ambiguous+=1
            continue
        school_id=next(iter(keys))
        existing=teams[school_id]
        primary=nonwhite_color(provider.get("color"))
        second=nonwhite_color(provider.get("alternateColor"))
        if not primary:continue
        if not second or second.lower()==primary.lower():
            second=tonal_accent(primary)
            nature="ESPN primary plus editorial nonwhite tonal accent"
            editorial+=1
        else:
            nature="ESPN-published primary and secondary team colors"
            two_school_colors+=1
        # Never replace a previously published verified institutional palette
        # with an untrusted heuristic or an accidental ESPN short-name collision.
        existing.update({"primary":primary,"secondary":second,
                         "espn_id":str(provider.get("id","")),
                         "color_source":url,
                         "color_provenance":nature})
        matches+=1
    return {"matched":matches,"official_secondary":two_school_colors,
            "editorial_tonal_secondary":editorial,
            "directory_teams":len(entries),"ambiguous":ambiguous,
            "source":url}

def seed_shared_dii_colors(gender,teams):
    """Same NCAA school logo identity means reusable institutional colors.

    The two genders share school colors, never schedules, ratings or rosters.
    """
    other="women" if gender=="men" else "men"
    path=DATA/f"d2-{other}-2026-27.json"
    if not path.exists():return {"added":0}
    found=json.loads(path.read_text()).get("teams",[])
    by_slug={}
    for t in found:
        key=t.get("slug")
        if key and t.get("primary") and t.get("secondary"):
            by_slug.setdefault(key,[]).append(t)
    count=0
    for t in teams.values():
        if t.get("primary") and t.get("secondary"):continue
        matches=by_slug.get(t.get("slug"),[])
        if len(matches)!=1:continue
        source=matches[0]
        if not nonwhite_color(source["primary"]) or not nonwhite_color(source["secondary"]):continue
        t["primary"]=source["primary"];t["secondary"]=source["secondary"]
        t["color_source"]=source.get("color_source","")
        t["color_provenance"]=source.get("color_provenance","") + " (shared institutional palette across genders)"
        count+=1
    return {"added":count,"method":"unique matching NCAA school logo slug"}

def extract_logo_artwork_colors(svg):
    """Sample actual NCAA vector logo ink, never make up a school identity.

    These are editorial *logo-derived* colors, not certified brand standards.
    A white/transparent SVG background is never used as a site ring.
    """
    from collections import Counter
    raw=str(svg or "")
    if "<svg" not in raw[:1200].lower():return None
    colors=[]
    for match in re.findall(r"#[0-9a-fA-F]{6}(?![0-9a-fA-F])|#[0-9a-fA-F]{3}(?![0-9a-fA-F])",raw):
        v=match.lower()
        if len(v)==4:v="#"+''.join(x*2 for x in v[1:])
        c=nonwhite_color(v)
        if c:colors.append(c)
    if not colors:return None
    freq=Counter(colors)
    def rgb(c):return [int(c[i:i+2],16) for i in (1,3,5)]
    def chroma(c):
        components=rgb(c)
        return max(components)-min(components)
    # Skip monochrome-only art rather than applying generic black rings.
    colorful=[c for c in freq if chroma(c)>=28]
    if not colorful:return None
    primary=max(colorful,key=lambda c:(freq[c],chroma(c)))
    pool=[c for c in freq if c!=primary and
          sum(abs(a-b) for a,b in zip(rgb(c),rgb(primary)))>=110]
    if pool:
        secondary=max(pool,key=lambda c:(freq[c],chroma(c)))
        kind="NCAA SVG artwork two distinct sampled colors"
    else:
        secondary=tonal_accent(primary)
        kind="NCAA SVG artwork primary plus editorial tonal accent"
    return {"primary":primary,"secondary":secondary,"provenance":kind}

def get_logo_svg(slug_value):
    url="https://ncaa-api.henrygd.me/logo/"+urllib.parse.quote(slug_value,safe="")+".svg"
    req=urllib.request.Request(url,headers={"User-Agent":USER_AGENT,"Accept":"image/svg+xml"})
    with urllib.request.urlopen(req,timeout=12) as response:
        raw=response.read(2_500_000)
    return raw.decode("utf-8","replace")

def seed_logo_artwork_palette(teams):
    """One SVG per NCAA school, with disk cache shared between both sexes."""
    cache_path=DATA/"d2-logo-artwork-palette-2026.json"
    if cache_path.exists():
        try:
            cache=json.loads(cache_path.read_text())
            if cache.get("schema")!=1:cache={"schema":1,"teams":{}}
        except (OSError,ValueError):cache={"schema":1,"teams":{}}
    else:cache={"schema":1,"teams":{}}
    known=cache.setdefault("teams",{})
    slugs={t.get("slug") for t in teams.values() if re.fullmatch(r"[a-z0-9-]+",str(t.get("slug") or ""))}
    needed=sorted(s for s in slugs if s not in known)
    found=0;failures=0
    def recover(slug_value):
        try:
            palette=extract_logo_artwork_colors(get_logo_svg(slug_value))
            return slug_value,palette
        except Exception:
            return slug_value,None
    if needed:
        with ThreadPoolExecutor(max_workers=6) as pool:
            tasks=[pool.submit(recover,key) for key in needed]
            for future in as_completed(tasks):
                key,palette=future.result()
                if palette:
                    known[key]=palette
                    found+=1
                else:failures+=1
    if needed:
        tmp=cache_path.with_suffix(".json.tmp")
        tmp.write_text(json.dumps(cache,separators=(',',':'))+"\n")
        tmp.replace(cache_path)
    matched=0;derived=0
    for t in teams.values():
        palette=known.get(t.get("slug")) if t.get("slug") else None
        if not palette:continue
        if "teamcolorcodes.com" in t.get("color_source",""):continue
        # The institutional SVG acts as the proof of color identity.
        t["primary"]=palette["primary"];t["secondary"]=palette["secondary"]
        t["color_source"]="https://ncaa-api.henrygd.me/logo/"+t["slug"]+".svg"
        t["color_provenance"]=palette["provenance"]
        matched+=1
        if "editorial" in palette["provenance"]:derived+=1
    return {"matched":matched,"with_editorial_tonal_accent":derived,
            "cached_school_logos":len(known),"new_palette_matches":found,
            "failed_or_monochrome":failures,
            "source":"NCAA team SVG artwork; colors are logo-derived, NOT official brand standard"}

def seed_published_dii_palettes(gender,teams):
    """Apply institution-specific published DII team colors with source URLs."""
    path=DATA/"d2-school-color-evidence-2026.json"
    if not path.exists():return {"matched":0,"status":"source registry missing"}
    evidence=json.loads(path.read_text())
    matched=0;tonal=0
    for item in evidence.get("entries",[]):
        ident=item.get("gender_ids",{}).get(gender)
        if not ident or ident not in teams:continue
        primary=nonwhite_color(item.get("primary"))
        second=nonwhite_color(item.get("secondary"))
        if not primary:continue
        if item.get("secondary_kind")=="white_replaced_with_tonal":
            second=tonal_accent(primary);tonal+=1
            provenance="published primary; editorial nonwhite tonal accent (official secondary white)"
        elif second and second!=primary:
            provenance="independently published two-color school palette"
        else:continue
        teams[ident].update({"primary":primary,"secondary":second,
            "color_source":item["source_url"],"color_provenance":provenance})
        matched+=1
    return {"matched":matched,"tonal_accents":tonal,"source":"school-specific documented colors"}

def seed_logo_artwork_palettes(teams):
    """Use only color pixels recorded in the exact NCAA school-logo SVG.

    Official institutional team-color evidence always takes precedence.
    The file is an auditable candidate scan of NCAA logo artwork, not a
    university brand-guide certification. No guessed logos or colors.
    """
    path=DATA/"d2-ncaa-logo-artwork-palette-audit.json"
    if not path.exists():
        return {"matched":0,"status":"Official NCAA SVG evidence scan not yet published"}
    source=json.loads(path.read_text())
    if not source.get("kind","").startswith("candidates only"):
        return {"matched":0,"status":"Rejected non-audited palette file"}
    entries=source.get("entries",{})
    added=0;rejected=0;chromatic=0
    def rgb(color):
        return tuple(int(color[i:i+2],16) for i in (1,3,5))
    def lively(color):
        r,g,b=rgb(color)
        return max(r,g,b)-min(r,g,b)>=35
    def distance(a,b):
        return sum((x-y)**2 for x,y in zip(rgb(a),rgb(b)))**0.5
    for t in teams.values():
        if t.get("primary") or t.get("secondary") or not t.get("slug"):
            continue
        record=entries.get(t["slug"],{})
        if "primary" not in record or "secondary" not in record:
            continue
        if "/logos/schools/bgl/"+t["slug"]+".svg" not in record.get("source_url",""):
            rejected+=1;continue
        # Require two visually distinct vector artwork colors and at least
        # one chromatic paint. Pure monochrome badges retain neutral rings.
        shades=[color for color,_ in record.get("top_colors",[])
                if nonwhite_color(color)]
        vivid=[color for color in shades if lively(color)]
        if not vivid:
            rejected+=1;continue
        first=vivid[0]
        second=next((v for v in vivid[1:] if distance(first,v)>=55),None)
        if not second:
            second=next((v for v in shades if distance(first,v)>=55),None)
        if not second:
            rejected+=1;continue
        t["primary"]=first;t["secondary"]=second
        t["color_source"]=record["source_url"]
        t["color_provenance"]="NCAA vector LOGO artwork colors (not independently certified school brand colors)"
        t["color_basis"]="artwork-derived"
        added+=1
        if lively(second):chromatic+=1
    return {"matched":added,"two_chromatic_artwork_colors":chromatic,
            "rejected_unclear_artwork":rejected,"source":"exact NCAA school logo SVG artwork audit",
            "not_university_brand_colors":True}

def apply_membership_notes(gender,teams):
    """Never upgrade prospective conference members into certified DII schools."""
    path=DATA/"d2-membership-notes-2026-27.json"
    if not path.exists():return {"annotated":0,"excluded_from_dii_elo":0}
    notes=json.loads(path.read_text()).get(gender,{})
    annotated=0;excluded=0
    for ident,record in notes.items():
        t=teams.get(ident)
        if t is None:continue
        t["membership_status"]=record["status"]
        t["membership_source"]=record["source"]
        t["membership_note"]=record["note"]
        t["not_eligible_for_dii_elo"]=bool(record.get("not_eligible_for_dii_elo",False))
        if t["not_eligible_for_dii_elo"]:
            t["d2_confirmed"]=False
            excluded+=1
        annotated+=1
    return {"annotated":annotated,"excluded_from_dii_elo":excluded,
            "membership_source":"Official athletics, conference and NCAA announcements"}

def apply_published_ncaa_identities(gender, teams):
    """Apply independently reviewed NCAA identifiers to an exact DII registry."""
    path=DATA/"d2-ncaa-identity-aliases-2026-27.json"
    if not path.is_file():
        return {"applied":0,"revision":None}
    data=json.loads(path.read_text())
    if data.get("season")!=SEASON or data.get("source")!="https://www.ncaa.com/json/schools":
        raise ValueError("DII identity crosswalk provenance or season is wrong")
    verified=data[gender]
    reverse={}
    for ident,row in verified.items():
        key=row.get("slug")
        if not isinstance(key,str) or not re.fullmatch(r"[a-z0-9-]+",key) or key in reverse:
            raise ValueError("Invalid or duplicate NCAA identity in DII crosswalk")
        reverse[key]=ident
    for ident,t in teams.items():
        if ident not in verified and t.get("slug") in reverse and not t.get("not_eligible_for_dii_elo"):
            raise ValueError(f"A curated NCAA slug conflicts with existing DII identity {ident}")
    applied=0; changed=0
    for ident,row in verified.items():
        t=teams.get(ident)
        if not t or not t.get("d2_confirmed") or t.get("not_eligible_for_dii_elo"):
            continue
        if t.get("name")!=row.get("registry_school") or t.get("city")!=row.get("city"):
            raise ValueError(f"DII registry changed for {ident}; verify institution before reuse")
        previous_slug=t.get("slug")
        if previous_slug != row["slug"]:
            changed+=1
            if previous_slug and f"/{previous_slug}.svg" in (t.get("color_source") or ""):
                for key in ("primary","secondary","color_source","color_provenance"):
                    t.pop(key,None)
        t["slug"]=row["slug"]
        t["ncaa_identity_id"]=row["ncaa_id"]
        t["ncaa_identity_source"]=data["source"]
        t["logo_source"]="NCAA schools index"
        applied+=1
    return {"applied":applied,"changed":changed,"revision":hashlib.sha256(json.dumps(verified,sort_keys=True).encode()).hexdigest(),
            "source":data["source"]}

def build_dii_team_lookup(teams):
    """Build a unique, conservative identity map for official NCAA contests."""
    by_slug={};by_name={};curated={}
    for ident,t in teams.items():
        if t.get("not_eligible_for_dii_elo"):continue
        slug_value=t.get("slug")
        if slug_value:by_slug.setdefault(slug_value,set()).add(ident)
        if slug_value and t.get("ncaa_identity_id"):curated[ident]=slug_value
        names=[t.get("name",""),ident]
        for label in names:
            normalized=normalize_school_name(label)
            if normalized:by_name.setdefault(normalized,set()).add(ident)
    return by_slug,by_name,curated

def resolve_dii_team_id(source_team,lookup):
    """Return a canonical directory ID only when NCAA identity is unambiguous."""
    by_slug,by_name,curated=lookup
    candidate=source_team.get("slug")
    if candidate:
        result=by_slug.get(candidate,set())
        if len(result)==1:return next(iter(result))
        if len(result)>1:return None
    # The official source may report shorter names; exact normalized names
    # are permitted only if exactly one registry entry matches.
    for label in (source_team.get("name"),source_team.get("id")):
        norm=normalize_school_name(label)
        result=by_name.get(norm,set()) if norm else set()
        if len(result)==1:
            ident=next(iter(result))
            official=source_team.get("official_ncaa_slug")
            if official and ident in curated and official!=curated[ident]:
                return None
            return ident
        if len(result)>1:return None
    return None

# PSAC schedules Lackawanna during its membership application. The
# conference explicitly excludes these games from its standings and DII credit.
LACKAWANNA_ID="lackawanna-college"
LACKAWANNA_POLICY="https://psacsports.org/sports/2026/7/10/GEN_0710264525.aspx"


def apply_psac_guest(teams):
    guest=teams.setdefault(LACKAWANNA_ID,{"id":LACKAWANNA_ID,"slug":"",
        "name":"Lackawanna College","city":"Scranton","conference":"PSAC",
        "source":LACKAWANNA_POLICY})
    guest.update(d2_confirmed=False,not_eligible_for_dii_elo=True,
        membership_status="PSAC scheduling partner; not a DII member",
        membership_source=LACKAWANNA_POLICY,
        membership_note="Regular-season games count toward school overall records, not PSAC standings or DII RETRO.")


def resolve_psac_guest(contest, aa, hh, away, home, teams):
    if not str(contest.get("source_provider","")).startswith("NCAA "):
        return aa,hh
    # Include the named guest against a confirmed DII school, including
    # nonconference opponents such as Queens (NY). Do not turn unresolved
    # NCAA or ESPN names into new DII school identities.
    def is_partner(ident):
        t=teams.get(ident,{})
        return t.get("d2_confirmed") is True and not t.get("not_eligible_for_dii_elo")
    def is_guest(t):
        return normalize_school_name(t.get("name")) in ("lackawanna","lackawannacollege")
    if not aa and is_partner(hh) and is_guest(away):aa=LACKAWANNA_ID
    if not hh and is_partner(aa) and is_guest(home):hh=LACKAWANNA_ID
    return aa,hh


def apply_psac_guest_finals(gender, games, teams, today, evidence):
    """Restore school-box-verified guest finals beyond the rapid lookback."""
    count = 0
    for ident, source in evidence.get(gender, {}).items():
        row = source.get("guest_final")
        if not row:
            continue
        day, away, home, sa, sh = (row[k] for k in ("date", "away", "home", "away_score", "home_score"))
        pair = {away, home}
        partner = teams.get(next(iter(pair - {LACKAWANNA_ID}), ""), {})
        if (not re.fullmatch(r"[0-9]{7}", ident) or len(pair) != 2 or LACKAWANNA_ID not in pair
                or partner.get("d2_confirmed") is not True or partner.get("not_eligible_for_dii_elo")
                or not re.fullmatch(r"2026-[0-9]{2}-[0-9]{2}", day) or day > today.isoformat()
                or not all(type(x) is int and x >= 0 for x in (sa, sh)) or sa == sh
                or not all(source_url.startswith("https://") for source_url in
                           (source.get("url", ""), row.get("venue_source_url", "")))):
            continue
        matches = [(key, game) for key, game in games.items() if game.get("date") == day
                   and {game.get("away"), game.get("home")} == pair]
        bound = [(key, game) for key, game in games.items() if ident in (key, game.get("ncaa_id"))]
        if len(matches) > 1 or any(key not in {k for k, _ in matches} for key, _ in bound):
            continue
        old = matches[0][1] if matches else None
        scores = {away: sa, home: sh}
        if old and old.get("status") == "final" and any(
                old.get(side+"_score") != scores[old[side]] for side in ("away", "home")):
            continue
        if not old or old.get("status") != "final":
            merge_ncaa_contest(games, {"id": ident, "date": day, "status": "final",
                "away_score": sa, "home_score": sh, "neutral": False,
                "source": "official NCAA and school athletics", "source_url": source["url"]}, away, home)
            count += 1
        game = old if old is not None else games[ident]
        game.setdefault("ncaa_id", ident)
        if not game.get("venue"):
            game.update(venue=row["venue"], venue_source_url=row["venue_source_url"])
    return count


def merge_ncaa_contest(games,contest,away_id,home_id):
    """Merge NCAA events without double-counting organizer-confirmed games."""
    new={**contest,"away":away_id,"home":home_id,"elo_eligible":True,
         "verified":contest["status"]=="final","source":contest.get("source","NCAA scoreboard")}
    key=(new["date"],tuple(sorted((away_id,home_id))))
    match=None
    for existing_id,old in games.items():
        old_key=(old.get("date"),tuple(sorted((old.get("away"),old.get("home")))))
        if old_key==key:
            match=existing_id;break
    if match is None:
        # An official ID already bound to another date or participant pair
        # must not overwrite that record merely because pair lookup missed.
        if new["id"] in games:
            return "score_conflict"
        games[new["id"]]=new
        return "added"
    old=games[match]
    if old.get("status")=="final" and new["status"]!="final":
        return "kept_verified_final"
    if old.get("status")=="live" and new["status"] in ("scheduled","unverified"):
        # A secondary pregame listing cannot roll back an active scoreboard.
        # Preserve metadata below only for real scoreboard updates.
        return "kept_live"

    provider_key=("espn_id" if contest.get("source_provider")=="ESPN Division II scoreboard"
                  else "ncaa_id")
    if old.get("status")=="final" and new["status"]=="final":
        if ({old.get("away"):old.get("away_score"),old.get("home"):old.get("home_score")} ==
            {away_id:new.get("away_score"),home_id:new.get("home_score")}):
            old[provider_key]=new["id"]
            return "confirmed_duplicate"
        # Conflicts must be investigated rather than silently flipping scores.
        return "score_conflict"
    # An official update must not erase verified broadcast or start metadata.
    if new.get("start_time") and not old.get("start_time"):
        old["start_time"]=new["start_time"]
    if new.get("broadcast_source_url") and not old.get("broadcast_source_url"):
        old["broadcast_source_url"]=new["broadcast_source_url"]
    # Preserve official neutral-site venue, listing order, and provenance.
    old.update({"status":new["status"],"away_score":new["away_score"] if old["away"]==away_id else new["home_score"],
                "home_score":new["home_score"] if old["home"]==home_id else new["away_score"],
                "elo_eligible":True,"verified":bool(old.get("verified")) or new["verified"]})
    if new["status"]=="live":
        for field in ("period","clock"):
            if new.get(field):old[field]=new[field]
    elif new["status"]=="final":
        for field in ("period","clock"):old.pop(field,None)
    old[provider_key]=new["id"]
    if new.get("network") and not old.get("network"):
        old["network"]=new["network"]
        old["broadcast_source_url"]=new.get("source_url") or ""
    if new.get("neutral"):
        old["neutral"]=True
    return "updated"

def apply_official_tipoff_streams(gender, games, teams, as_of_date):
    """Apply named-school, date-exact CWU game streams without altering scores/IDs.

    Uses the university's complete event central and its individual GNAC
    Network WATCH links. No blanket GNAC mapping to unrelated games.
    """
    p=DATA/"d2-cwu-official-tipoff-streams-2026.json"
    if not p.exists():
        return {"verified":0,"updated":0,"new_fixtures":0,"unmatched_past":0}
    source=json.loads(p.read_text())
    seen=set()
    stats={"verified":0,"updated":0,"new_fixtures":0,"unmatched_past":0}
    for fixture in source.get("games",[]):
        if fixture["gender"]!=gender:continue
        away,home=fixture["away"],fixture["home"]
        if away not in teams or home not in teams:
            raise RuntimeError("CWU tournament identity missing from DII registry: "+away+" vs "+home)
        day=fixture["date"]
        key=(day,frozenset((away,home)))
        if key in seen:
            raise RuntimeError("CWU tournament duplicated: "+str(key))
        seen.add(key)
        candidates=[g for g in games.values()
                    if g.get("date")==day and frozenset((g.get("away"),g.get("home")))==key[1]]
        if len(candidates)>1:
            raise RuntimeError("Multiple DII records for official CWU game: "+str(key))
        verified_final=fixture.get("verified_final")
        if verified_final:
            scores=(verified_final.get("away_score"),verified_final.get("home_score"))
            if not all(isinstance(v,int) and not isinstance(v,bool) and v>=0 for v in scores) or scores[0]==scores[1]:
                raise RuntimeError("Invalid official CWU final: "+str(key))
            if not str(verified_final.get("source_url","")).startswith("https://"):
                raise RuntimeError("CWU final missing official source: "+str(key))
        if candidates:
            target=candidates[0]
            stats["updated"]+=1
        else:
            if day<as_of_date.isoformat() and not verified_final:
                # No fictional past results: only a school-verified final may
                # create an earlier fixture after the NCAA feed misses it.
                stats["unmatched_past"]+=1
                continue
            ident="cwud2-2026-"+gender+"-"+day+"-"+away+"-"+home
            target={"id":ident,"date":day,"away":away,"home":home,
                    "away_score":None,"home_score":None,"status":"scheduled",
                    "elo_eligible":True,"verified":True,"neutral":fixture["neutral"],
                    "source":"Central Washington official tournament schedule",
                    "source_url":source["source_url"],"tournament":source["event"]}
            games[ident]=target
            stats["new_fixtures"]+=1
        if verified_final:
            score_by_team={away:scores[0],home:scores[1]}
            expected=(score_by_team[target["away"]],score_by_team[target["home"]])
            if target.get("status")=="final":
                observed=(target.get("away_score"),target.get("home_score"))
                if observed!=expected:
                    raise RuntimeError("Conflicting verified CWU final: "+str(key))
            else:
                target.update({"status":"final","away_score":expected[0],
                    "home_score":expected[1],"verified":True,"elo_eligible":True,
                    "source":"Central Washington official tournament final",
                    "source_url":verified_final["source_url"]})
        local=dt.datetime.fromisoformat(day+"T"+fixture["tipoff_local"])
        local=local.replace(tzinfo=ZoneInfo(source["time_zone"]))
        target["start_time"]=local.astimezone(ZoneInfo("America/New_York")).strftime("%I:%M %p").lstrip("0")+" ET"
        target["network"]=fixture["network"]
        target["broadcast_type"]=fixture["broadcast_type"]
        target["stream_url"]=fixture["stream_url"]
        target["broadcast_source_url"]=source["source_url"]
        target["venue"]=source["venue"]
        # Do not overwrite the home/away flag of a verified NCAA match.
        if "neutral" not in target:
            target["neutral"]=fixture["neutral"]
        stats["verified"]+=1
    return stats


def apply_verified_schedule_broadcasts(gender, games, teams, today, registry_file=None, stream_host="https://www.gnacnetwork.com/"):
    """Attach school-documented WATCH URLs to exact DII matchups only.

    The official school schedule confirms the date, both teams, stream host
    and venue. Existing NCAA game IDs, results and source provenance survive.
    """
    path=registry_file or DATA/"d2-verified-broadcast-fixtures-2026-27.json"
    stats={"matched":0,"created":0,"skipped":0}
    if not path.exists():
        return stats
    registry=json.loads(path.read_text())
    seen=set()
    for fixture in registry.get("fixtures",[]):
        if fixture.get("gender")!=gender:
            continue
        a,h=fixture["away"],fixture["home"]
        key=(fixture["date"],frozenset((a,h)))
        if key in seen:
            raise RuntimeError("Duplicated school broadcast evidence: "+str(key))
        seen.add(key)
        if len(key[1])!=2 or any(v not in teams or teams[v].get("not_eligible_for_dii_elo") for v in (a,h)):
            raise RuntimeError("Broadcast fixture has invalid DII team identity: "+str(key))
        if not str(fixture.get("source_url","")).startswith("https://") or not str(fixture.get("stream_url","")).startswith(stream_host):
            raise RuntimeError("Broadcast fixture lacks auditable official source or approved WATCH URL")
        local=dt.datetime.fromisoformat(fixture["date"]+"T"+fixture["local"])
        if local.hour>23 or local.minute>59:
            raise RuntimeError("Invalid local tipoff in official broadcast source")
        tz=ZoneInfo(registry["timezone"])
        exact_tipoff=local.replace(tzinfo=tz).astimezone(ZoneInfo("America/New_York")).strftime("%I:%M %p").lstrip("0")+" ET"
        match=[g for g in games.values() if
               g.get("date")==fixture["date"] and
               frozenset((g.get("away"),g.get("home")))==key[1]]
        if len(match)>1:
            raise RuntimeError("Multiple game IDs for one verified school broadcast: "+str(key))
        if match:
            game=match[0]
            stats["matched"]+=1
            if game.get("network") and game["network"]!=fixture["network"]:
                raise RuntimeError("Conflicting broadcast providers for "+str(key))
        elif fixture["date"]>=today.isoformat():
            ident="d2official-"+gender+"-"+fixture["date"]+"-"+a+"-"+h
            if ident in games:
                raise RuntimeError("Official fixture ID collision: "+ident)
            game={"id":ident,"date":fixture["date"],"away":a,"home":h,
                  "status":"scheduled","away_score":None,"home_score":None,
                  "neutral":bool(fixture["neutral"]),"verified":True,
                  "elo_eligible":True,"source_url":fixture["source_url"],
                  "source":"Official university athletics schedule"}
            games[ident]=game
            stats["created"]+=1
        else:
            stats["skipped"]+=1
            continue
        game["start_time"]=exact_tipoff
        # The named official arena establishes whether either team has home
        # court. Correct the NCAA default when a tournament match is neutral.
        game["neutral"]=bool(fixture["neutral"])
        game["network"]=fixture["network"]
        game["broadcast_type"]=fixture.get("broadcast_type","Streaming")
        game["stream_url"]=fixture["stream_url"]
        game["broadcast_source_url"]=fixture["source_url"]
        if fixture.get("venue") and not game.get("venue"):
            game["venue"]=fixture["venue"]
    return stats


def mutable_ledger(prior):
    """Start a refresh with independent objects, never in-place views of prior.

    A score or venue update to an existing game must be detectable by the
    live no-change gate. Shallow copies are insufficient for nested evidence,
    source URL lists or any later game-stat additions.
    """
    teams={t["id"]:copy.deepcopy(t) for t in prior.get("teams",[])}
    games={str(g["id"]):copy.deepcopy(g) for g in prior.get("games",[])}
    return teams,games


def ledger_changed(prior,teams,games):
    """Do not conflate a reused object with an unchanged published ledger."""
    return prior.get("teams",[])!=teams or prior.get("games",[])!=games




def parse_dii_live_school_grid(html, record):
    """Read only a named school's dated 2026-27 SIDEARM university grid.

    Page identity, gender, year, source URL and visible row headers must agree.
    Calendars are fixture evidence, NEVER proof of a final or DII membership.
    Source-local clocks are converted using the pinned campus timezone; an
    undecipherable/time-conflicted clock is withheld rather than guessed.
    """
    from bs4 import BeautifulSoup

    owner = record["owner_id"]
    url = record["source_url"]
    gender = record["gender"]
    if gender not in ("men", "women") or not url.startswith("https://"):
        raise ValueError("Invalid official calendar identity/source")
    # University SIDEARM sites independently use either 2026-27 or
    # 2026-2027. Require the correct sport and CURRENT academic season.
    expected_sport = "mens" if gender == "men" else "womens"
    if not re.search(
            rf"/sports/{expected_sport}-basketball/schedule/2026-(?:27|2027)(?:[/?]|$)",
            url):
        raise ValueError("University schedule URL must identify 2026-27 gender")
    soup = BeautifulSoup(html, "html.parser")
    title = soup.title.get_text(" ", strip=True) if soup.title else ""
    visible = " ".join(tag.get_text(" ", strip=True)
                       for tag in soup.select("h1,h2,header")[:8])
    heading = title + " " + visible
    if not re.search(r"2026\s*[-–]\s*(?:2027|27)\s+" +
                     ("Men['’]s" if gender == "men" else "Women['’]s") +
                     r"\s+Basketball\s+Schedule", heading, re.I):
        raise ValueError("Wrong gender or season in official university calendar: " + owner)
    institution = record.get("school_identity", "").lower()
    if not institution or institution not in heading.lower():
        raise ValueError("Missing named school identity in official calendar title/header: " + owner)

    from zoneinfo import ZoneInfo
    school_zone = ZoneInfo(record["time_zone"])
    eastern_zone = ZoneInfo("America/New_York")
    rows = []
    for table in soup.select("table"):
        header = None
        for tr in table.select("tr"):
            cols = tr.find_all(["th", "td"], recursive=False)
            values = [c.get_text(" ", strip=True) for c in cols]
            keys = [re.sub(r"\s+", "", v.lower()) for v in values]
            required = ("date", "time", "at", "opponent", "location")
            if all(k in keys for k in required):
                header = {k: keys.index(k) for k in required}
                continue
            if not header or not tr.find("td", recursive=False):
                continue
            if len(values) <= max(header.values()):
                continue
            date_text = values[header["date"]]
            match = re.search(r"\b([A-Za-z]+)\s+(\d{1,2}),\s*(2026|2027)\b", date_text)
            if not match:
                continue
            try:
                calendar_date = dt.datetime.strptime(
                    " ".join(match.groups()), "%B %d %Y").date()
            except ValueError:
                continue
            if not (dt.date(2026, 11, 1) <= calendar_date <= dt.date(2027, 3, 15)):
                continue
            role = values[header["at"]].strip().lower()
            if role not in ("home", "away", "neutral"):
                continue
            opponent = values[header["opponent"]].strip()
            if (not opponent or len(opponent) > 110 or
                re.search(r"\b(tbd|to be determined|championships?|tournament|semifinals?|quarterfinals?)\b",
                          opponent, re.I)):
                continue
            local_clock = values[header["time"]].replace(".", "")
            time_match = re.search(r"\b(1[0-2]|0?[1-9])(?::([0-5]\d))?\s*([AP])M\b",
                                   local_clock, re.I)
            eastern_clock = ""
            if time_match:
                hour = int(time_match[1]) % 12 + (12 if time_match[3].upper() == "P" else 0)
                minute = int(time_match[2] or "0")
                local = dt.datetime.combine(calendar_date, dt.time(hour, minute),
                                            tzinfo=school_zone)
                converted = local.astimezone(eastern_zone)
                # If a late West Coast game starts the next ET day, don't
                # attach an invalid tipoff to the original game date.
                if converted.date() == calendar_date:
                    eastern_clock = converted.strftime("%I:%M %p ET").lstrip("0")
            location = values[header["location"]].strip()
            exact_venue = ""
            if "/" in location and not re.search(
                    r"\b(?:cancelled|canceled|postponed)\b", " ".join(values), re.I):
                city, arena = location.split("/", 1)
                if city.strip() and re.search(
                        r"\b(gym(?:nasium)?|arena|coliseum|auditorium|center|complex|pavilion|field house|fieldhouse|court)\b",
                        arena, re.I):
                    exact_venue = arena.strip() + " · " + city.strip()
            row = {"date": calendar_date.isoformat(), "role": role,
                   "opponent": opponent, "start_time": eastern_clock}
            if exact_venue:
                row["venue"] = exact_venue
            rows.append(row)
        if rows:
            break
    unique = {(x["date"], x["opponent"]) for x in rows}
    if len(rows) < 12 or len(unique) != len(rows):
        raise ValueError("Sparse, malformed or duplicate official university dates: " + owner)
    return {"gender": gender, "owner_id": owner, "source_url": url,
            "fixtures": rows, "home_venue": "", "live_official_source": True}


def fetch_dii_live_school_grids(gender, sources, fetcher=None):
    """Recover authoritative school calendars within the existing DII collector.

    Network failures never delete or replace previously published fixtures.
    Each URL is a pinned named university; no opponent-only or stale year feeds.
    """
    from concurrent.futures import ThreadPoolExecutor, as_completed
    if fetcher is None:
        def fetcher(url):
            request = urllib.request.Request(url, headers={
                "User-Agent": USER_AGENT, "Accept": "text/html"})
            with urllib.request.urlopen(request, timeout=16) as response:
                return response.read(1800000).decode("utf-8", "replace")
    selected = [x for x in sources if x.get("gender") == gender]
    verified = []
    failed = []
    if not selected:
        return verified, {"attempted": 0, "parsed": 0, "source_rows": 0,
                          "failed": []}
    with ThreadPoolExecutor(max_workers=7) as executor:
        futures = {executor.submit(fetcher, x["source_url"]): x for x in selected}
        for future in as_completed(futures):
            item = futures[future]
            try:
                parsed = parse_dii_live_school_grid(future.result(), item)
                verified.append(parsed)
            except Exception as exc:
                failed.append({"owner": item["owner_id"], "reason": str(exc)[:145]})
    verified.sort(key=lambda x: x["owner_id"])
    return verified, {
        "attempted": len(selected),
        "parsed": len(verified),
        "source_rows": sum(len(x["fixtures"]) for x in verified),
        "failed": sorted(failed, key=lambda x: x["owner"]),
    }


def apply_official_school_grid_snapshots(gender, games, teams, today=None, registry_file=None, live_sources=False, live_fetcher=None, previous_live_captures=None):
    """Reconcile exact official school calendars into the EXISTING DII ledger.

    Never introduce a non-DII opponent, change a final, invent home court
    for a neutral game, or replace an NCAA/organizer canonical game ID.
    Only exact unambiguous registry identities qualify. Unknown schools
    remain out of the publication, not silently reclassified as DII.
    """
    today = today or dt.datetime.now(ZoneInfo("America/New_York")).date()
    path = registry_file or DATA / "d2-official-school-grids-2026-27.json"
    if not path.exists():
        return {"source_rows": 0, "created": 0, "matched": 0, "unmatched": 0, "conflicts": 0, "past_unpublished": 0}
    evidence = json.loads(path.read_text(encoding="utf-8"))
    if evidence.get("season") != SEASON or evidence.get("schema") != 1:
        raise ValueError("Incorrect DII official school grid evidence schema/season")
    live_report = {"attempted": 0, "parsed": 0, "source_rows": 0, "failed": []}
    pins = {rec["owner_id"]: rec for rec in evidence.get("live_school_sources", [])
            if rec.get("gender") == gender and rec.get("source_url")}
    # Retain exact fixture rows in the existing LEDGER QUALITY record, which
    # the unchanged DII workflow already publishes and commits. A successful
    # fetch must never erase a previously verified school on a timeout.
    # Auto-extracted rows intentionally DO NOT mean a complete university
    # calendar: the parser excludes placeholders and non-school showcases.
    cached = {rec.get("owner_id"): rec
              for rec in (previous_live_captures or [])
              if (isinstance(rec, dict) and rec.get("gender") == gender and
                  rec.get("owner_id") in pins and
                  rec.get("source_url") == pins[rec["owner_id"]]["source_url"] and
                  rec.get("capture_scope") == "partial_verified_dated_rows" and
                  isinstance(rec.get("fixtures"), list))}
    calendars = []
    if live_sources:
        calendars, live_report = fetch_dii_live_school_grids(
            gender, list(pins.values()), fetcher=live_fetcher)
        for verified in calendars:
            cached[verified["owner_id"]] = {
                "gender": gender, "owner_id": verified["owner_id"],
                "source_url": verified["source_url"],
                "capture_scope": "partial_verified_dated_rows",
                "scope": ("Machine-captured dated rows from an official 2026-27"
                          " university grid. NOT a complete calendar or"
                          " independent season attestation; undated TBD,"
                          " other-team showcase rows and filtered dates need"
                          " an explicit separate reconciliation."),
                "fixtures": verified["fixtures"],
            }
    # Persist previous captures on lean runs, and new ones on source refresh.
    # All snapshots retain dated source rows, NOT just a summary count.
    captures = [cached[k] for k in sorted(cached)]
    # During collection, only newly retrieved grids are imported as before.
    # Saved evidence is consulted by the auditor but never triggers fresh
    # game creation when network data is unavailable.
    if calendars:
        evidence["schools"] = list(evidence["schools"]) + calendars
    lookup = build_dii_team_lookup(teams)
    counts = {"source_rows": 0, "created": 0, "matched": 0, "unmatched": 0, "conflicts": 0, "past_unpublished": 0}
    counts["original_timezone_conversions_verified"] = 0
    counts["original_timezone_conversions_withheld"] = 0
    counts["unmatched_grid_owner_ids"] = []
    counts["live_source_attempted"] = bool(live_sources)
    counts["live_school_sources"] = live_report
    counts["live_calendar_captures"] = captures
    counts["captured_school_count"] = len(captures)
    counts["captured_source_rows"] = sum(len(c["fixtures"]) for c in captures)
    counts["live_capture_incomplete_by_design"] = True
    # Some official calendars describe the SAME game on adjacent ET dates
    # with contradictory clocks. An explicitly evidenced conflict must not
    # create a new game merely because exact-day de-duplication missed it.
    # Quarantines are keyed to one specific NCAA ID, participant pair and
    # both exact source dates. Never remove a real NCAA game or a final.
    quarantined_school_rows = set()
    removed_adjacent_duplicates = 0
    for conflict in evidence.get("cross_date_quarantines", []):
        if conflict.get("gender") != gender:
            continue
        owner = conflict.get("owner_id")
        if owner not in teams or teams[owner].get("not_eligible_for_dii_elo"):
            continue
        other = resolve_dii_team_id({"name": conflict.get("opponent")}, lookup)
        if not other or owner == other:
            continue
        published = games.get(str(conflict.get("ncaa_game_id", "")))
        if not published or str(published.get("id")) != str(conflict.get("ncaa_game_id")):
            continue
        official_date = conflict.get("official_school_date")
        ncaa_date = conflict.get("ncaa_game_date")
        if (published.get("date") != ncaa_date or
            {published.get("away"), published.get("home")} != {owner, other}):
            continue
        try:
            delta = abs((dt.date.fromisoformat(official_date) -
                         dt.date.fromisoformat(ncaa_date)).days)
        except (ValueError, TypeError):
            continue
        if delta != 1:
            continue
        # The official original source must match the pinned provenance.
        source_urls = {rec.get("source_url") for rec in
                       evidence.get("schools", []) + evidence.get("live_school_sources", [])
                       if rec.get("gender") == gender and rec.get("owner_id") == owner}
        if conflict.get("official_school_url") not in source_urls:
            continue
        quarantined_school_rows.add((owner, official_date, other))
        duplicate_ids = [gid for gid, record in games.items()
                         if (gid.startswith("d2schoolgrid-2026-") and
                             record.get("date") == official_date and
                             {record.get("away"), record.get("home")} == {owner, other} and
                             record.get("source_url") == conflict.get("official_school_url") and
                             record.get("status") == "scheduled" and
                             record.get("away_score") is None and
                             record.get("home_score") is None and
                             not record.get("ncaa_id"))]
        for gid in duplicate_ids:
            del games[gid]
            removed_adjacent_duplicates += 1
    counts["cross_date_quarantined_source_rows"] = len(quarantined_school_rows)
    counts["cross_date_duplicate_games_removed"] = removed_adjacent_duplicates
    # Two campus calendars can disagree. Detect all corroborated discrepancies
    # BEFORE inserting either side: otherwise the first school's unverified
    # clock or court role can leak into the published scorebug.
    clock_claims, court_claims = {}, {}
    for calendar in evidence.get("schools", []):
        owner = calendar.get("owner_id")
        if calendar.get("gender") != gender or owner not in teams or teams[owner].get("not_eligible_for_dii_elo"):
            continue
        for row in calendar.get("fixtures", []):
            if row.get("hold_for_review"):
                continue  # Conflicting independent school dates may not decide home or time.
            opponent = resolve_dii_team_id({"name": row.get("opponent")}, lookup)
            if not opponent or owner == opponent:
                continue
            if (owner, row.get("date"), opponent) in quarantined_school_rows:
                continue
            key = (row["date"], tuple(sorted((owner, opponent))))
            if row.get("start_time"):
                clock_claims.setdefault(key, set()).add(row["start_time"])
            if row.get("role") == "home":
                court_claims.setdefault(key, set()).add((opponent, owner))
            elif row.get("role") == "away":
                court_claims.setdefault(key, set()).add((owner, opponent))
    disputed_times = {k for k, v in clock_claims.items() if len(v) > 1}
    disputed_courts = {k for k, v in court_claims.items() if len(v) > 1}
    counts["time_conflicts"] = len(disputed_times)
    counts["home_away_conflicts"] = len(disputed_courts)
    # Rebuild for each school so newly created games can never double-enter.
    for calendar in evidence.get("schools", []):
        if calendar.get("gender") != gender:
            continue
        owner = calendar["owner_id"]
        if owner not in teams or teams[owner].get("not_eligible_for_dii_elo"):
            counts["unmatched"] += len(calendar.get("fixtures", []))
            if owner not in teams:
                counts["unmatched_grid_owner_ids"].append(owner)
            continue
        source_url = calendar["source_url"]
        if not source_url.startswith("https://"):
            raise ValueError("Missing official school calendar URL")
        for row in calendar.get("fixtures", []):
            counts["source_rows"] += 1
            if row.get("hold_for_review"):
                counts["held_source_rows"] = counts.get("held_source_rows", 0) + 1
                opponent = resolve_dii_team_id({"name": row.get("opponent")}, lookup)
                if opponent and opponent != owner:
                    # Revoke only unplayed synthetic games previously generated
                    # from THIS exact disputed official school date/source.
                    # Never erase a canonical NCAA ID, a final, or any other source.
                    stale = [gid for gid, old in games.items()
                             if (gid.startswith("d2schoolgrid-2026-") and
                                 old.get("date") == row.get("date") and
                                 {old.get("away"), old.get("home")} == {owner, opponent} and
                                 old.get("source_url") == source_url and
                                 old.get("status") == "scheduled" and
                                 old.get("away_score") is None and
                                 old.get("home_score") is None and
                                 not old.get("ncaa_id"))]
                    for gid in stale:
                        del games[gid]
                    counts["held_synthetic_games_removed"] = (
                        counts.get("held_synthetic_games_removed", 0) + len(stale))
                continue
            opponent = resolve_dii_team_id({"name": row["opponent"]}, lookup)
            if not opponent or owner == opponent:
                counts["unmatched"] += 1
                continue
            if (owner, row.get("date"), opponent) in quarantined_school_rows:
                counts.setdefault("cross_date_quarantined_evidence_rows", 0)
                counts["cross_date_quarantined_evidence_rows"] += 1
                continue
            fixture_key = (row["date"], tuple(sorted((owner, opponent))))
            if fixture_key in disputed_courts:
                counts["conflicts"] += 1
                continue
            # Publisher clocks are always Eastern. University sources can
            # publish their own campus-local times; verify any explicitly
            # captured original clock against its IANA time zone and game date
            # before allowing it into the public newspaper.
            clock = row.get("start_time") or ""
            if clock and not re.fullmatch(r"(?:[1-9]|1[0-2]):[0-5][0-9] [AP]M ET", clock):
                raise ValueError("Official DII school tipoff must be normalized to ET")
            posted = row.get("source_time_as_posted")
            if posted:
                tz_name = row.get("source_time_zone")
                if not clock or not tz_name or not re.fullmatch(
                        r"(?:[1-9]|1[0-2]):[0-5][0-9] [AP]M", posted):
                    # Some older school grids retain the literal publisher
                    # clock (e.g. "3:00 PM CT as posted") but intentionally
                    # withhold an ET time until corroborated. That is not a
                    # false conversion: retain the source row and report
                    # it separately from machine-verified conversions.
                    counts["original_timezone_conversions_withheld"] += 1
                else:
                    try:
                        original = dt.datetime.strptime(
                            row["date"] + " " + posted, "%Y-%m-%d %I:%M %p"
                        ).replace(tzinfo=ZoneInfo(tz_name))
                    except (ValueError, KeyError, TypeError) as exc:
                        raise ValueError("Invalid dated source school timezone") from exc
                    converted = original.astimezone(
                        ZoneInfo("America/New_York")).strftime("%I:%M %p")
                    converted = converted.lstrip("0") + " ET"
                    if converted != clock:
                        raise ValueError(
                            f"School source tipoff conversion mismatch: {row['date']} "
                            f"{posted} {tz_name} -> {converted}, stored {clock}"
                        )
                    counts["original_timezone_conversions_verified"] += 1
            if fixture_key in disputed_times:
                clock = ""  # Conflicting independent school time evidence.
            date = row["date"]
            if not (dt.date(2026, 10, 1) <= dt.date.fromisoformat(date) <= dt.date(2027, 4, 15)):
                raise ValueError("School source game date outside DII season")
            role = row["role"]
            if role not in ("home", "away", "neutral"):
                raise ValueError("Unrecognized official school home/away marker")
            away, home = (opponent, owner) if role == "home" else (owner, opponent)
            neutral = role == "neutral"
            matches = [g for g in games.values()
                       if g.get("date") == date and
                       {g.get("away"), g.get("home")} == {away, home}]
            if len(matches) > 1:
                counts["conflicts"] += 1
                continue
            if matches:
                old = matches[0]
                if not neutral and (old.get("away"), old.get("home")) != (away, home):
                    counts["conflicts"] += 1
                    continue
                if neutral:
                    old["neutral"] = True
                    old["neutral_source_url"] = source_url
                if clock and not old.get("start_time"):
                    old["start_time"] = clock
                    old["tipoff_source_url"] = source_url
                if row.get("venue") and not old.get("venue") and (
                        neutral or not old.get("neutral")):
                    old["venue"] = row["venue"]
                    old["venue_source_url"] = source_url
                    old["venue_method"] = "Named venue on exact official school fixture"
                    old["venue_source_role"] = role
                if row.get("network") and not old.get("network"):
                    old["network"] = row["network"]
                    old["broadcast_source_url"] = source_url
                # Preserve the literal athletics-school name separately from
                # the canonical DII identity. A school nickname is not a new
                # team and must never override the scoreboard's NCAA ID.
                if row.get("source_opponent") and not old.get("official_source_opponent_label"):
                    old["official_source_opponent_label"] = row["source_opponent"]
                    old["official_source_opponent_url"] = source_url
                counts["matched"] += 1
                continue
            if dt.date.fromisoformat(date) < today:
                # Official future schedule alone is not a historical final/result.
                counts["past_unpublished"] += 1
                continue
            ident = f"d2schoolgrid-2026-{gender}-{owner}-{date}-{opponent}"
            games[ident] = {
                "id": ident, "date": date, "away": away, "home": home,
                "status": "scheduled", "away_score": None, "home_score": None,
                "start_time": clock,
                "venue": row.get("venue") or "",
                "network": row.get("network", ""), "neutral": neutral,
                "site_designation": ("Neutral site; official school grid does not certify home/away"
                                     if neutral else ""),
                "elo_eligible": True, "verified": True,
                "source": "Official university 2026-27 school schedule",
                "source_url": source_url,
                **({"official_source_opponent_label": row["source_opponent"],
                     "official_source_opponent_url": source_url}
                   if row.get("source_opponent") else {}),
                **({"broadcast_source_url": source_url}
                   if row.get("network") else {}),
                **({"venue_source_url": source_url,
                     "venue_method": "Named venue on exact official school fixture",
                     "venue_source_role": role}
                   if row.get("venue") else {}),
            }
            counts["created"] += 1
    # Audit one unmatched canonical school ID only once even when multiple
    # source snapshots referenced it; this is an identity error, not fixtures.
    counts["unmatched_grid_owner_ids"] = sorted(set(
        counts["unmatched_grid_owner_ids"]))
    return counts

def reconcile_verified_tournament_date_aliases(gender, games, evidence):
    """Unify only organizer/NCAA finals with exact reviewed IDs, time and scores."""
    def scores(game):
        values=(game.get("away_score"),game.get("home_score"))
        if not all(type(v) is int and v>=0 for v in values) or values[0]==values[1]:
            return None
        return {game.get("away"):values[0],game.get("home"):values[1]}

    merges=0
    for rule in evidence:
        if rule.get("gender")!=gender:continue
        retained=games.get(str(rule.get("organizer_id") or ""))
        retired_id=str(rule.get("ncaa_id") or "")
        retired=games.get(retired_id)
        if not retained or not retired or not retired_id.isdigit():continue
        if (retained.get("source")!="official tournament organizer" or retained.get("neutral") is not True or
            retired.get("source")!="NCAA scoreboard" or
            retired.get("ncaa_id",retired_id)!=retired_id or
            retired.get("source_url")!=f"https://www.ncaa.com/game/{retired_id}"):
            continue
        if not all(g.get("id")==key and g.get("status")=="final" and g.get("verified") is True
                   for key,g in [(rule.get("organizer_id"),retained),(retired_id,retired)]):
            continue
        if scores(retained)!=rule.get("team_scores") or scores(retired)!=scores(retained):
            continue
        try:
            moment=dt.datetime.fromisoformat(rule["start_time_utc"].replace("Z","+00:00"))
        except (ValueError,TypeError,KeyError,AttributeError):
            continue
        if moment.utcoffset()!=dt.timedelta(0):continue
        if retired.get("start_time_utc") not in (None,"",rule["start_time_utc"]):continue
        local=moment.astimezone(ZoneInfo("Pacific/Honolulu"))
        eastern=moment.astimezone(ZoneInfo("America/New_York"))
        if (local.date()==eastern.date() or retained.get("date")!=local.date().isoformat() or
            retired.get("date")!=eastern.date().isoformat() or
            retained.get("start_time")!=local.strftime("%I:%M %p").lstrip("0")+" HST" or
            retired.get("start_time")!=eastern.strftime("%I:%M %p").lstrip("0")+" ET"):
            continue
        # First-render and prior snapshots use the NCAA ID as the retired
        # game's URL. Keep that deep link and the supporting score source.
        retained["ncaa_id"]=retired_id
        retained["start_time_utc"]=rule["start_time_utc"]
        retained["game_id_aliases"]=list(dict.fromkeys([*(retained.get("game_id_aliases") or []),retired_id]))
        retained["official_schedule_sources"]=list(dict.fromkeys([
            *(retained.get("official_schedule_sources") or []),rule["organizer_url"],retired["source_url"]]))
        for field in ("broadcast_source_url","network","stream_url","broadcast_type","venue","venue_city"):
            if retired.get(field) and not retained.get(field):retained[field]=retired[field]
        del games[retired_id]
        merges+=1
    return merges


def enforce_dii_elo_member_gate(games, teams):
    """Keep sourced cross-division fixtures, but exclude them from DII Elo.

    A provisional NCAA DII institution may still compete in the NAIA for
    2026-27 (Texas A&M–Texarkana) or have moved to DI/DIII. A historical
    or upcoming game against them is not a DII-vs-DII rating event.
    """
    changed = 0
    for game in games.values():
        excluded = [ident for ident in (game.get("away"), game.get("home"))
                    if ident in teams and teams[ident].get("not_eligible_for_dii_elo")]
        if not excluded:
            continue
        if game.get("elo_eligible") is not False:
            changed += 1
        game["elo_eligible"] = False
        if LACKAWANNA_ID in excluded:
            game["conference_game"]=False
            game["nonmember_opponent"]=True
        game["elo_exclusion_reason"] = (
            "At least one participant is not competing as NCAA DII in 2026-27")
        game["elo_exclusion_source"] = next(
            (teams[ident].get("membership_source") for ident in excluded
             if teams[ident].get("membership_source")), "")
        # Remove stale former projections before the chronological 1500 replay.
        for field in ("pregame_elo_away","pregame_elo_home","pred_home_pct",
                      "elo_change_home","elo_change_away"):
            game.pop(field, None)
    return changed


def apply_reviewed_holiday_fixtures(games, teams, holiday, site_evidence):
    """Stage exact organizer venues before finals advance past scheduled status."""
    from d2_tournament_venue_proofs import patch_tournament_sites

    if (holiday.get("season"), holiday.get("gender")) != (SEASON, "women"):
        return
    fixtures = {row["id"]: {k:v for k,v in row.items() if k != "reviewed_final"}
                for row in holiday["games"]}
    patch_tournament_sites("women", fixtures, site_evidence)
    for row in holiday["games"]:
        gid = row["id"]
        fixture = fixtures[gid]
        if fixture["away"] not in teams or fixture["home"] not in teams:
            raise RuntimeError(f"Verified holiday game references unknown DII program: {gid}")
        old = games.get(gid, {})
        if old and any(old.get(k) != fixture[k] for k in ("date", "away", "home")):
            raise RuntimeError(f"Verified holiday fixture identity changed: {gid}")
        final = row.get("reviewed_final")
        if not final:
            if old.get("status") not in ("live", "final"):
                games[gid] = {**old, **fixture, "verified":True, "elo_eligible":True}
            continue
        scores = (final.get("away_score"), final.get("home_score"))
        cid = final.get("ncaa_id", "")
        sources = final.get("sources")
        if (not re.fullmatch(r"[0-9]{7}", cid)
                or sources != ["https://collegetournamentshawaii.com/schedule/",
                               f"https://www.ncaa.com/game/{cid}"]
                or not all(type(score) is int and score >= 0 for score in scores)
                or scores[0] == scores[1]
                or fixture.get("venue_method") != "Official tournament fixture and venue"):
            raise RuntimeError(f"Unverified holiday final or site: {gid}")
        if old.get("status") == "final" and scores != (old.get("away_score"), old.get("home_score")):
            raise RuntimeError(f"Conflicting verified holiday finals: {gid}")
        # Archived verified stream metadata belongs to the fixture, not its score.
        if old.get("network") and not fixture.get("network"):
            fixture["network"] = old["network"]
        games[gid] = {**old, **fixture, "status":"final", "away_score":scores[0],
                      "home_score":scores[1], "verified":True, "elo_eligible":True,
                      "ncaa_id":cid, "score_source_urls":sources, "conference_game":False}
        for field in ("period", "clock", "neutral_source_url", "neutral_source_urls"):
            if field in ("period", "clock") or not fixture["neutral"]:
                games[gid].pop(field, None)


def update(gender, bootstrap=False, live=False):
    output=DATA/f"d2-{gender}-2026-27.json"
    prior=json.loads(output.read_text()) if output.exists() else {}
    teams,games=mutable_ledger(prior)
    excluded_charleston=quarantine_non_dii_charleston(games,gender)
    # Scoreboard polls happen twice an hour. Reusing the last certified
    # directory and logo palette prevents thousands of redundant school SVG,
    # conference and directory requests per game day. The daily run still
    # re-checks official membership, artwork, calendars and broadcast sources.
    rapid=bool(live and prior.get("teams") and prior.get("quality"))
    previous_quality=prior.get("quality") or {}
    directory_source=previous_quality.get("directory_source") if rapid else None
    directory_error=previous_quality.get("directory_error") if rapid else None
    if not rapid:
        try:
            discovered,directory_source=seed_directory(gender)
            # Do not throw away previously confirmed school-specific details.
            for ident,found in discovered.items():
                teams[ident]={**found,**teams.get(ident,{})}
        except Exception as exc:
            directory_error=str(exc)
            print(f"WARNING: {gender} directory not refreshed: {exc}",file=sys.stderr)
    verified_lsc_directory=supplement_verified_lsc_mens_directory(gender,teams)
    # ESPN's team listing sometimes ignores DII and returns DI. Never carry
    # forward previously rejected colors even on the rapid no-scrape path.
    for team in teams.values():
        if "site.api.espn.com" in team.get("color_source","") and "group=51" in team.get("color_source",""):
            for field in ("primary","secondary","color_source","color_provenance","espn_id"):
                team.pop(field,None)
    apply_psac_guest(teams)
    from d2_puerto_rico_recovery import apply_games as apply_pr_games, load_teams as load_pr_teams
    pr_path=DATA/"d2-puerto-rico-evidence-2026-27.json"
    pr_evidence=json.loads(pr_path.read_text()) if pr_path.exists() else {}
    pr_teams=load_pr_teams(teams,pr_evidence,gender)
    membership_quality=apply_membership_notes(gender,teams)
    verified_identities=apply_published_ncaa_identities(gender,teams)
    # Re-run the historical backfill even if the same crosswalk was
    # previously tried with the wrong query season.
    verified_identities["season_query_revision"]="ncaa-start-year-v1"
    prior_identity=previous_quality.get("ncaa_identity_recovery") or {}

    if rapid:
        color_quality=previous_quality.get("school_color_coverage") or {}
        logo_quality=previous_quality.get("official_logo_index") or {}
        if verified_identities.get("changed"):
            color_quality["ncaa_svg_artwork_palette"]=seed_logo_artwork_palettes(teams)
            logo_quality={**logo_quality,"matched":sum(bool(t.get("slug")) for t in teams.values())}
            logo_quality["unmatched"]=len(teams)-logo_quality["matched"]
    else:
        color_quality=seed_espn_dii_branding(gender,teams)
        logo_quality=seed_official_logos(teams)
        paired_quality=seed_cross_gender_logos(gender,teams)
        color_quality['cross_gender']=seed_shared_dii_colors(gender,teams)
        color_quality['ncaa_logo_artwork']=seed_logo_artwork_palette(teams)
        color_quality['published_school_evidence']=seed_published_dii_palettes(gender,teams)
        color_quality['ncaa_svg_artwork_palette']=seed_logo_artwork_palettes(teams)
        color_quality['total_with_two_visible_colors']=sum(bool(t.get('primary') and t.get('secondary')) for t in teams.values())
        logo_quality["cross_gender"]=paired_quality
        logo_quality["matched"]=sum(bool(t.get("slug")) for t in teams.values())
        logo_quality["unmatched"]=len(teams)-logo_quality["matched"]
    # Each game is an independent copy of the persisted source record.
    # CCA-sanctioned Hawaii October tournament games were independently
    # verified against the tournament organizer's published score bracket.
    # They are neutral-site: the first/second teams are NOT home and away.
    tournament_path=DATA/"d2-verified-tournaments-2026-27.json"
    tournament=json.loads(tournament_path.read_text()) if tournament_path.exists() else {}
    tournament_source=tournament.get("source_url","")
    for fixture in tournament.get(gender,[]):
        if fixture["away"] not in teams or fixture["home"] not in teams:
            raise RuntimeError(f"{gender}: official event team not found in directory: {fixture['id']}")
        previous=games.get(fixture["id"])
        # Never roll a final backward to a scheduled game during an import.
        if previous and previous.get("status")=="final" and fixture["status"]!="final":continue
        # Preserve official NCAA aliases/metadata already reconciled into a
        # tournament record; the verified organizer fixture still owns scores.
        organizer={**(previous or {}),**fixture,"elo_eligible":True,"verified":True}
        if previous and previous.get("game_id_aliases"):
            for field in ("network","stream_url","broadcast_type","broadcast_source_url","venue_city"):
                if previous.get(field) and not organizer.get(field):organizer[field]=previous[field]
        games[fixture["id"]]=organizer

    # Independently corroborated early-season DII contests from official
    # university athletics recaps. Keep them separate from Hawaii and from
    # the NCAA scoreboard so every result has a traceable original source.
    extra_path=DATA/"d2-verified-other-openers-2026-27.json"
    extra=json.loads(extra_path.read_text()) if extra_path.exists() else {}
    for fixture in extra.get(gender,[]):
        if fixture["away"] not in teams or fixture["home"] not in teams:
            raise RuntimeError(f"{gender}: verified opener team missing from registry: {fixture['id']}")
        old_game=games.get(fixture["id"])
        if old_game and old_game.get("status")=="final" and fixture["status"]!="final":
            continue
        games[fixture["id"]]={**fixture,"elo_eligible":True,"verified":True}
    # Official 2026 Hoops in Hawaii Holiday Classic: DII women's fixtures.
    # December DIII showcases excluded; tournament home/away designation
    # remains neutral until host-school records clarify it.
    holiday_path=DATA/"d2-verified-holiday-2026-27.json"
    holiday=json.loads(holiday_path.read_text()) if holiday_path.exists() else {}
    holiday_source=holiday.get("source_url","")
    if gender=="women":
        holiday_sites = DATA/"d2-tournament-venue-proofs-2026-27.json"
        apply_reviewed_holiday_fixtures(
            games, teams, holiday,
            json.loads(holiday_sites.read_text()) if holiday_sites.exists() else {})
    # Official university grids for neglected independent/CIAA programs;
    # reconcile into canonical games without changing IDs or inventing finals.
    previous_grids = previous_quality.get("official_school_grid_recovery") or {}
    school_grid_quality=apply_official_school_grid_snapshots(
        gender, games, teams,
        live_sources=(not rapid or not previous_grids.get("live_calendar_captures")),
        previous_live_captures=previous_grids.get("live_calendar_captures"))
    # Use the basketball newspaper's Eastern calendar, not UTC midnight.
    # During game hours the UTC date can already be tomorrow.
    today=dt.datetime.now(ZoneInfo("America/New_York")).date()
    recovery=bool(verified_identities["applied"] and (
        verified_identities["revision"]!=prior_identity.get("revision") or
        verified_identities["season_query_revision"]!=prior_identity.get("season_query_revision") or
        (not prior_identity.get("scan_completed") and prior_identity.get("last_attempt")!=today.isoformat())))
    if bootstrap:
        start,end=dt.date(2026,10,15),dt.date(2027,4,12)
    elif recovery:
        start,end=dt.date(2026,10,15),min(dt.date(2027,4,12),today+dt.timedelta(days=2))
    elif live:
        start=max(dt.date(2026,10,15),today-dt.timedelta(days=2))
        end=min(dt.date(2027,4,12),today+dt.timedelta(days=2))
    else:
        start=max(dt.date(2026,10,15),today-dt.timedelta(days=12))
        end=min(dt.date(2027,4,12),today+dt.timedelta(days=30))
    days=[start+dt.timedelta(days=i) for i in range((end-start).days+1)]
    successful=0;errors=[];source_counts={}
    dates_with_ncaa_finals=0; added_finals=0; upgraded_finals=0
    ingestion={"added":0,"updated":0,"kept_verified_final":0,
               "confirmed_duplicate":0,"score_conflict":0,"unmatched_identity":0,"kept_live":0}
    identity=build_dii_team_lookup(teams)
    from d2_verified_schedule_recovery import reviewed_ncaa_rollover
    schedule_evidence = json.loads((DATA / "d2-verified-schedule-recovery-2026-27.json").read_text())
    rollover_evidence = schedule_evidence[gender].get("reviewed_ncaa_rollovers", {})
    with ThreadPoolExecutor(max_workers=3) as pool:
        tasks={pool.submit(fetch_day,gender,day):day for day in days}
        for job in as_completed(tasks):
            try:records,source=job.result();successful+=1;source_counts[source]=source_counts.get(source,0)+1
            except Exception as exc:errors.append(str(exc));continue
            if any(game.get("status")=="final" and str(game.get("source_provider","")).startswith("NCAA") for game,_,_ in records):
                dates_with_ncaa_finals+=1
            for item in records:
                if not item:continue
                g,away_source,home_source=item
                aa=resolve_dii_team_id(away_source,identity)
                hh=resolve_dii_team_id(home_source,identity)
                aa,hh=resolve_psac_guest(g,aa,hh,away_source,home_source,teams)
                if not aa or not hh:
                    # Cross-division/unknown teams belong in an opponent
                    # ledger, not silently added as NCAA DII programs.
                    ingestion["unmatched_identity"]+=1
                    continue
                original = g
                g = reviewed_ncaa_rollover(g, games.get(g["id"]), aa, hh, rollover_evidence)
                if g is not original and any(
                    gid != g["id"] and other.get("date") == g["date"]
                    and {other.get("away"), other.get("home")} == {aa, hh}
                    for gid, other in games.items()
                ):
                    g = original
                disposition=merge_ncaa_contest(games,g,aa,hh)
                if g is not original and disposition in ("updated", "confirmed_duplicate"):
                    games[g["id"]]["reviewed_rollover_source_urls"] = g["reviewed_rollover_source_urls"]
                ingestion[disposition]+=1
                if g.get("status")=="final":
                    added_finals+=disposition=="added"
                    upgraded_finals+=disposition=="updated"
    if successful<max(1,len(days)//2):
        raise RuntimeError(f"{gender}: {successful}/{len(days)} NCAA date requests succeeded. Refusing to publish suspect empty/partial feed. Errors: {errors[:3]}")
    official_broadcasts=apply_official_tipoff_streams(gender,games,teams,today)
    extra_broadcasts=apply_verified_schedule_broadcasts(gender,games,teams,today)
    midwest_broadcasts=apply_verified_schedule_broadcasts(gender,games,teams,today,
        registry_file=DATA/"d2-midwest-tipoff-official-2026.json",
        stream_host="https://justagame.com/clients/justagame-fieldhouse/")
    # Official conference schedules change much less often than live scores.
    # Preserve their last verified reconciliation in rapid mode, and perform
    # the complete two-school crawl in the DAILY extended refresh. This does
    # not trust unauthenticated live scoreboard records as official fixtures.
    from d2_gsc_official import enrich_gsc, enrich_gsc_venue_evidence
    if rapid:
        gsc_quality=previous_quality.get("official_gsc_schedule_reconciliation") or {"status":"daily source check pending"}
        cacc_quality=previous_quality.get("official_cacc_schedule_reconciliation") or {"status":"daily source check pending"}
        # First publication after a new women's source importer is installed:
        # seed once even if the workflow was invoked by a fast push event.
        # All later rapid polls reuse this result, including an explicit
        # source-unavailable status; the daily job handles normal retries.
        if gender=="women" and cacc_quality.get("source") != "CACC official 2026-27 women's basketball university calendars":
            from d2_cacc_women_official import enrich_cacc_women
            cacc_quality=enrich_cacc_women(games,teams,today)
    else:
        gsc_quality=enrich_gsc(games,teams,today,gender=gender)
        if gender=="men":
            from d2_cacc_official import enrich_cacc
            cacc_quality=enrich_cacc(games,teams,today)
        else:
            from d2_cacc_women_official import enrich_cacc_women
            cacc_quality=enrich_cacc_women(games,teams,today)
    gsc_venue_quality=enrich_gsc_venue_evidence(games,gender)
    # PSAC 2026-27 official calendars are the next certified conference.
    # Bootstrap once after deployment, then update in the daily source pass.
    # Half-hour NCAA polls reuse the earlier two-school reconciliation.
    from d2_psac_official import enrich_psac, enrich_psac_temporary_court
    psac_quality=previous_quality.get("official_psac_schedule_reconciliation")
    if not rapid or not psac_quality:
        psac_quality=enrich_psac(gender,games,teams,today)
    psac_venue_quality=enrich_psac_temporary_court(gender,games)
    # GLIAC calendars use a mixed Eastern/Central geographical footprint.
    # Independently published wall-clock times are retained as posted, not
    # silently mislabeled Eastern. Only two-school-confirmed future games
    # enter the season ledger; NCAA final scores remain authoritative.
    from d2_gliac_official import enrich_gliac
    gliac_quality=previous_quality.get("official_gliac_schedule_reconciliation")
    if not rapid or not gliac_quality:
        gliac_quality=enrich_gliac(gender,games,teams,today)
    # Named venues must be tied to a real game on the exact 2026-27
    # university school grid, never inferred from a host school's usual gym.
    # Initial source bootstrap runs once, then only the daily source audit;
    # frequent live-score refreshes consume the existing verified venues.
    from d2_gliac_venues_official import enrich_gliac_venues
    gliac_venue_quality=previous_quality.get("official_gliac_university_venue_evidence")
    if not rapid or not gliac_venue_quality or gliac_venue_quality.get("canonical_matching_version")!=2:
        gliac_venue_quality=enrich_gliac_venues(gender,games,teams)
    # RMAC: 30 official 2026-27 university calendars (15 per gender).
    # Only date + home/away + independently corroborating BOTH school pages
    # may publish a conference fixture; no guessed Mountain/Central times.
    from d2_rmac_official import enrich_rmac
    rmac_quality=previous_quality.get("official_rmac_schedule_reconciliation")
    # A prior identity audit that failed before fetching any schedules is
    # never a valid cached result after the official NCAA name aliases change.
    if (not rapid or not rmac_quality or
        rmac_quality.get("status")=="RMAC team identity validation incomplete; fixtures held" or
        (gender=="men" and rmac_quality.get("registered_schools",0)<15)):
        rmac_quality=enrich_rmac(gender,games,teams,today)
    # NSIC: sixteen independently identified 2026-27 school calendars per
    # gender, explicit H/A role and two-school agreement. Daily only.
    from d2_nsic_official import enrich_nsic
    nsic_quality=previous_quality.get("official_nsic_schedule_reconciliation")
    # Repair a prior NSIC title-validation false negative. The official
    # university title uses "Minnesota State University Moorhead", while
    # the stored conference display label is "MSU Moorhead". Retry the
    # two affected school calendars once instead of reusing a stale error.
    moorhead_id=4254 if gender=="men" else 4270
    stale_moorhead=any(isinstance(item,dict) and item.get("id")==moorhead_id
                       for item in (nsic_quality or {}).get("errors",[]))
    if not rapid or not nsic_quality or stale_moorhead:
        nsic_quality=enrich_nsic(gender,games,teams,today)
    # Thirty-two official Carolinas school calendars, two independent
    # institutional witnesses for any new conference game (one per team).
    from d2_carolinas_official import enrich_carolinas
    carolinas_quality=previous_quality.get("official_carolinas_schedule_reconciliation")
    if (not rapid or not carolinas_quality or
        carolinas_quality.get("status")!="Carolinas two-school official fixtures verified"):
        carolinas_quality=enrich_carolinas(gender,games,teams,today)
    # GAC's published university season grids: discover actual 2026-27
    # SIDEARM IDs by school/sport title, cache validated IDs, and publish
    # only exact two-school corroborated conference fixtures.
    from d2_gac_official import enrich_gac
    gac_quality=previous_quality.get("official_gac_schedule_reconciliation")
    if not rapid or not gac_quality:
        gac_quality=enrich_gac(gender,games,teams,today,previous=gac_quality)
    # Peach Belt 2026-27: all eleven university grids per gender. Admit only
    # exact two-school corroborated date/H-A matchups, with Eastern tipoffs
    # applied solely when both independent university calendars agree.
    from d2_pbc_official import enrich_pbc
    pbc_quality=previous_quality.get("official_pbc_schedule_reconciliation")
    if (not rapid or not pbc_quality or
        pbc_quality.get("status")!="PBC 2026-27 two-school official fixtures verified"):
        pbc_quality=enrich_pbc(gender,games,teams,today)
    # NE10 2026-27 official school grids: ten men plus ten women.
    # Publication is gated on BOTH opponents corroborating date/home/away;
    # identical published Eastern tipoffs can also be recovered.
    from d2_ne10_official import enrich_ne10
    ne10_quality=previous_quality.get("official_ne10_schedule_reconciliation")
    if (not rapid or not ne10_quality or
        ne10_quality.get("status")!="NE10 2026-27 exact reciprocal school fixtures verified"):
        ne10_quality=enrich_ne10(gender,games,teams,today)
    # SIAC university calendars 2026-27: men and women are isolated.
    # A fixture must be attested by BOTH schools with the same date/role.
    from d2_siac_official import enrich_siac
    siac_quality=previous_quality.get("official_siac_schedule_reconciliation")
    if (not rapid or not siac_quality or
        siac_quality.get("status")!="SIAC 2026-27 exact reciprocal university fixture check"):
        siac_quality=enrich_siac(gender,games,teams,today)
    # SAC: institution-specific 2026-27 school calendars independently attest
    # each date and H/A role. Five independent women university grids provide
    # vetted fallback sources when the SAC host serves HTTP 500.
    # University titles/gender/season are validated;
    # unresolved conflicts cannot become forecast fixtures.
    from d2_sac_official import enrich_sac
    sac_quality=previous_quality.get("official_sac_schedule_reconciliation")
    if (not rapid or not sac_quality or
        (gender=="women" and "school_grids_read" not in sac_quality)):
        sac_quality=enrich_sac(gender,games,teams,today)
    # GLVC 2026-27: 15 university calendars per gender, exact season/school
    # headings and two-school date + home/away corroboration required.
    # Keep men's and women's ledgers independent and preserve NCAA IDs/finals.
    from d2_glvc_official import enrich_glvc
    glvc_quality=previous_quality.get("official_glvc_schedule_reconciliation")
    if (not rapid or not glvc_quality or
        glvc_quality.get("status")!="GLVC 2026-27 exact two-university fixtures verified"):
        glvc_quality=enrich_glvc(gender,games,teams,today)
    # Sunshine State Conference 2026-27: eleven independent school grids
    # per gender. Two-school source agreement is required; NCAA games keep
    # their original IDs and scores, with no cross-gender identity borrowing.
    from d2_ssc_official import enrich_ssc
    ssc_quality=previous_quality.get("official_ssc_schedule_reconciliation")
    if (not rapid or not ssc_quality or
        ssc_quality.get("status")!="SSC 2026-27 two-university fixture verification"):
        ssc_quality=enrich_ssc(gender,games,teams,today)
    # Twenty official PacWest school calendars, separate men/women.
    # Only reciprocal school-confirmed fixtures; never assume Pacific/Hawaii clocks.
    from d2_pwc_official import enrich_pwc
    pwc_quality=previous_quality.get("official_pwc_schedule_reconciliation")
    if (not rapid or not pwc_quality or
        pwc_quality.get("status")!="PWC 2026-27 two-university fixture verification"):
        pwc_quality=enrich_pwc(gender,games,teams,today)
    # Verified Lone Star Conference: all seventeen 2026-27 men's university
    # schedules are checked independently; only reciprocal league matches go live.
    # Women's independent collector remains unchanged by this men's-only repair.
    lsc_quality=previous_quality.get("official_lsc_men_schedule_reconciliation") if gender=="men" else None
    if gender=="men":
        from d2_lsc_men_official import enrich_lsc_men
        if (not rapid or not lsc_quality or
            lsc_quality.get("status")!="LSC 2026-27 two-university men's fixture verification" or
            lsc_quality.get("teams_identified",0)<17):
            lsc_quality=enrich_lsc_men(games,teams,today)
    # ECC school-published 2026-27 basketball calendars: both universities
    # must corroborate every date and H/A role. Men's and women's IDs are
    # independently resolved from the currently published NCAA directory.
    from d2_ecc_official import enrich_ecc
    ecc_quality=previous_quality.get("official_ecc_schedule_reconciliation")
    if (not rapid or not ecc_quality or
        ecc_quality.get("status")!="ECC 2026-27 exact reciprocal school calendars verified"):
        ecc_quality=enrich_ecc(gender,games,teams,today)
    # ECC Queens and D'Youville grids are partial; never invent their other fixtures.
    # Nine East Coast Conference men's university calendars: two-school
    # agreement required for date, opponent IDs, and site designation.
    ecc_men_quality=previous_quality.get("official_ecc_men_schedule_reconciliation") if gender=="men" else None
    if gender=="men":
        from d2_ecc_men_official import enrich_ecc_men
        if (not rapid or not ecc_men_quality or
            ecc_men_quality.get("status")!="ECC 2026-27 official two-university men's matchups verified"):
            ecc_men_quality=enrich_ecc_men(games,teams,today)
    # Official GMAC 2026-27 two-university match verification; opposing
    # home/away claims for the same date and pair are quarantined; times
    # remain unzoned unless independently supplied by NCAA scoreboard.
    from d2_gmac_official import enrich_gmac
    gmac_quality=previous_quality.get("official_gmac_schedule_reconciliation")
    if (not rapid or not gmac_quality or
        gmac_quality.get("status")!="GMAC exact two-university 2026-27 fixture verification" or
        gmac_quality.get("gender")!=gender):
        gmac_quality=enrich_gmac(gender,games,teams,today)
    # MIAA has 14 published university calendars per gender (not yet in the
    # NCAA-only 2026-27 fixture ledger). Require the two school pages to
    # agree independently on day and away/home; do not guess local time zone.
    from d2_miaa_official import enrich_miaa
    miaa_quality=previous_quality.get("official_miaa_schedule_reconciliation")
    if (not rapid or not miaa_quality or
        miaa_quality.get("status")!="MIAA 2026-27 reciprocal school schedules verified"):
        miaa_quality=enrich_miaa(gender,games,teams,today)
    # CCAA 2026-27: thirteen conference-hosted men's university calendars
    # plus UC Merced's own campus grid. Admit only exact two-school agreement;
    # all 14 institutional sources are gender/year vetted, time ET conversion
    # requires agreement on TWO independently posted Pacific clocks.
    ccaa_men_quality=previous_quality.get("official_ccaa_men_schedule_reconciliation") if gender=="men" else None
    if gender=="men":
        from d2_ccaa_men_official import enrich_ccaa_men
        if (not rapid or not ccaa_men_quality or
            (ccaa_men_quality.get("status")!="CCAA 2026-27 exact two-university men fixtures verified" or
             ccaa_men_quality.get("source_reconciliation_version")!=2)):
            ccaa_men_quality=enrich_ccaa_men(games,teams,today)
    # Mountain East men's: exact reciprocal school-calendar matches only.
    # Daily pass rechecks the 12 university grids; the rapid pass retains
    # prior evidence unless no certified report was ever produced.
    mec_men_quality=previous_quality.get("official_mec_men_schedule_reconciliation") if gender=="men" else None
    if gender=="men":
        from d2_mec_men_official import enrich_mec_men
        if not rapid or not mec_men_quality or mec_men_quality.get("status")!="MEC 2026-27 exact two-university men's fixtures verified":
            mec_men_quality=enrich_mec_men(games,teams,today)
    from d2_guest_calendar import apply_guest_schedule
    guest_calendar_path=DATA/"d2-lackawanna-calendar-2026-27.json"
    guest_calendar=json.loads(guest_calendar_path.read_text()) if guest_calendar_path.exists() else {}
    guest_calendar_quality=apply_guest_schedule(gender, games, teams, today, guest_calendar)
    guest_source_file=DATA/"d2-boxscore-sources-2026-27.json"
    guest_evidence=json.loads(guest_source_file.read_text()) if guest_source_file.exists() else {}
    if guest_evidence.get("season")==SEASON:
        apply_psac_guest_finals(gender, games, teams, today, guest_evidence)
    tournament_date_aliases=reconcile_verified_tournament_date_aliases(
        gender,games,tournament.get("ncaa_cross_date_aliases",[]))
    enforce_dii_elo_member_gate(games, teams)
    from d2_verified_schedule_recovery import (
        apply_confirmed_schedule_fixtures, apply_verified_league_labels,
        recover_conference_flags, reconcile_verified_gaps, apply_reviewed_school_fixtures,
    )
    evidence = schedule_evidence
    recovered_gaps = reconcile_verified_gaps(games, evidence[gender])
    recovered_gaps["verified_upcoming"] = apply_confirmed_schedule_fixtures(games, teams, evidence[gender], today)
    recovered_gaps["reviewed_school_upcoming"] = apply_reviewed_school_fixtures(games, teams, evidence[gender], today)
    recovered_gaps["explicit_league_flags"] = apply_verified_league_labels(games, teams, evidence[gender])
    recovered_flags = recover_conference_flags(games, teams)
    recovered_gaps["verified_puerto_rico_mens_teams"]=pr_teams
    recovered_gaps["verified_puerto_rico_games_added"]=apply_pr_games(teams,games,pr_evidence,gender,today)
    print(gender, "verified schedule recovery", recovered_gaps, recovered_flags)
    # Exact contest metadata enriches venue text, not model home/neutral status.
    from d2_game_venues import enrich as enrich_ncaa_game_venues, place as named_game_venue
    venue_seed_file=DATA/"d2-game-venue-evidence-2026-27.json"
    venue_seed=json.loads(venue_seed_file.read_text()) if venue_seed_file.exists() else {}
    venue_coverage=enrich_ncaa_game_venues(
        gender, list(games.values()), teams, today,
        venue_seed.get(gender, {}) if venue_seed.get("season")==SEASON else {},
        daily=not rapid)
    from d2_school_game_venues import (apply_confirmed_neutral_sites, apply_school_venues,
                                      load_school_venues)
    school_venue_path=DATA/"d2-school-game-venue-evidence-2026-27.json"
    school_venue_source=load_school_venues(school_venue_path)
    neutral_evidence=load_school_venues(DATA/"d2-neutral-site-evidence-2026-27.json")
    fixed_neutral=apply_confirmed_neutral_sites(gender,list(games.values()),neutral_evidence)
    school_venue_coverage=apply_school_venues(gender,list(games.values()),school_venue_source)
    school_venue_coverage["neutral_site_corrections"]=fixed_neutral
    official_event_venue_source=load_school_venues(DATA/"d2-official-event-venues-2026-27.json")
    school_venue_coverage["event_specific"]=apply_school_venues(
        gender,list(games.values()),official_event_venue_source)
    from d2_verified_venue_recovery import (apply_reviewed_site_roles, apply_verified_venue_batch,
                                            load_verified_venue_batch)
    separately_verified_venue_files={
        "near-term-campus":"d2-near-term-campus-venues-2026-27.json",
        "merced-ticket":"d2-merced-ticket-venues-2026-27.json",
        "nmu-ticket":"d2-nmu-ticket-venues-2026-27.json",
        "post746":"d2-post746-verified-venues-2026-27.json",
    }
    for label in ("final-box", "broadcast", "school", "reviewed-more", "official-upcoming", *separately_verified_venue_files):
        path=DATA/separately_verified_venue_files.get(label,f"d2-{label}-venue-backfill-2026-27.json")
        if path.exists():
            school_venue_coverage[label]=apply_verified_venue_batch(
                gender,list(games.values()),load_verified_venue_batch(path))
    from d2_tournament_venue_proofs import patch_tournament_sites
    event_venues=DATA/"d2-tournament-venue-proofs-2026-27.json"
    school_venue_coverage["tournaments"]=patch_tournament_sites(
        gender,games,json.loads(event_venues.read_text()) if event_venues.exists() else {})
    more_venue_evidence=load_verified_venue_batch(DATA/"d2-reviewed-more-venue-backfill-2026-27.json")
    school_venue_coverage["verified_role_corrections"]=apply_reviewed_site_roles(
        gender,list(games.values()),more_venue_evidence)
    audited_neutral_finals=load_verified_venue_batch(DATA/"d2-audited-neutral-finals-2026-27.json")
    school_venue_coverage["audited_neutral_finals"]=apply_reviewed_site_roles(
        gender,list(games.values()),audited_neutral_finals,prior.get("games",[]))
    # Ratings start at 1500 on every new season; only NCAA verified DII-v-DII finals count.
    rating={key:1500.0 for key in teams}
    wins={key:0 for key in teams};losses={key:0 for key in teams}
    corrections_file=DATA/"d2-boxscore-sources-2026-27.json"
    if corrections_file.exists():
        reconcile_verified_scores(games,json.loads(corrections_file.read_text()),gender)
    from d2_verified_site_orientation import apply_orientation
    orientation_path=DATA/"d2-exact-home-away-review-2026-27.json"
    if orientation_path.exists():
        school_venue_coverage["verified_home_away_orientation"]=apply_orientation(
            gender,games,prior.get("games",[]),json.loads(orientation_path.read_text()),
            dt.datetime.now(dt.timezone.utc))

    # Accept fitted parameters ONLY after a real, season-isolated NCAA
    # historical backtest with disjoint validation and unseen test segments.
    # If the archive was unavailable, retain clearly provisional settings.
    k=20.0;home_edge=65.0
    calibration=None
    calibration_path=DATA/"d2-elo-parameters-2026-27.json"
    if calibration_path.exists():
        try:
            source=json.loads(calibration_path.read_text())
            candidate=source.get(gender,{})
            if (source.get("schema")==1 and source.get("season")==SEASON
                and source.get("historical_source_season")=="2025-26"
                and candidate.get("no_previous_year_rating_carryover") is True
                and candidate.get("sample_games",0)>=500
                and candidate.get("validation_games",0)>=100
                and candidate.get("test_games",0)>=100
                and 8<=float(candidate["k"])<=40
                and 0<=float(candidate["home_elo_edge"])<=130):
                k=float(candidate["k"])
                home_edge=float(candidate["home_elo_edge"])
                calibration=candidate
        except (ValueError,KeyError,TypeError,OverflowError):
            pass
    model_status=("historically fitted on verified 2025-26 NCAA DII finals; independent 2026-27 reset"
                  if calibration else "provisional coefficients; historical calibration not completed")
    finals=0
    for game in sorted(games.values(),key=game_sort_key):
        a,h=game["away"],game["home"]
        if a not in rating or h not in rating or not game.get("elo_eligible") or teams[a].get("not_eligible_for_dii_elo") or teams[h].get("not_eligible_for_dii_elo"):
            # Cross-division opponents and uncertain memberships must not
            # receive bogus win probabilities.
            for field in ("pregame_elo_away","pregame_elo_home","pred_home_pct",
                          "elo_change_home","elo_change_away"):
                game.pop(field,None)
            continue
        match_edge=0.0 if game.get("neutral") else home_edge
        expectation=1/(1+10**((rating[a]-rating[h]-match_edge)/400))
        game["pregame_elo_away"]=round(rating[a],1)
        game["pregame_elo_home"]=round(rating[h],1)
        game["pred_home_pct"]=round(100*expectation,1)
        game["forecast_model_status"]=model_status
        if game["status"]!="final":
            game.pop("elo_change_home",None)
            game.pop("elo_change_away",None)
            continue
        if game.get("away_score") is None or game.get("home_score") is None:
            continue
        outcome=1 if game["home_score"]>game["away_score"] else 0
        movement=k*(outcome-expectation)
        game["elo_change_home"]=round(movement,1)
        game["elo_change_away"]=round(-movement,1)
        rating[h]+=movement;rating[a]-=movement
        if outcome:wins[h]+=1;losses[a]+=1
        else:wins[a]+=1;losses[h]+=1
        finals+=1
    for key,t in teams.items():
        t["elo"]=round(rating[key],1);t["w"]=wins[key];t["l"]=losses[key]
    from d2_team_venues import apply_team_venues
    team_venue_path=DATA/"d2-team-venue-evidence-2026-27.json"
    team_venue_json=json.loads(team_venue_path.read_text()) if team_venue_path.exists() else {}
    team_venue_counts=apply_team_venues(teams,team_venue_json,gender)
    from d2_verified_records import publish_overall_records
    from d2_cross_division_games import collect as collect_outside_games
    outside_evidence_path=DATA/"d2-cross-division-2026-27.json"
    outside_evidence=json.loads(outside_evidence_path.read_text()) if outside_evidence_path.exists() else {}
    outside_teams,outside_games=collect_outside_games(teams,games,outside_evidence,gender,today)
    publish_overall_records(teams, games.values(), outside_games)
    ordered=sorted(teams.values(),key=lambda v:v["name"].lower())
    allgames=sorted(games.values(),key=lambda v:(v["date"],v["id"]))
    quality={"status":("DIRECTORY ONLY — NCAA game feed is empty; schedules, records and Elo changes pending" if not allgames
                       else "PARTIAL — 2026-27 DII membership, dates and schedules require school-level verification"),
        "dates_requested":len(days),"dates_fetched":successful,"dates_failed":len(errors),
        "sample_errors":errors[:5],"verified_dii_finals":finals,"programs_found":len(ordered),
        "official_contests_available":ingestion["added"]+ingestion["updated"]+ingestion["confirmed_duplicate"]>0,
        "ncaa_ingestion":ingestion,
        "ncaa_identity_recovery":({**verified_identities,"start":start.isoformat(),"end":end.isoformat(),
             "days_checked":successful,"days_requested":len(days),"days_with_ncaa_finals":dates_with_ncaa_finals,
             "finals_added":added_finals,"fixtures_upgraded_to_final":upgraded_finals,
             "scan_completed":successful*100>=len(days)*95 and dates_with_ncaa_finals>0,
             "last_attempt":today.isoformat()}
             if recovery else prior_identity),
        "verified_tournament_games":sum(1 for g in allgames if g.get("source")=="official tournament organizer"),
        "verified_tournament_source":tournament_source,
        "verified_tournament_cross_date_duplicates_removed":tournament_date_aliases,
        "verified_tournament_cross_date_aliases":sum(len(g.get("game_id_aliases") or [])
            for g in allgames if g.get("source")=="official tournament organizer"),
        "verified_other_openers":sum(1 for g in allgames if str(g.get("id","")).startswith("d2opening-2026-")),
        "verified_holiday_fixtures":sum(1 for g in allgames if str(g.get("id","")).startswith("d2holiday-2026-")),
        "verified_holiday_source":holiday_source,
        "other_openers_provenance":"Official university athletics results, game-by-game source URLs",
        "directory_source":directory_source,"directory_error":directory_error,
        "official_logo_index":logo_quality,
        "school_color_coverage":color_quality,
        "membership_certified":False,
        "membership_review":membership_quality,
        "official_school_grid_recovery":school_grid_quality,
        "verified_lsc_directory_recovery":verified_lsc_directory,
        "official_cwu_tipoff_broadcasts":official_broadcasts,
        "official_other_schedule_broadcasts":extra_broadcasts,
        "official_midwest_tipoff_broadcasts":midwest_broadcasts,
        "official_gsc_schedule_reconciliation":gsc_quality,
        "official_gsc_venue_evidence":gsc_venue_quality,
        "official_ncaa_game_venues":venue_coverage,
        "official_school_game_venues":school_venue_coverage,
        "official_team_locations_and_arenas":team_venue_counts,
        "official_cacc_schedule_reconciliation":cacc_quality,
        "official_psac_schedule_reconciliation":psac_quality,
        "official_lackawanna_calendar":guest_calendar_quality,
        "official_psac_temporary_home_venues":psac_venue_quality,
        "official_gliac_schedule_reconciliation":gliac_quality,
        "official_gliac_university_venue_evidence":gliac_venue_quality,
        "official_rmac_schedule_reconciliation":rmac_quality,
        "official_nsic_schedule_reconciliation":nsic_quality,
        "official_carolinas_schedule_reconciliation":carolinas_quality,
        "official_gac_schedule_reconciliation":gac_quality,
        "official_pbc_schedule_reconciliation":pbc_quality,
        "official_ne10_schedule_reconciliation":ne10_quality,
        "official_siac_schedule_reconciliation":siac_quality,
        "official_sac_schedule_reconciliation":sac_quality,
        "official_glvc_schedule_reconciliation":glvc_quality,
        "official_ecc_schedule_reconciliation":ecc_quality,
        "official_gmac_schedule_reconciliation":gmac_quality,
        "official_miaa_schedule_reconciliation":miaa_quality,
        "official_ccaa_men_schedule_reconciliation":ccaa_men_quality,
        "official_mec_men_schedule_reconciliation":mec_men_quality,
        "official_ssc_schedule_reconciliation":ssc_quality,
        "official_pwc_schedule_reconciliation":pwc_quality,
        "official_lsc_men_schedule_reconciliation":lsc_quality,
        "official_ecc_men_schedule_reconciliation":ecc_men_quality}
    # A complete DATE scan is not certification of every school schedule.
    previous=(prior.get("quality") or {}).get("full_season_scan")
    if bootstrap:
        scan={"as_of":dt.datetime.now(dt.timezone.utc).isoformat(),
              "start":start.isoformat(),"end":end.isoformat(),
              "dates_requested":len(days),"dates_fetched":successful,
              "dates_failed":len(errors),
              "completed":len(days)>=150 and successful>=int(len(days)*0.95),
              "schedules_certified":False}
    else:
        scan=previous or {"completed":False,"schedules_certified":False}
    quality["full_season_scan"]=scan
    # Explicit schedule-field coverage. A fixture is not a completed team
    # schedule, and a blank venue is not a verified home-court location.
    schedule_counts={ident:0 for ident in teams}
    for g in allgames:
        for ident in (g["away"],g["home"]):
            if ident in schedule_counts:schedule_counts[ident]+=1
    missing_schools=sorted((teams[k]["name"] for k,n in schedule_counts.items() if n==0))
    # Match whole placeholder words, not the "tba" inside "Basketball".
    arena_present=sum(bool(named_game_venue(g.get("venue"))) for g in allgames)
    network_present=sum(bool(g.get("network")) and str(g.get("network")).strip().lower()
        not in ("tba","unknown","none") for g in allgames)
    quality["field_coverage"]={
        "fixture_records":len(allgames),
        "schools_with_at_least_one_fixture":len(teams)-len(missing_schools),
        "schools_with_no_published_fixtures":len(missing_schools),
        "schools_with_no_fixture_examples":missing_schools[:12],
        "games_with_named_venue":arena_present,
        "games_without_confirmed_venue":len(allgames)-arena_present,
        "games_with_verified_tipoff":sum(bool(g.get("start_time")) for g in allgames),
        "games_with_stream_link":sum(bool(g.get("stream_url")) for g in allgames),
        "games_with_network":network_present,
        "games_without_network":len(allgames)-network_present,
        "distinct_game_dates":len({g["date"] for g in allgames}),
        "schedule_certified":False,
        "notes":"Partial coverage; school-level schedule and venue certification remain outstanding"
    }
    snapshot_at=dt.datetime.now(dt.timezone.utc)
    mens_forecasts=publish_mens_forecasts(games,teams,prior,snapshot_at,k,home_edge) if gender=="men" else None
    payload={"season":SEASON,"gender":gender,"division":"II","team_target":298,"starting_elo":1500,
        "as_of":snapshot_at.isoformat(),"source":"NCAA official GraphQL; ncaa-api mirror fallback",
        "model":{"name":"USRS RETRO","starting_elo":1500,"k":k,"home_elo_edge":home_edge,
            "status":model_status,"calibrated":bool(calibration),
            "historical_sample_games":calibration.get("sample_games",0) if calibration else 0,
            "historical_source_season":"2025-26" if calibration else None},
        "quality":quality,"teams":ordered,"games":allgames,
        "outside_dii":{"teams":list(outside_teams.values()),"games":outside_games}}
    if mens_forecasts is not None:
        payload["model"]["mens_game_forecasts"]=mens_forecasts
    if excluded_charleston or prior.get("quality",{}).get("cross_division_identity_quarantine"):
        quality["cross_division_identity_quarantine"]=excluded_charleston or prior["quality"]["cross_division_identity_quarantine"]
    for key in ("retro_efficiency","boxscore_attempts","boxscore_coverage"):
        if key in prior:
            payload[key]=prior[key]
    # In rapid game-day mode, record only real changes. This avoids dozens
    # of timestamp-only Git commits, needless redeploys, and write conflicts
    # with other league newspapers that share this public repository.
    # The regular daily run still publishes its fresh source-health audit.
    if (live and prior and not recovery and not ledger_changed(prior,ordered,allgames)
            and prior.get("outside_dii")==payload["outside_dii"]):
        print(gender,"live refresh checked",successful,"days without material data changes")
        return
    tmp=output.with_suffix(".json.tmp");tmp.write_text(json.dumps(payload,ensure_ascii=False,separators=(',',':'))+"\n");tmp.replace(output)
    print(gender,json.dumps(quality),source_counts)
def main():
    parser=argparse.ArgumentParser()
    flags=parser.add_mutually_exclusive_group()
    flags.add_argument("--bootstrap",action="store_true",help="Full 180-day season source scan")
    flags.add_argument("--live",action="store_true",help="Lean game-day refresh, two days back and ahead")
    parser.add_argument("--scores-only",action="store_true",help="Publish source-validated score data without historical enrichment")
    parser.add_argument("--boxscore-backfill",action="store_true",help="Larger one-time bounded season box-score scan")
    args=parser.parse_args()
    crosswalk=json.loads((DATA/"d2-ncaa-identity-aliases-2026-27.json").read_text())
    for gender in ("men","women"):
        update(gender,bootstrap=args.bootstrap,live=args.live)
        if args.scores_only:continue
        path=DATA/f"d2-{gender}-{SEASON}.json"
        try:
            coverage,report=publish_boxscores(path,crosswalk,dt.datetime.now(ZoneInfo("America/New_York")),
                                             budget=1200 if args.boxscore_backfill else 130 if args.live else 425,
                                             duration=850 if args.boxscore_backfill else 155 if args.live else 500,
                                             conference_fallback=not args.live)
        except (OSError, ValueError) as error:
            # Do not block verified score/fixture publication on boxscore issues.
            print(gender,"RETRO efficiency collection unavailable:",error)
        else:
            print(gender,"Verified box-score coverage:",json.dumps(coverage))
            print(gender,"RETRO efficiency:",report["verified_boxes"],"/",report["verified_finals"],
                  "matched finals;",report["rated_teams"],"rated schools; national ranks:",report["national_ranks"])
if __name__=="__main__":main()
