#!/usr/bin/env python3
"""Build source-linked congressional dossiers without inferring election winners.

Offline: supply captured evidence using --inputs; --refresh fetches the named public
inputs first. Only the current chamber rosters confer active membership.
"""
import argparse
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timezone
import json
from pathlib import Path
import re
import sys
import unicodedata
from urllib.parse import urlsplit
from urllib.request import Request, urlopen
from xml.etree import ElementTree as ET

SOURCES = {
    "house_roster": "https://clerk.house.gov/xml/lists/MemberData.xml",
    "senate_roster": "https://www.senate.gov/general/contact_information/senators_cfm.xml",
    "service": "https://unitedstates.github.io/congress-legislators/",
    "senate_order": "https://www.senate.gov/senators/Senators1789toPresent.htm",
    "senate_classes": "https://www.senate.gov/about/origins-foundations/senate-and-constitution/senate-classes.htm",
    "senate_elect": "https://employment.senate.gov/2026-senators-elect-resume-collection/",
    "elections": "https://apps.npr.org/2026-election-results/",
    "official_elections": "https://www.fec.gov/introduction-campaign-finance/election-results-and-voting-information/",
    "election_archive": "https://history.house.gov/Institution/Election-Statistics/",
    "district_definition": "https://www.house.gov/representatives/find-your-representative",
}
FEEDS = {
    "house-clerk.xml": SOURCES["house_roster"],
    "senate-roster.xml": SOURCES["senate_roster"],
    "legislators-ghpages.json": SOURCES["service"] + "legislators-current.json",
    "legislators-historical.json": SOURCES["service"] + "legislators-historical.json",
    "npr-house.json": SOURCES["elections"] + "data/house.json",
    "npr-senate.json": SOURCES["elections"] + "data/senate.json",
}
START = "2027-01-03"
PRIOR = {"1": 2024, "2": 2020, "3": 2022}
POLITICAL_PARTIES = {"DEM": "D", "GOP": "R", "REP": "R", "R": "R", "D": "D", "NP": "I", "IND": "I", "I": "I", "LIB": "L"}
CURRENT_ID = re.compile(r"^[A-Z][0-9]{6}$")
IMAGE_EXTENSIONS = {"jpg", "jpeg", "png", "webp", "gif"}
STATE_OFFICIAL_PAGES = {}  # Exact direct evidence URLs may be added via the reviewed overlay.

def read(path):
    with path.open(encoding="utf-8") as f:
        return json.load(f)

def write(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    intermediate = path.with_suffix(".tmp")
    intermediate.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n")
    intermediate.replace(path)

def fetch_input(row, folder):
    name, url = row
    req = Request(url, headers={"User-Agent": "SLT-Public-Document-Indexer/1.0", "Accept": "application/json, application/xml, */*"})
    with urlopen(req, timeout=45) as resp:
        raw = resp.read(20_000_001)
    if not 1000 <= len(raw) <= 20_000_000:
        raise ValueError("Unexpected source size: " + url)
    if name.endswith(".json"):
        json.loads(raw)
    else:
        ET.fromstring(raw)
    (folder / name).write_bytes(raw)

def url(value):
    p = urlsplit(value or "")
    if p.scheme == "https" and p.hostname and not p.username and not p.password:
        return value
    return None

def normal(name):
    n = unicodedata.normalize("NFKD", name or "").encode("ascii","ignore").decode().lower()
    n = re.sub(r"\b(jr|sr|ii|iii|iv)\.?\s*$", "", n)
    return re.sub(r"[^a-z0-9]", "", n)

def forms(record):
    n = record.get("name", {})
    if isinstance(n,str):
        parts=n.split()
        return {normal(n), normal(" ".join([parts[0], parts[-1]]))} if parts else set()
    first, last = n.get("first",""), n.get("last","")
    if not first or not last:
        return set()
    return {normal(i) for i in [first + last, first.split()[0] + last, n.get("nickname","")+last if n.get("nickname") else "", n.get("official_full",""), f'{first} {n.get("middle","")} {last}']} - {""}

def person_for_xml(member, chamber, base):
    if chamber == "house":
        n = member.find("member-info")
        member_id = n.findtext("bioguideID","").strip()
        seat = member.findtext("statedistrict","").strip()
        assert re.fullmatch(r"[A-Z]{2}\d{2}",seat), seat
        # Clerk XML publishes Radewagen's state as AS but its district key as AQ00.
        # Use exact identity, and the independent Clerk member profile establishes AS-00.
        if seat == "AQ00" and member_id == "R000600":
            seat = "AS00"
        code = seat[:2] + "-" + seat[2:]
        row = {**base.get(member_id,{}), "id":member_id, "name":n.findtext("official-name"),
               "state":seat[:2],"seat":code,"sort":n.findtext("sort-name"),"party":n.findtext("party") or "?",
               "role":"Resident Commissioner" if seat[:2] == "PR" else "Delegate" if seat[:2] in {"AS","DC","GU","MP","VI"} else "Representative",
               "chamber":chamber, "status":"sitting"}
        phone = re.sub(r"\D","",n.findtext("phone",""))
        if len(phone)==10:
            row["phone"] = "+1"+phone
        row["contact_form"] = f"https://clerk.house.gov/Members/{member_id}" if CURRENT_ID.fullmatch(member_id) else None
        sworn = n.find("sworn-date")
        elected = n.find("elected-date")
        if sworn is not None and re.fullmatch(r"\d{8}", sworn.attrib.get("date","")):
            row["term_sworn"] = datetime.strptime(sworn.attrib["date"],"%Y%m%d").date().isoformat()
        if elected is not None and re.fullmatch(r"\d{8}", elected.attrib.get("date","")):
            row["term_elected"] = datetime.strptime(elected.attrib["date"],"%Y%m%d").date().isoformat()
        names = {normal(n.findtext("firstname","") + n.findtext("lastname","")),normal(n.findtext("official-name"))}
        if not CURRENT_ID.fullmatch(member_id):
            row.update(id=None, name="Vacant House seat", status="vacant")
            row.pop("term_sworn",None)
            row.pop("term_elected",None)
        return row, names - {""}
    member_id=member.findtext("bioguide_id","")
    assert CURRENT_ID.fullmatch(member_id), member_id
    state=member.findtext("state","")
    raw_class=member.findtext("class","").removeprefix("Class ")
    assert raw_class in {"1","2","3","I","II","III"}, raw_class
    cls={"I":"1","II":"2","III":"3"}.get(raw_class,raw_class)
    first,last=member.findtext("first_name",""),member.findtext("last_name","")
    row={**base.get(member_id,{}), "id":member_id,"name":base.get(member_id,{}).get("name") or (first+" "+last).strip(),
         "state":state,"seat":state + " · Class " + {"1":"I","2":"II","3":"III"}[cls], "class":"Class " + {"1":"I","2":"II","3":"III"}[cls],
         "class_number":cls,"sort":last+", "+first,"party":member.findtext("party","?"),"role":"Senator","chamber":chamber,
         "status":"sitting","website":url(member.findtext("website",""))}
    phone = re.sub(r"\D","",member.findtext("phone",""))
    if len(phone)==10:
        row["phone"] = "+1"+phone
    contact=member.findtext("email","")
    if url(contact):
        row["contact_form"]=contact
    elif re.fullmatch(r"[A-Za-z0-9.+_\-]+@[A-Za-z0-9.\-]+\.gov",contact,re.I):
        row["office_email"]=contact
    return row,{normal(first+last),normal(row["name"])}-{""}

def snapshot(profile, horizon):
    terms=[]; calculated=0; last_end=None
    for t in sorted(profile.get("terms",[]),key=lambda t:t["start"]):
        start,end=t.get("start",""),t.get("end","")
        if not start or not end or start>horizon or end<start or t.get("type") not in {"rep","sen"}:
            continue
        chamber={"rep":"house","sen":"senate"}[t["type"]]
        seat=str(t.get("district")) if chamber=="house" and t.get("district") is not None else str(t.get("class",""))
        effective=min(horizon,end)
        if not last_end or effective>last_end:
            counted_start=max(start,last_end or start)
            calculated += max((date.fromisoformat(effective)-date.fromisoformat(counted_start)).days,0)
            last_end=effective
        key=(chamber,t["state"],seat)
        if terms and key==(terms[-1]["chamber"],terms[-1]["state"],terms[-1]["seat"]) and (date.fromisoformat(start)-date.fromisoformat(terms[-1]["end"])).days <= 1:
            terms[-1]["end"]=max(terms[-1]["end"],end)
        else:
            terms.append({"chamber":chamber,"state":t["state"],"seat":seat,"start":start,"end":end})
    return {"periods":terms, "days":calculated if terms else None}

def match(c, state, chamber, names, overlays, candidate_key, profiles):
    override = overlays.get("identities",{}).get(candidate_key)
    if override:
        if not CURRENT_ID.fullmatch(override) or override not in profiles:
            raise ValueError("Bad Bioguide override: " + candidate_key)
        return override
    people = names.get((state,normal(c.get("first","")+c.get("last",""))),set())
    if len(people)==1:
        return next(iter(people))
    return None

def npr_state(state, states):
    name = states.get(state,"")
    return SOURCES["elections"] + re.sub(r"[^a-z]+","-",name.lower()).strip("-")+".html"

def candid(c, *, winner=False):
    name = (c.get("first","")+" "+c.get("last","")).strip()
    share = c.get("percent")
    return {"candidate_id":str(c.get("id") or ""), "name":name, "party":POLITICAL_PARTIES.get(str(c.get("party","")).upper(),c.get("party") or "?"),
            "votes":c.get("votes") if isinstance(c.get("votes"),int) and c.get("votes")>=0 else None,
            "share":round(share*100,3) if isinstance(share,(int,float)) and 0<=share<=1 else None,
            "winner":winner}

def ap_elections(data, chamber, now, current, states, overlay):
    races={}
    pending={}
    for row in data["results"]:
        code=row.get("state"); num=str(row.get("seatNumber",""))
        if code not in states or row.get("test") or not num.isdigit():
            continue
        at_large=(chamber=="house" and code+"-00" in current)
        seat=code + ("-"+("00" if at_large else num.zfill(2)) if chamber=="house" else "-S"+num)
        if seat in races:
            raise ValueError(f"Multiple race records for {seat}; verify stage")
        in_runoff = str(row.get("raceCallStatus","")).casefold()=="runoff"
        explicit=[c for c in row["candidates"] if c.get("winner")=="X"]
        done=(row.get("raceCallStatus")=="Called" and row.get("called") is True and len(explicit)==1)
        winner=explicit[0] if done else None
        status = ("ap-certified" if row.get("certified") is True else "called") if done else ("runoff" if in_runoff else "unresolved")
        remaining = overlay.get("runoffs",{}).get(seat,{}) if not done else {}
        official = overlay.get("race_sources",{}).get(seat) or (
            overlay.get("race_sources",{}).get(code+"-SEN") if chamber=="senate" else None
        ) or overlay.get("race_sources",{}).get(code) or {}
        result={
            "date":"2026-11-03", "stage":row["type"], "status":status, "source":npr_state(code,states),
            "source_name":"Associated Press via NPR", "race_id":str(row.get("id") or ""),
            "candidates":[candid(c,winner=(winner is c)) for c in row["candidates"] if not str(c.get("id","")).startswith("other-") or c.get("votes",0)>0],
            "official":url(official.get("url")) or url(remaining.get("source")) or url(overlay.get("state_election_sources",{}).get(code)),
            "official_name":official.get("source_name"),
            "runoff_date":remaining.get("date"), "runoff_notice":url(official.get("notice")) if remaining else None,
        }
        ts=row.get("updated")
        if isinstance(ts,int):
            result["updated"]=datetime.fromtimestamp(ts/1000,timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
        assert result["candidates"] and result["source"].endswith(".html"), seat
        races[seat]=(result, winner)
        if not winner:
            pending[seat]=result
    return races, pending

def main(args):
    if args.refresh:
        args.inputs.mkdir(parents=True, exist_ok=True)
        with ThreadPoolExecutor(max_workers=6) as pool:
            list(pool.map(lambda item:fetch_input(item,args.inputs),FEEDS.items()))
    base=read(args.current)
    atlas=read(args.atlas)
    overlay=read(args.evidence) if args.evidence.exists() else {}
    now=date.fromisoformat(args.as_of).isoformat()
    hxml=ET.parse(args.inputs/"house-clerk.xml").getroot()
    sxml=ET.parse(args.inputs/"senate-roster.xml").getroot()
    hcongress = hxml.findtext("./title-info/congress-num","")
    if hcongress != "119" or now>= "2027-01-15":
        raise SystemExit("Requires explicit January seat-rollover review; new Congress is not inferred from a date.")
    house_time=datetime.strptime(hxml.attrib["publish-date"],"%B %d, %Y").date().isoformat()
    rosters={}
    trails={}
    state_names={**base["states"]}
    for chamber,people in (("house",hxml.findall("./members/member")),("senate",sxml.findall("member"))):
        for x in people:
            row,of=person_for_xml(x,chamber,base["members"])
            key=row["seat"] if chamber=="house" else row["state"]+"-S"+row["class_number"]
            # Clerk has occasionally used VACANT in the name field despite maintaining a seat node.
            if row["name"] and row["name"].strip().upper() == "VACANT":
                row.update(id=None,status="vacant",name="Vacant House seat")
            assert key not in rosters, key
            rosters[key]=row
            if row["id"]:
                trails[row["id"]]=(row,of)
    # Record formats may omit vacancy rows entirely; the official district atlas supplies seat inventory.
    for key,v in base["house_offices"].items():
        if key not in rosters:
            assert not v.get("member"), f"Official House XML no longer lists occupied seat {key}; review."
            rosters[key]={**v,"id":None,"chamber":"house","name":"Vacant House seat","status":"vacant"}
    assert len(rosters)==541 and sum(r["chamber"]=="senate" for r in rosters.values())==100
    historical=read(args.inputs/"legislators-historical.json")
    active=read(args.inputs/"legislators-ghpages.json")
    geo_history={v["id"]:v for v in atlas["districts"]}
    profiles={}
    normalized=defaultdict(set)
    for p in historical+active:
        mid=p.get("id",{}).get("bioguide")
        if not mid or not CURRENT_ID.fullmatch(mid):
            continue
        states = {t["state"] for t in p.get("terms",[]) if t["end"] >= "2010-01-01"}
        if not states and mid not in trails:
            continue
        profiles[mid]=p
        for st in states:
            for n in forms(p):
                normalized[(st,n)].add(mid)
    for mid,(m,names) in trails.items():
        profiles.setdefault(mid,{"name":m["name"],"terms":[]})
        for n in names | forms(m):
            normalized[(m["state"],n)].add(mid)
    ap_house,pending_h=ap_elections(read(args.inputs/"npr-house.json"),"house",now,rosters,state_names,overlay)
    ap_senate,pending_s=ap_elections(read(args.inputs/"npr-senate.json"),"senate",now,rosters,state_names,overlay)
    assert len(ap_house)==435 and len(ap_senate) in {33,34,35} and set(ap_house)|set(ap_senate) <= set(rosters)
    members={}
    incoming={}
    ev2026={**ap_house,**ap_senate}
    counts=Counter()
    for seat,current in rosters.items():
        iid=current["id"]
        src_key=None
        if seat in ev2026:
            election,winner=ev2026[seat]
            current["election_2026"]=election
            current["election_2026_candidate"]=None
            c_id = "H" if current["chamber"]=="house" else "S"
            for item in election["candidates"]:
                # Match using the atomic names seen in the raw AP evidence, not an unscoped substring.
                candidate_mid=match({"first":item["name"],"last":""},current["state"],current["chamber"],normalized,overlay,c_id+":"+item["candidate_id"],profiles)
                if iid and candidate_mid==iid:
                    current["election_2026_candidate"]=item["candidate_id"]
            if winner is None:
                incoming[seat]={k:current[k] for k in ("state","seat","chamber","role")}
                incoming[seat].update(id=None,name="Runoff pending" if election["status"]=="runoff" else "Result unresolved",status=election["status"],election_2026=election)
                counts["pending"]+=1
                continue
            src_key=c_id+":"+str(winner["id"])
            win_id=match(winner,current["state"],current["chamber"],normalized,overlay,src_key,profiles)
            win_name=(winner["first"]+" "+winner["last"]).strip()
            same=win_id is not None and win_id==iid
            listed_elect=(current["chamber"]=="senate" and normal(win_name)==normal(overlay.get("senate_elect",{}).get(current["state"])))
            incoming[seat]={k:current[k] for k in ("state","seat","chamber","role")}|({"class":current["class"],"class_number":current["class_number"]} if current["chamber"]=="senate" else {})
            incoming[seat].update(id=win_id or ("elect-" + c_id.lower()+"-"+str(winner["id"])),name=trails[win_id][0]["name"] if win_id in trails else win_name,
              bioguide=win_id, party=POLITICAL_PARTIES.get(str(winner.get("party","")).upper(), winner.get("party") or "?"),
              status="returning" if same else ("elect" if election["status"]=="ap-certified" or listed_elect else "projected"),
              election_2026=election,election_2026_candidate=str(winner["id"]),ap_key=src_key,sort=winner["last"]+", "+winner["first"])
            if listed_elect:
                incoming[seat]["elect_source"]=SOURCES["senate_elect"]
            if current["chamber"]=="senate" and winner.get("incumbent") and not same:
                print(f"CHECK changed Senate incumbent ({seat}): {win_name}, old {current['name']}",file=sys.stderr)
            elif current["chamber"]=="house" and winner.get("incumbent") and not same:
                print(f"CHECK changed House incumbent ({seat}): {win_name}, matched {win_id}, old {current['name']}",file=sys.stderr)
        elif current["chamber"]=="senate" or current["state"]=="PR":
            assert iid, seat
            incoming[seat] = {k:v for k,v in current.items() if k!="committees"} | {"status":"continuing","bioguide":iid}
        else:
            delegate = next((v for v in overlay.get("delegates",[]) if v["state"]==current["state"]),None)
            if delegate:
                c={"first":delegate["name"],"last":""}
                src_key="delegate:"+delegate["state"]
                win_id=delegate.get("bioguide") or match(c,current["state"],"house",normalized,overlay,src_key,profiles)
                same=win_id is not None and win_id==iid
                result={"date":"2026-11-03","stage":"General","status":delegate["status"],"source":url(delegate["source"]),
                        "source_name":delegate["source_name"], "official":url(delegate.get("official")), "vote_note":delegate.get("vote_note"), "candidates": [{
                            "candidate_id":src_key, "name":delegate["name"],"party":delegate["party"],"votes":delegate.get("votes"),
                            "share":round(delegate["share"]*100,3) if isinstance(delegate.get("share"),(int,float)) else None,"winner":True,
                        }]}
                incoming[seat] = {k:current[k] for k in ("state","seat","chamber","role")} | {
                    "id":win_id or "elect-d-"+delegate["state"].lower(), "bioguide":win_id, "name":delegate["name"],
                    "party":delegate["party"], "ap_key":src_key, "status":"returning" if same else "elect" if delegate["status"]=="certified" else "projected",
                    "election_2026":result,"election_2026_candidate":src_key
                }
                current["election_2026"]=result
                current["election_2026_candidate"]=src_key if same else None
            else:
                incoming[seat]={k:current[k] for k in ("state","seat","chamber","role")}
                incoming[seat].update(id=None,name="Result not yet verified",status="unresolved")
                counts["pending"]+=1

    for is_incoming, roster in ((False,rosters),(True,incoming)):
        for seat, s in roster.items():
            mid=s.get("id")
            if not mid:
                continue
            official_id=s.get("bioguide",mid if CURRENT_ID.fullmatch(mid) else None)
            result_profile=snapshot(profiles.get(official_id,{}),now)
            periods=result_profile["periods"]
            portrait_info=overlay.get("portraits",{}).get(official_id or "")
            if not portrait_info and official_id not in trails:
                portrait_info=overlay.get("portraits",{}).get(s.get("ap_key") or "")
            if portrait_info:
                src=url(portrait_info.get("url"))
                credit=url(portrait_info.get("source"))
                if not src or not credit:
                    raise ValueError(f"Portrait without HTTPS evidence {mid}")
                portrait_info={**portrait_info,"url":src,"source":credit}
            if official_id and not portrait_info:
                # Clerk Portraits for sitting House members. Congress.gov portrait links use the exact Bioguide ID.
                official_house=bool(trails.get(official_id) and trails[official_id][0]["chamber"]=="house")
                portrait_info={"url":f"https://clerk.house.gov/images/members/{official_id}.jpg" if official_house else f"https://www.congress.gov/img/member/{official_id.lower()}_200.jpg",
                               "fallback":f"https://www.congress.gov/img/member/{official_id.lower()}_200.jpg" if official_house else None,
                               "source":f"https://clerk.house.gov/Members/{official_id}" if official_house else f"https://www.congress.gov/member/{official_id}",
                               "credit":"Office of the House Clerk" if official_house else "Congress.gov"}
            if not is_incoming and not periods and s.get("term_sworn") and s["term_sworn"] <= now:
                periods=[{"chamber":s["chamber"],"state":s["state"],"seat":seat[-2:],"start":s["term_sworn"],"end":START}]
                result_profile={"periods":periods,"days":(date.fromisoformat(now)-date.fromisoformat(s["term_sworn"])).days,"limited":True}
            member=members.setdefault(mid, {"bioguide":official_id,"service":result_profile,"portrait":portrait_info})
            if not member.get("portrait") and portrait_info:
                member["portrait"]=portrait_info
            if is_incoming:
                member["incoming_seat"]=seat
            else:
                member["current_seat"]=seat
                if seat in geo_history:
                    prev=geo_history[seat].get("2024_house_result_on_prior_boundaries") or {}
                    independent_match=normal(prev.get("winner","")) in forms(s) or (official_id in profiles and normal(prev.get("winner","")) in forms(profiles[official_id]))
                    if independent_match and prev.get("source_url"):
                        vote_count=prev.get("dem_votes") if prev.get("party")=="D" else prev.get("rep_votes") if prev.get("party")=="R" else None
                        if vote_count is not None and prev.get("total_votes",0)>0:
                            member["prior_election"]={"year":2024,"votes":vote_count,"share":round(vote_count/prev["total_votes"]*100,2),
                                "name":prev["winner"].title(),"source":url(prev["source_url"]),"source_name":"Election Data / district archive","official":SOURCES["election_archive"],
                                "prior_boundaries":not bool(prev.get("same_2026_geography"))}
                elif s["chamber"]=="senate":
                    year=PRIOR[s["class_number"]]
                    member["prior_election"]={"year":year,"source":SOURCES["election_archive"],"source_name":"Office of the House Clerk official election archive"}
    coverage={
        "current_people":sum(bool(r["id"]) for r in rosters.values()), "current_house_voting":sum(r["role"]=="Representative" and bool(r["id"]) for r in rosters.values()),
        "current_senate":sum(r["chamber"]=="senate" and bool(r["id"]) for r in rosters.values()),
        "current_vacancies":sum(not r["id"] for r in rosters.values()), "incoming_house_voting_named":sum(r["role"]=="Representative" and bool(r["id"]) for r in incoming.values()),
        "incoming_house_unresolved":sum(r["role"]=="Representative" and not r["id"] for r in incoming.values()),"incoming_house_delegates_named":sum(r["chamber"]=="house" and r["role"]!="Representative" and bool(r["id"]) for r in incoming.values()),
        "incoming_senate_named":sum(r["chamber"]=="senate" and bool(r["id"]) for r in incoming.values()),
        "incoming_ap_certified":sum(r.get("election_2026",{}).get("status")=="ap-certified" and bool(r["id"]) for r in incoming.values()),
        "incoming_race_called_uncertified":sum(r.get("election_2026",{}).get("status")=="called" and bool(r["id"]) for r in incoming.values()),
        "current_service_periods":sum(bool(members[r["id"]]["service"]["periods"]) for r in rosters.values() if r.get("id")),
        "current_portrait_sources":sum(bool(members[r["id"]]["portrait"]) for r in rosters.values() if r.get("id")),
        "incoming_portrait_sources":sum(bool(members[r["id"]]["portrait"]) for r in incoming.values() if r.get("id")),
    }
    election_records={}
    for roster in (rosters,incoming):
        for seat,row in roster.items():
            election=row.pop("election_2026",None)
            if election:
                if seat in election_records and election_records[seat]!={k:v for k,v in election.items() if v is not None}:
                    raise ValueError(f"Conflicting congressional results for {seat}")
                election_records[seat]={k:v for k,v in election.items() if v is not None}
                row["election_key"]=seat
            # The independent member records bundle provides committee snapshots.
            row.pop("committees",None)
    states=state_names
    data={"schema":1,"generated":now,"current_congress":119,"incoming_congress":120,
        "roster_dates":{"house":house_time,"senate":now},"incoming_term":START,"coverage":coverage,"states":states,
        "current":rosters,"incoming":incoming,"profiles":members,"elections":election_records,"sources":SOURCES}
    if args.prior and args.prior.exists():
        last=read(args.prior)
        for key in ("incoming_house_voting_named","incoming_senate_named","incoming_house_delegates_named"):
            if last.get("coverage",{}).get(key,0)>coverage[key]:
                raise ValueError(f"Source would shrink verified coverage ({key}); manual review required")
        for key,record in last.get("profiles",{}).items():
            if not key.startswith("elect-") or key in members:
                continue
            seat=record.get("incoming_seat")
            if incoming.get(seat,{}).get("id") and incoming[seat].get("ap_key")==last.get("incoming",{}).get(seat,{}).get("ap_key"):
                data.setdefault("aliases",{})[key]=incoming[seat]["id"]
        data.setdefault("aliases",{}).update({old:new for old,new in last.get("aliases",{}).items() if new in members})
    print(json.dumps(coverage,indent=2))
    write(args.output,data)
if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--inputs",type=Path,default=Path(".cache/congress-dossiers"))
    p.add_argument("--current",type=Path,default=Path("data/politics-member-records.json"))
    p.add_argument("--atlas",type=Path,default=Path("politics-house-atlas.json"))
    p.add_argument("--evidence",type=Path,default=Path("data/politics-congress-dossier-evidence.json"))
    p.add_argument("--as-of",default=datetime.now(timezone.utc).date().isoformat())
    p.add_argument("--output",type=Path,default=Path("data/politics-congress-dossiers.json"))
    p.add_argument("--prior",type=Path,default=Path("data/politics-congress-dossiers.json"))
    p.add_argument("--refresh",action="store_true")
    main(p.parse_args())
