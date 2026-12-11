#!/usr/bin/env python3
"""Add a reviewed editorial wave to staged district shards without replacing existing desks."""
from __future__ import annotations
import argparse, json, re, sys
from collections import Counter
from copy import deepcopy
from pathlib import Path
from urllib.parse import urlsplit

BOUNDARIES={
    "AK-00": ("Alaska","U.S. Census · 120th Congress outline, statewide at-large seat","https://www.census.gov/programs-surveys/decennial-census/about/rdo/congressional-districts.html"),
    "IN-02": ("Indiana","U.S. Census · 120th Congress congressional maps","https://www.census.gov/programs-surveys/decennial-census/about/rdo/congressional-districts.html"),
    "FL-09": ("Florida","Florida Legislature · enacted 120th Congress district maps","https://www.edr.state.fl.us/Content/redistricting/2026redistricting/congressional.cfm"),
}
RECORD_FIELDS=("body","jurisdiction","title","source","href","date","status","state","time","timeZone",
               "context","agendaHref","decisionHref","recordLabel","agendaLabel","decisionLabel")
CAMPUS_FIELDS=("campus","city","title","date","href","source","track","context","related","eventDate","status")
LOCAL_FRONT={
    "IA-02": ("Iowa","Northeast Iowa Newsroom","Cedar Rapids and Dubuque","https://www.kcrg.com/news/","KCRG-TV9","Local television newsroom"),
    "IA-04": ("Iowa","Northwest Iowa Newsroom","Northwest Iowa","https://www.ktiv.com/news/","KTIV","Local television newsroom"),
    "MN-08": ("Minnesota","Northeast Minnesota Newsroom","Duluth and the Northland","https://www.northernnewsnow.com/news/","Northern News Now","Local television newsroom"),
    "WA-05": ("Washington","Eastern Washington Newsroom","Spokane and eastern Washington","https://www.spokesman.com/","The Spokesman-Review","Newspaper"),
}
KNOWN_GOLDSTANDARDS={"IN-03"}

def read(path):
    return json.loads(path.read_text())

def url_key(url):
    raw=urlsplit(url)
    return (raw.netloc.lower().removeprefix("www."),raw.path.rstrip("/"),raw.query,
            raw.fragment if raw.fragment.startswith("page=") else "")

def add_distinct(rows, new, key):
    seen={key(r) for r in rows}
    for row in new:
        k=key(row)
        if k not in seen:
            rows.append(row)
            seen.add(k)

def shortlist(t):
    # Prefer local follow-through first, then separately dated agency award,
    # retaining at most one lead to avoid a wall of nearly identical funding items.
    kinds={x["type"] for x in t["rows"]}
    return (int("Local project record" in kinds),int("Agency award" in kinds),len(kinds),t["id"])

def write(path,d):
    path.write_text(json.dumps(d,ensure_ascii=False,separators=(",",":"))+"\n")

def assemble(base, out, inputs):
    only=read(base/"index.json")
    original_index=deepcopy(only)
    states={file.stem:read(file) for file in base.glob("*.json") if file.stem!="index"}
    original=deepcopy(states)
    baseline={seat:row for state in original.values() for seat,row in state['districts'].items()}
    districts={seat:row for state in states.values() for seat,row in state['districts'].items()}
    if set(districts)!=set(only["districts"]) or len(districts)!=435:
        raise ValueError("Canonical 435-seat candidate base required")
    civic=read(inputs/"civic.json")
    campus=read(inputs/"campus.json")
    airports=read(inputs/"airports.json")
    regional=read(inputs/"regional.json")
    supplemental_path=inputs/"publisher-local.json"
    if supplemental_path.is_file():
        wire=read(supplemental_path)
        for seat, item in wire["districts"].items():
            if seat in KNOWN_GOLDSTANDARDS:continue
            state,label,local,href,publisher,kind=LOCAL_FRONT[seat]
            today=max(row.get("collected_at","")[:10] for row in item["articles"])
            records=[]
            for row in item["articles"]:
                if (row.get("district_id")!=seat or row.get("scope")!="local" or row.get("source_kind")!="publisher" or
                    row.get("match_reason")!="verified_district_geography" or row.get("geography_vintage")!="120th Congress" or
                    not row.get("geography_proof")):
                    raise ValueError(f"An article has insufficient original publisher or current-map proof for {seat}")
                article=dict(scope="local",title=row["title"],source=row["source"],date=row["published_local_date"],
                    place=row["geography"],href=row["url"],kind="newspaper" if kind=="Newspaper" else "Local reporting",
                    geographyProof=row["geography_proof"])
                if "byline" in row:article["source"]+=" · "+row["byline"]
                if row.get("access"):article["access"]=row["access"]
                records.append(article)
            fresh=dict(label=label,localLabel=local,stateLabel=state,
                deck="Original reporting from verified places within this congressional district. This edition is a selected source collection, not a complete local feed.",
                checked=today,
                boundary=dict(label="U.S. Census · 120th Congress geography used for matching these reports",
                    href=item["articles"][0]["geography_proof"][0]),rows=records,
                publishers=[dict(name=publisher,area=local,href=href,kind=kind)])
            regional["districts"][seat]=fresh
    port=read(inputs/"port-richey.json")
    local_path=inputs/"local-timelines.json"
    local_timelines=read(local_path).get("districts",{}) if local_path.is_file() else {}
    if set(local_timelines)-set(districts):raise ValueError("Unknown canonical local timeline seat")
    for seat,timelines in local_timelines.items():
        if seat in KNOWN_GOLDSTANDARDS:continue
        dest=districts[seat]["timelines"]
        seen={x["id"] for x in dest}
        first_national=next((i for i,t in enumerate(dest) if t.get("congress")),len(dest))
        records=[]
        for t in timelines:
            if t["id"] in seen:continue
            assert len(set(url_key(r["href"]) for r in t["rows"]))==len(t["rows"]) and len(t["rows"])>=2
            assert not t.get("congress") and t.get("scope") and t.get("title")
            records.append(t)
            seen.add(t["id"])
        dest[first_national:first_national]=records
    for source in (civic,campus,airports,regional):
        if set(source["districts"])-set(districts):raise ValueError("Unknown canonical district in input")
    for seat, d in civic["districts"].items():
        if seat in KNOWN_GOLDSTANDARDS:continue
        dest=districts[seat]["decisions"]
        add_distinct(dest["rows"],[{k:x[k] for k in RECORD_FIELDS if k in x} for x in d["rows"]],
                     lambda x:(url_key(x["href"]),x["title"].casefold()))
        if civic.get("verifiedThrough"):dest["checked"]=max(dest.get("checked",""),civic["verifiedThrough"])
    # Add separately reviewed October roll-call minutes, not the pending December agenda items.
    port_direct=[r for r in port["rows"] if r["body"].startswith("Port Richey") and r["state"]=="decided"]
    for row in port_direct:
        row["jurisdiction"]=row.get("jurisdiction") or row["place"]
    add_distinct(districts["FL-12"]["decisions"]["rows"],[{k:r[k] for k in RECORD_FIELDS if k in r} for r in port_direct],
                 lambda x:(url_key(x["href"]),x["title"].casefold()))
    f=states["fl"]
    for g in port["sources"]:
        if not g["name"].startswith("Port Richey"):continue
        key="fl-12-port-richey-council"
        f["governmentSources"][key]={k:g[k] for k in ("coverageLevel","href","jurisdiction","name","type")}
        add_distinct(districts["FL-12"]["decisions"]["sourceIds"],[{"id":key,"overlap":g["overlap"]}],lambda r:r["id"])
    for seat, rows in campus["districts"].items():
        if seat in KNOWN_GOLDSTANDARDS:continue
        d=districts[seat]["campus"]
        # An explicitly located event goes to the supplied seat even if IPEDS
        # locates that university's headquarters in a different district.
        add_distinct(d["rows"],[{k:x[k] for k in CAMPUS_FIELDS if k in x} for x in rows],
                     lambda x:url_key(x["href"]))
        if campus.get("checked"):d["checked"]=max(d.get("checked",""),campus["checked"])
    for seat, region in regional["districts"].items():
        if seat in KNOWN_GOLDSTANDARDS:continue
        if seat in BOUNDARIES and "boundary" not in region:
            label,boundary,href=BOUNDARIES[seat]
            region.update(stateLabel=label,boundary={"label":boundary,"href":href})
        if "regional" in districts[seat]:
            old=districts[seat]["regional"]
            add_distinct(old["rows"],region["rows"],lambda x:url_key(x["href"]))
            add_distinct(old.setdefault("publishers",[]),region.get("publishers",[]),lambda x:url_key(x["href"]))
            old["checked"]=max(old.get("checked",""),region["checked"])
        else:districts[seat]["regional"]=region
    projects=[]
    for seat, timelines in airports["districts"].items():
        if seat in KNOWN_GOLDSTANDARDS:continue
        d=districts[seat]["timelines"]
        if not timelines or any(t["id"].startswith("local-cpf-fy26-") for t in d):continue
        candidate=max(timelines,key=shortlist)
        site=candidate.pop("siteVerification")
        if site["district119"]!=seat or site["district120"]!=seat:
            raise ValueError(f"Ambiguous 119th/120th location for {seat}")
        evidence={"district119":site["district119"],"district120":site["district120"],
                  "faaFacility":site["loc"],"award":any(r["type"]=="Agency award" for r in candidate["rows"])}
        # Keep every existing local story in the front before the new federal
        # funding record, then the existing three nationwide federal files.
        candidate.update(congress=119,projectEvidence=evidence)
        first_national=next((i for i,t in enumerate(d) if t.get("congress")),len(d))
        d.insert(first_national,candidate)
        projects.append((seat,evidence["award"]))
    c=only["coverage"]=dict.fromkeys(only["coverage"],0)
    for k in ("reviewedAirportDistricts","faaAwardDistricts"):c[k]=0
    for state in states.values():
        g=state["governmentSources"]
        for d in state["districts"].values():
            campus=d["campus"];public=d["decisions"];timeline=d["timelines"];regions=d.get("regional",{})
            c["campusDirectories"]+=bool(campus["outlets"])
            c["datedCampus"]+=bool(campus["rows"])
            c["governmentDirectories"]+=bool(public["sourceIds"])
            c["datedDecisions"]+=bool(public["rows"])
            c["documentedTimelines"]+=bool(timeline)
            levels={g[x["id"]]["coverageLevel"] for x in public["sourceIds"]}
            c["verifiedLocalPortals"]+=bool(levels & {"official-homepage","official-agenda","official-minutes"})
            c["agendaOrMinutes"]+=bool(levels & {"official-agenda","official-minutes"})
            c["localTimelines"]+=any(not t.get("congress") for t in timeline)
            c["regionalNewsrooms"]+=bool(regions.get("rows"))
            c["reviewedAirportDistricts"]+=any(t.get("projectEvidence") for t in timeline)
            c["faaAwardDistricts"]+=any(t.get("projectEvidence",{}).get("award") is True for t in timeline)
    paths=[code for code in states if states[code]!=original[code]]
    out.mkdir(exist_ok=True,parents=True)
    for code in paths:write(out/(code+".json"),states[code])
    write(out/"index.json",only)
    # Regression safeguards: previous entries remain unchanged and in order.
    for seat,d in districts.items():
        before=baseline[seat]
        old_ids={t["id"] for t in before["timelines"]}
        assert [t for t in d["timelines"] if t["id"] in old_ids]==before["timelines"],seat
        assert d["decisions"]["rows"][:len(before["decisions"]["rows"])]==before["decisions"]["rows"],seat
        assert d["campus"]["rows"][:len(before["campus"]["rows"])]==before["campus"]["rows"],seat
        if seat in KNOWN_GOLDSTANDARDS:assert d==before
    summary={"stateShards":len(paths),"states":sorted(paths),"civicRows":sum(len(d["decisions"]["rows"])-len(baseline[s]["decisions"]["rows"]) for s,d in districts.items()),
             "newAirportLeads":len(projects),"awardLeads":sum(award for _,award in projects),
             "coverage":c,"priorCoverage":original_index["coverage"]}
    return summary

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base",required=True,type=Path)
    parser.add_argument("--out",required=True,type=Path)
    parser.add_argument("--inputs",required=True,type=Path)
    args=parser.parse_args()
    print(json.dumps(assemble(args.base,args.out,args.inputs),indent=2))
if __name__=="__main__":main()
