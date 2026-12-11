#!/usr/bin/env python3
"""Verify that House district and congressional dossier inputs reach readers."""
import argparse
import json
import re
from datetime import date
from pathlib import Path
from time import sleep
from urllib.parse import urlencode, urlsplit
from urllib.request import Request, urlopen

VOTE_INDEX = "data/politics-vote-history/index.json"
SITE_FILES = (
    "politics.html", "politics-house.html",
    "politics-members.html", "politics-house-district.html",
)
FEEDS = (
    "data/politics-member-records.json",
    "data/politics-congress-dossiers.json",
    "data/politics-district-news.json",
    "data/politics-house-media.json",
)

def require(value, reason):
    if not value:
        raise ValueError(reason)

def read_json(base, path):
    return json.loads((base / path).read_text())


DISTRICT_PROFILES = "data/politics-district-profiles.json"
DISTRICT_ID = re.compile(r"[A-Z]{2}-[0-9]{2}\Z")
SUPPLEMENTAL_DESKS = {"campus", "decisions"}


def is_source_url(value):
    if not isinstance(value, str) or re.search(r"[\s<>]", value):
        return False
    try:
        url = urlsplit(value)
        return url.scheme == "https" and bool(url.hostname) and not url.username and not url.password
    except ValueError:
        return False


def is_day(value):
    if not isinstance(value, str) or not re.fullmatch(r"20[0-9]{2}-[0-9]{2}-[0-9]{2}", value):
        return False
    try:
        date.fromisoformat(value)
        return True
    except ValueError:
        return False


def check_district_desks(base, known):
    if not (base / DISTRICT_PROFILES).is_file():
        return {}
    index = read_json(base, DISTRICT_PROFILES)
    districts = index.get("districts")
    require(index.get("schema") == 1 and isinstance(districts, list) and
            all(isinstance(x, str) and DISTRICT_ID.fullmatch(x) and x in known for x in districts),
            "Bad district profiles index or unknown House district")
    require(len(districts)==len(set(districts)), "Repeated district profile")
    public_checks = {DISTRICT_PROFILES: index}
    for district in districts:
        absolute = f"data/politics-district-profiles/{district.lower()}.json"
        profile = read_json(base, absolute)
        require(profile.get("schema")==1 and profile.get("id")==district, f"Mismatched district profile: {absolute}")
        desks = profile.get("desks", [])
        require(isinstance(desks, list) and all(isinstance(x,str) and x in SUPPLEMENTAL_DESKS for x in desks),
                f"Unknown desk on {district}")
        require(len(desks)==len(set(desks)), f"Repeated desk on {district}")
        # Verify every staged profile and desk, but only download the pilot's
        # full set on the post-deploy HTTP check to keep it bounded as we expand.
        if district=="IN-03":
            public_checks[absolute] = profile
        for desk in desks:
            relative = f"data/politics-district-desks/{district.lower()}-{desk}.json"
            data = read_json(base, relative)
            rows = data.get("rows")
            require(data.get("schema")==1 and data.get("district")==district and is_day(data.get("checked")) and
                    isinstance(rows,list) and len(rows)>0, f"Missing verified district desk records: {relative}")
            seen=set()
            for row in rows:
                require(isinstance(row,dict), f"Bad record in {relative}")
                fields = ("title","source","campus","city") if desk=="campus" else ("title","source","body","jurisdiction","status")
                require(all(isinstance(row.get(x),str) and row[x].strip() for x in fields) and is_source_url(row.get("href")),
                        f"Missing title, local assignment or original HTTPS source in {relative}")
                require((desk=="campus" and not row.get("date")) or is_day(row.get("date")),
                        f"Invalid record date in {relative}")
                require(all(not row.get(key) or is_source_url(row[key]) for key in ("agendaHref","decisionHref")),
                        f"Invalid agenda or decision link in {relative}")
                related=row.get("related",[])
                require(isinstance(related,list) and all(isinstance(x,dict) and isinstance(x.get("label"),str)
                       and x["label"].strip() and is_source_url(x.get("href")) for x in related),
                       f"Invalid cross-reference in {relative}")
                marker=(row["title"].strip().casefold(),row["href"])
                require(marker not in seen, f"Duplicate item in {relative}: {row['title']}")
                seen.add(marker)
            if district=="IN-03":
                public_checks[relative] = data
    return public_checks


def check_national_district_desks(base, known):
    relative = "data/politics-district-national/index.json"
    if not (base / relative).is_file():
        return {}
    index = read_json(base, relative)
    districts = index.get("districts")
    require(index.get("schema")==1 and isinstance(districts,list) and
            set(districts)==set(known) and len(districts)==435 and is_day(index.get("checked")),
            "National local desk index does not match all 435 canonical seats")
    expected = {}
    for seat in districts:
        require(isinstance(seat,str) and DISTRICT_ID.fullmatch(seat), "Bad national district seat")
        expected.setdefault(seat[:2],set()).add(seat)
    require(len(expected)==50,"National local desk index must have 50 state shards")
    coverage = dict.fromkeys(("campusDirectories","datedCampus","governmentDirectories","datedDecisions","documentedTimelines","verifiedLocalPortals","agendaOrMinutes","localTimelines"),0)
    for optional in ("regionalNewsrooms","reviewedAirportDistricts","faaAwardDistricts"):
        if optional in index.get("coverage",{}):coverage[optional]=0
    verification={relative:index}
    for code, seats in sorted(expected.items()):
        path=f"data/politics-district-national/{code.lower()}.json"
        shard=read_json(base,path)
        data=shard.get("districts",{})
        gov=shard.get("governmentSources",{})
        require(shard.get("schema")==1 and shard.get("state")==code and set(data)==seats and isinstance(gov,dict),
                f"National local desk shard must match its state seats: {code}")
        for source_id, source in gov.items():
            require(isinstance(source,dict) and all(isinstance(source.get(k),str) and source[k].strip()
                    for k in ("jurisdiction","name","type")) and is_source_url(source.get("href"))
                    and source.get("coverageLevel") in {"official-agenda","official-minutes","official-homepage","registered-domain"},
                    f"Unverified local source {source_id} in {path}")
        for seat, entry in data.items():
            require(isinstance(entry.get("boundaryLabel"),str) and entry["boundaryLabel"].strip(),
                    f"Unlabeled Census boundary: {seat}")
            campus=entry.get("campus",{})
            public=entry.get("decisions",{})
            outlets=campus.get("outlets",[])
            records=public.get("rows",[])
            refs=public.get("sourceIds",[])
            timelines=entry.get("timelines",[])
            coverage["campusDirectories"]+=bool(outlets)
            coverage["datedCampus"]+=bool(campus.get("rows"))
            coverage["governmentDirectories"]+=bool(refs)
            coverage["datedDecisions"]+=bool(records)
            coverage["documentedTimelines"]+=bool(timelines)
            if "regional" in entry:
                require("regionalNewsrooms" in coverage, "National index omits its regional newsroom count")
                region=entry["regional"]
                require(isinstance(region,dict) and is_day(region.get("checked")) and
                        all(isinstance(region.get(k),str) and region[k].strip() for k in
                            ("label","deck","localLabel","stateLabel")),
                        f"Invalid regional newsroom metadata on {seat}")
                news=region.get("rows")
                require(isinstance(news,list) and bool(news),f"Missing original regional reporting on {seat}")
                local={"local","state","national"}
                def regional_url(raw):
                    from urllib.parse import urlsplit
                    u=urlsplit(raw)
                    return (u.netloc.lower().removeprefix("www."),u.path.rstrip("/"),tuple(
                        x for x in u.query.split("&") if x and not x.startswith("utm_")))
                seen_news=set()
                for row in news:
                    require(isinstance(row,dict) and row.get("scope") in local and is_day(row.get("date")) and
                            is_source_url(row.get("href")) and
                            all(isinstance(row.get(k),str) and row[k].strip() for k in ("title","source","place")),
                            f"Invalid original regional reporting on {seat}")
                    marker=regional_url(row["href"])
                    require(marker not in seen_news,f"Duplicate original regional article on {seat}")
                    seen_news.add(marker)
                    record=row.get("record")
                    if record is not None:
                        require(isinstance(record,dict) and isinstance(record.get("label"),str) and record["label"].strip()
                                and isinstance(record.get("href"),str) and (is_source_url(record["href"]) or
                                re.fullmatch(r"#(?:region|congressional-record)-[a-z0-9]+(?:-[a-z0-9]+)*",record["href"])),
                                f"Invalid original reporting cross-reference on {seat}")
                papers=region.get("publishers",[])
                require(isinstance(papers,list) and all(isinstance(o,dict) and is_source_url(o.get("href")) and
                        all(isinstance(o.get(k),str) and o[k].strip() for k in ("name","area","kind")) for o in papers),
                        f"Bad regional publisher directory on {seat}")
                boundary=region.get("boundary")
                require(isinstance(boundary,dict) and isinstance(boundary.get("label"),str) and boundary["label"].strip()
                        and is_source_url(boundary.get("href")),f"Missing original regional boundary on {seat}")
                coverage["regionalNewsrooms"]+=1
            levels={gov.get(r.get("id"),{}).get("coverageLevel") for r in refs}
            coverage["verifiedLocalPortals"]+=bool(levels & {"official-agenda","official-minutes","official-homepage"})
            coverage["agendaOrMinutes"]+=bool(levels & {"official-agenda","official-minutes"})
            coverage["localTimelines"]+=any(not t.get("congress") for t in timelines)
            require(all(isinstance(o,dict) and isinstance(o.get("name"),str) and is_source_url(o.get("href")) for o in outlets),
                    f"Invalid campus source on {seat}")
            require(all(isinstance(o,dict) and is_day(o.get("date")) and is_source_url(o.get("href"))
                    for o in campus.get("rows",[])),f"Invalid dated campus story on {seat}")
            require(all(isinstance(o,dict) and o.get("id") in gov for o in refs),f"Missing jurisdiction source on {seat}")
            require(all(isinstance(o,dict) and is_day(o.get("date")) and is_source_url(o.get("href")) and
                    o.get("state") in {"scheduled","decided","discussion","cancelled","postponed"} for o in records),
                    f"Invalid dated local decision or agenda on {seat}")
            projects=[t.get("projectEvidence") for t in timelines if "projectEvidence" in t]
            if projects:
                require(all(k in coverage for k in ("reviewedAirportDistricts","faaAwardDistricts")),
                        "National index omits separate federal airport project coverage")
                require(len(projects)==1,f"Duplicate reviewed airport project lead on {seat}")
                coverage["reviewedAirportDistricts"]+=1
                coverage["faaAwardDistricts"]+=any(isinstance(p,dict) and p.get("award") is True for p in projects)
            for t in timelines:
                rows=t.get("rows",[])
                if "projectEvidence" in t:
                    p=t["projectEvidence"]
                    require(isinstance(p,dict) and p.get("district119")==seat and p.get("district120")==seat and
                            t.get("congress")==119 and isinstance(p.get("faaFacility"),str) and
                            bool(re.fullmatch(r"[A-Z0-9]{2,7}",p["faaFacility"])) and
                            any(r.get("type")=="Federal designation" for r in rows) and
                            isinstance(p.get("award"),bool) and
                            p["award"]==any(r.get("type")=="Agency award" for r in rows),
                            f"Verified airport project lacks exact location or distinct agency award proof on {seat}")
                require(len(rows)>=2 and len({r.get("href") for r in rows})==len(rows) and all(
                        is_day(r.get("date")) and is_source_url(r.get("href")) for r in rows),
                        f"Timeline lacks independent original records on {seat}")
        # Check all 50 before publishing. Verify representative public deposits
        # in the already time-limited HTTP check, including the largest states.
        if code in {"AK","CA","FL","IN","NY","TX"}:
            verification[path]=shard
    require(index.get("coverage")==coverage,"Published national desk coverage counts differ from the state shards")
    return verification



def verify_local(base):
    for path in SITE_FILES + FEEDS:
        require((base / path).is_file(), f"Missing required Congress Pages asset: {path}")
    records, dossiers, news, media = (read_json(base, f) for f in FEEDS)
    require(records.get("congress") in {119, 120}, "Member records lack a valid Congress")
    require(len(records.get("house_offices", [])) == 441, "Incomplete current House seat index")
    require(news.get("district_count") == 435
            and set(news.get("districts", {})) == set(media.get("districts", {})),
            "District and media ledgers no longer index the same 435 seats")
    require(len(news.get("districts", {})) == 435, "Missing district news entries")
    for key in ("current", "incoming", "profiles", "coverage"):
        require(key in dossiers and bool(dossiers[key]), f"Missing dossier field: {key}")
    require("chamber=house&amp;congress=120" in (base / "politics-house.html").read_text(),
            "Incoming House route missing from the House Desk")
    votes = read_json(base, VOTE_INDEX)
    require(votes.get("schema") == 1 and votes.get("sessions"),
            "Empty or unsupported congressional voting index")
    sessions = {}
    for entry in votes["sessions"]:
        chamber, term, session = (entry.get(k) for k in ("chamber","congress","session"))
        require(chamber in {"house","senate"} and type(term) is int and session in {1,2},
                f"Invalid chamber or session: {entry}")
        key = (chamber, term, session)
        require(key not in sessions, f"Duplicate vote session: {key}")
        path = base / f"data/politics-vote-history/{chamber}-{term}-{session}.json"
        require(path.is_file() and path.stat().st_size > 100, f"Missing reader vote shard: {path.name}")
        shard = json.loads(path.read_text())
        require((shard.get("chamber"), shard.get("congress"), shard.get("session")) == key,
                f"Mismatched identity in vote shard: {path.name}")
        require(entry.get("published") == len(shard.get("votes", []))
                and entry.get("indexed", -1) >= entry.get("published", 0),
                f"Mismatched verified vote count: {path.name}")
        sessions[key] = (path.relative_to(base).as_posix(), shard)
    seed_keys = {(c, 119, n) for c in ("house","senate") for n in (1,2)}
    require(seed_keys.issubset(sessions), "The staged 119th vote index is missing a chamber or session")
    output = dict(zip(FEEDS + (VOTE_INDEX,), (records, dossiers, news, media, votes)))
    for key in (("house",119,2), ("senate",119,2)):
        path, current = sessions[key]
        output[path] = current
    output.update(check_district_desks(base,set(media['districts'])))
    output.update(check_national_district_desks(base,set(media['districts'])))
    return output


def verify_public(base_url, staged, revision):
    # Numeric attempt varies the query to avoid a stale CDN edge for an unchanged path.
    for attempt in range(1, 5):
        errors = []
        for path, expected in staged.items():
            url = f"{base_url.rstrip('/')}/{path}?{urlencode({'congress_check': revision, 'try': attempt})}"
            try:
                with urlopen(Request(url, headers={"Accept": "application/json"}), timeout=18) as response:
                    actual = json.load(response)
                require(actual == expected, f"Public snapshot differs from staged {path}")
            except (OSError, ValueError) as exc:
                errors.append(f"{path}: {exc}")
        if not errors:
            return
        if attempt < 4:
            sleep(attempt * 2)
    raise SystemExit("\n".join(errors))

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--root", type=Path, required=True)
    parser.add_argument("--public-url")
    parser.add_argument("--revision", default="local")
    args = parser.parse_args()
    staged = verify_local(args.root)
    if args.public_url:
        verify_public(args.public_url, staged, args.revision)
    print(f"PASS: {len(SITE_FILES)} congressional pages and {len(staged)} reader data sets validated")

if __name__ == "__main__":
    main()
