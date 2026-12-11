#!/usr/bin/env python3
"""Assemble lazy state shards from original-source district desk inventories."""
from __future__ import annotations

import argparse
from collections import defaultdict
from datetime import date
import json
from pathlib import Path
import re
from urllib.parse import urlsplit

SEAT = re.compile(r"^[A-Z]{2}-\d{2}$")
ID = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
KIND = ("campusDirectories","datedCampus","governmentDirectories","datedDecisions","documentedTimelines","verifiedLocalPortals","agendaOrMinutes","localTimelines")


def read(path):
    if not path:
        return {}
    p=Path(path)
    if not p.is_dir():
        return json.loads(p.read_text())
    merged={"districts":{}}
    for child in sorted(p.glob("*.json")):
        data=json.loads(child.read_text())
        if isinstance(data.get("districts"),dict):
            merged["districts"].update(data["districts"])
            if day(data.get("checked")):merged["checked"]=data["checked"]
    return merged


def array(value):
    return value if isinstance(value,list) else []


def mapping(value):
    return value if isinstance(value,dict) else {}


def day(value):
    if not isinstance(value,str) or not re.fullmatch(r"20\d\d-\d\d-\d\d",value):
        return None
    try:
        return date.fromisoformat(value)
    except ValueError:
        return None


def https(value):
    if not isinstance(value,str) or not value or any(c.isspace() for c in value):
        return False
    try:
        u=urlsplit(value)
        return u.scheme=="https" and bool(u.hostname) and u.username is None and u.password is None
    except ValueError:
        return False


def required(row, names):
    return isinstance(row,dict) and all(isinstance(row.get(k),str) and row[k].strip() for k in names)


def related(rows):
    found=set()
    return [dict(label=x["label"],href=x["href"]) for x in array(rows)
            if required(x,("label",)) and https(x.get("href")) and x["href"] not in found and not found.add(x["href"])]


def campus_story(row):
    if not (required(row,("campus","city","title","source","track")) and day(row.get("date")) and https(row.get("href"))):
        return None
    story={k:row[k] for k in ("campus","city","title","source","track","date","href")}
    for k in ("context","status","eventDate"):
        if isinstance(row.get(k),str) and row[k] and (k!="eventDate" or day(row[k])):
            story[k]=row[k]
    refs=related(row.get("related"))
    if refs:story["related"]=refs
    return story


def decision_row(row):
    if not isinstance(row,dict):
        return None
    row={**row,"jurisdiction":row.get("jurisdiction") or row.get("place")}
    if not required(row,("body","jurisdiction","title","status","source")) or not day(row.get("date")) or not https(row.get("href")):
        return None
    if row.get("state") not in {"scheduled","decided","discussion","cancelled","postponed"}:
        return None
    keys=("body","jurisdiction","title","status","source","date","href","state","time","timeZone",
          "context","agendaLabel","recordLabel","decisionLabel")
    result={k:row[k] for k in keys if isinstance(row.get(k),str) and row[k]}
    for k in ("agendaHref","decisionHref"):
        if https(row.get(k)):result[k]=row[k]
    return result


def timeline(row):
    if not isinstance(row,dict):
        return None
    label=row.get("title")
    if not isinstance(label,str) or not label.strip():
        return None
    key=row.get("id") or ("story-"+str(row.get("billId","")).lower())
    if not isinstance(key,str) or not ID.fullmatch(key) or key=="story-":
        return None
    member=row.get("member")
    member=member.get("name") if isinstance(member,dict) else member
    scope=row.get("scope")
    result=dict(id=key,title=label,rows=[])
    if isinstance(member,str) and member:result["member"]=member
    if isinstance(scope,str) and scope:result["scope"]=scope
    if required(row,("status",)):result["status"]=row["status"]
    if isinstance(row.get("member"),dict) and isinstance(row["member"].get("status"),str):
        result["memberStatus"]=row["member"]["status"]
    if isinstance(row.get("memberVoteFound"),bool):result["memberVoteFound"]=row["memberVoteFound"]
    references=related(row.get("references"))
    if references:result["references"]=references
    seen=set()
    for x in array(row.get("rows")) + array(row.get("events")):
        if not isinstance(x,dict):
            continue
        href=x.get("href") or x.get("url")
        title=x.get("title") or x.get("label")
        if not (https(href) and day(x.get("date")) and isinstance(title,str) and title and isinstance(x.get("source"),str) and x["source"]):
            continue
        if href in seen:
            continue
        seen.add(href)
        kind=x.get("type") or {"vote":"Official House roll call","sponsor":"Official sponsorship",
              "intake":"Introduced bill","law":"Official law"}.get(x.get("kind")) or ("Federal legislative record" if x.get("national") else "Recorded congressional action")
        item=dict(date=x["date"],type=kind,title=title,source=x["source"],href=href)
        note=x.get("context") or x.get("detail")
        if isinstance(note,str) and note:item["context"]=note
        result["rows"].append(item)
    if len(seen)<2:
        return None
    return result


def normalize_government(source):
    if isinstance(source,dict) and source.get("coverageLevel") in {"verified-portal","official-records"}:
        source={**source,"coverageLevel":"official-agenda"}
    if not required(source,("jurisdiction","name","coverageLevel","type")) or not https(source.get("href")):
        return None
    if source["coverageLevel"] not in {"official-agenda","official-minutes","official-homepage","registered-domain"}:
        return None
    result={k:source[k] for k in ("jurisdiction","name","href","coverageLevel","type")}
    if isinstance(source.get("state"),str):result["state"]=source["state"]
    if source.get("linkOnly") is True:result["linkOnly"]=True
    if day(source.get("meetingDate")):result["meetingDate"]=source["meetingDate"]
    return result


def outlet(campus, news):
    if not required(campus,("name","city")):
        return []
    if not https(campus.get("href")) and not https(campus.get("sourceHref")):
        return []
    proof=campus.get("sourceHref")
    explicit=[]
    for row in array(news.get("sources")):
        if not required(row,("label","classification")) or not https(row.get("url")):
            continue
        if row["classification"] not in {"Institutional newsroom","Student newsroom","Official university site"}:
            continue
        references=[]
        if https(row.get("proofUrl")) and row["proofUrl"]!=row["url"]:
            references.append(dict(label="Publisher identity",href=row["proofUrl"]))
        if https(proof) and proof!=row["url"]:
            references.append(dict(label="NCES campus record",href=proof))
        listed=row.get("status")=="directory-listed"
        explicit.append(dict(name=campus["name"]+" · "+row["label"],city=campus["city"],href=row["url"],label=row["classification"],
            description="Directory listing only; current publisher activity has not been verified." if listed else "",related=references))
    href=campus["href"] if https(campus.get("href")) else proof
    if explicit:
        return explicit
    references=[dict(label="NCES campus record",href=proof)] if https(proof) and proof!=href else []
    return [dict(name=campus["name"],city=campus["city"],type=campus.get("type") or "Reporting location",href=href,
                 label="Institution’s official website" if href!=proof else "NCES campus record",related=references)]


def unique(rows, *fields):
    found=set()
    result=[]
    for r in rows:
        if r is None:
            continue
        marker=tuple(r.get(k) for k in fields)
        if marker not in found:
            result.append(r);found.add(marker)
    return result


def dump(path, obj):
    path.write_text(json.dumps(obj,ensure_ascii=False,separators=(",",":"))+"\n")


def build(atlas, communities, campuses, governments, timeline_data, campus_news, checked, curated_government=None, local_timelines=None, regional_newsrooms=None):
    known={r["id"]:r for r in array(atlas.get("districts")) if isinstance(r,dict) and SEAT.fullmatch(r.get("id",""))}
    if len(known)!=435 or len({s[:2] for s in known})!=50:
        raise ValueError("Canonical atlas does not enumerate 435 voting districts in 50 states")
    if not day(checked):
        raise ValueError("A source-check date is required")
    campus_map=mapping(campuses.get("districts"))
    gov_map=mapping(governments.get("districts"))
    curated=mapping(mapping(curated_government).get("districts"))
    gov_sources=mapping(governments.get("governmentSources") or governments.get("sources"))
    gov_rows=mapping(governments.get("decisions"))
    calendar_map=mapping(timeline_data.get("districts"))
    office_map=mapping(timeline_data.get("officeStatus"))
    local_map=mapping(mapping(local_timelines).get("districts"))
    reporting_map=mapping(mapping(regional_newsrooms).get("districts"))
    if set(reporting_map)-set(known):
        raise ValueError("A regional newsroom uses an unknown district seat")
    campus_news=mapping(campus_news.get("byUnitID") or campus_news.get("institutions") or campus_news.get("sources") or campus_news)
    geography=mapping(communities.get("districts"))
    shards={}
    coverage=dict.fromkeys(KIND,0)
    if reporting_map:coverage["regionalNewsrooms"]=0
    for seat in sorted(known):
        state=seat[:2]
        shard=shards.setdefault(state,dict(schema=1,state=state,districts={},governmentSources={}))
        atl=known[seat]
        com=mapping(geography.get(seat))
        boundary=com.get("boundary_vintage") or "120th"
        headline=f"Census boundary: {boundary} Congress."
        if atl.get("2026_boundaries_revised"):
            headline+=" Current member and past election records may use an earlier outline."
        entry=dict(boundaryLabel=headline)
        if seat in reporting_map:
            region=mapping(reporting_map[seat])
            entry["regional"]={k:v for k,v in region.items() if k!="timelineBoundaryNote"}
            if required(region,("timelineBoundaryNote",)):
                entry["timelineBoundaryNote"]=region["timelineBoundaryNote"]
            coverage["regionalNewsrooms"]+=1
        areas=campus_map.get(seat)
        locs=array(areas) if isinstance(areas,list) else array(mapping(areas).get("campuses") or mapping(areas).get("outlets"))
        outlets=[]
        stories=[]
        for campus in locs:
            if not isinstance(campus,dict):
                continue
            ns=mapping(campus_news.get(str(campus.get("unitid",""))))
            outlets.extend(outlet(campus,ns))
            for story in array(ns.get("stories")):
                if isinstance(story,dict):
                    story={**story,"campus":campus.get("name"),"city":campus.get("city")}
                stories.append(campus_story(story))
        for story in array(mapping(areas).get("rows")):stories.append(campus_story(story))
        dirlist=unique(outlets,"name","city","href")
        published=unique(stories,"href")
        entry["campus"]=dict(outlets=dirlist,rows=published)
        if day(campuses.get("checked")):entry["campus"]["checked"]=campuses["checked"]
        if dirlist:coverage["campusDirectories"]+=1
        if published:coverage["datedCampus"]+=1
        municipality=gov_map.get(seat)
        refs=[]
        for ref in (array(municipality) if isinstance(municipality,list) else array(mapping(municipality).get("sourceIds"))):
            key=ref if isinstance(ref,str) else mapping(ref).get("id")
            if not isinstance(key,str) or not key:
                continue
            source=normalize_government(gov_sources.get(key))
            if not source:
                continue
            shard["governmentSources"][key]=source
            overlap=mapping(ref).get("overlap") or mapping(gov_sources.get(key)).get("overlap")
            refs.append(dict(id=key,overlap=overlap if overlap in {"whole","partial","reference-point"} else ""))
        supplements=mapping(curated.get(seat))
        for index,original in enumerate(array(supplements.get("sources"))):
            source=normalize_government(original)
            if not source:continue
            equivalent=next((r["id"] for r in refs if shard["governmentSources"][r["id"]]["href"]==source["href"]),None)
            if equivalent:continue
            key=seat.lower()+"-verified-portal-"+str(index+1)
            shard["governmentSources"][key]=source
            refs.append(dict(id=key,overlap=original.get("overlap","")))
        events=unique([decision_row(r) for r in (array(mapping(municipality).get("rows"))+array(gov_rows.get(seat))+array(supplements.get("rows")))],"title","href")
        entry["decisions"]=dict(sourceIds=unique(refs,"id"),rows=events)
        reviewed=governments.get("checked") or governments.get("asOf") or mapping(curated_government).get("checked")
        if day(reviewed):entry["decisions"]["checked"]=reviewed
        if refs:coverage["governmentDirectories"]+=1
        levels={shard["governmentSources"][r["id"]]["coverageLevel"] for r in refs}
        if levels & {"official-agenda","official-minutes","official-homepage"}:
            coverage["verifiedLocalPortals"]+=1
        if levels & {"official-agenda","official-minutes"}:
            coverage["agendaOrMinutes"]+=1
        if events:coverage["datedDecisions"]+=1
        raw=calendar_map.get(seat)
        national=unique([timeline(x) for x in (array(raw) if isinstance(raw,list) else array(mapping(raw).get("timelines")))],"id")
        for row in national:
            if isinstance(timeline_data.get("congress"),int):row["congress"]=timeline_data["congress"]
        local=unique([timeline(x) for x in array(local_map.get(seat))],"id")
        if local:coverage["localTimelines"]+=1
        entry["timelines"]=unique([*local,*national],"id")
        member=mapping(office_map.get(seat))
        if member.get("status")=="former; seat vacant" and day(member.get("serviceEnded")) and https(member.get("vacancySource")):
            entry["timelineOffice"]={k:member[k] for k in ("name","status","serviceEnded","vacancySource")}
        if entry["timelines"]:coverage["documentedTimelines"]+=1
        shard["districts"][seat]=entry
    provenance=[
        dict(label="Census congressional district boundaries",href="https://www.census.gov/programs-surveys/decennial-census/about/rdo/congressional-districts.html"),
        dict(label="NCES IPEDS / institutional reporting locations",href="https://nces.ed.gov/ipeds/use-the-data"),
        dict(label="Get.gov · public government domain registry",href="https://get.gov/about/data/"),
        dict(label="Clerk of the House · original roll-call votes",href="https://clerk.house.gov/Votes"),
        dict(label="UVM Community News Service · student outlet directory",href="https://github.com/UVM-CCN/student-media-feeds")
    ]
    index=dict(schema=1,districts=sorted(known),checked=checked,coverage=coverage,provenance=provenance)
    return index, shards


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--atlas",default="politics-house-atlas.json")
    p.add_argument("--communities",default="data/politics-district-communities.json")
    p.add_argument("--campuses")
    p.add_argument("--government")
    p.add_argument("--curated-government")
    p.add_argument("--timelines")
    p.add_argument("--local-timelines")
    p.add_argument("--campus-news")
    p.add_argument("--regional-newsrooms",help="Reviewed per-seat publisher articles, as an optional districts mapping")
    p.add_argument("--checked",required=True)
    p.add_argument("--output",default="data/politics-district-national")
    args=p.parse_args()
    index, shards=build(read(args.atlas),read(args.communities),read(args.campuses),read(args.government),read(args.timelines),read(args.campus_news),args.checked,read(args.curated_government),read(args.local_timelines),read(args.regional_newsrooms))
    out=Path(args.output);out.mkdir(parents=True,exist_ok=True)
    dump(out/"index.json",index)
    for state,data in shards.items():dump(out/(state.lower()+".json"),data)
    print(json.dumps(index["coverage"],sort_keys=True))


if __name__=="__main__":
    main()

