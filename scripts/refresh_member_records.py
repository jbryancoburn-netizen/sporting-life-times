#!/usr/bin/env python3
"""Build the current-member index from public House Clerk and Senate XML."""
from __future__ import annotations

import argparse
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
import json
from pathlib import Path
import re
from urllib.parse import urlsplit
from urllib.request import Request, urlopen
from zoneinfo import ZoneInfo
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "data/politics-member-records.json"
ATLAS = ROOT / "politics-house-atlas.json"
CLERK = "https://clerk.house.gov/xml/lists/MemberData.xml"
SENATE = "https://www.senate.gov/general/contact_information/senators_cfm.xml"
SENATE_CVC = "https://www.senate.gov/legislative/LIS_MEMBER/cvc_member_data.xml"
HOUSE_INDEX = "https://clerk.house.gov/evslegacy/{year}/{index}.asp"
SENATE_INDEX = "https://www.senate.gov/legislative/LIS/roll_call_lists/vote_menu_{congress}_{session}.xml"
BIO = re.compile(r"[A-Z]\d{6}\Z")
SEQ = re.compile(r"(?:[1-9]\d{0,2})\Z")
DELEGATIONS = {"AS", "DC", "GU", "MP", "PR", "VI"}
VOTE_WINDOW = 36
BILL_ID = re.compile(r"(HR|HRES|HJRES|HCONRES|S|SRES|SJRES|SCONRES)([1-9][0-9]*)\Z")


def clean(value):
    return " ".join((value or "").split())


def remote(url):
    request = Request(url, headers={"User-Agent": "Political Life and Times public records index"})
    with urlopen(request, timeout=16) as response:
        output = response.read(3_000_001)
    if len(output) > 3_000_000:
        raise ValueError(f"unexpectedly large official record: {url}")
    return output


def date_iso(text, fmt):
    return datetime.strptime(clean(text), fmt).date().isoformat()


def read_house(raw, atlas):
    root = ET.fromstring(raw)
    congress, session = [int(root.findtext("title-info/" + tag)) for tag in ("congress-num", "session")]
    source_date = date_iso(root.attrib["publish-date"], "%B %d, %Y")
    atlas_ids = {x["id"] for x in atlas["districts"]}
    if len(atlas_ids) != 435:
        raise ValueError("House atlas is missing districts")
    offices, persons = {}, {}
    committee_defs = {}
    for c in root.findall("committees/committee"):
        name = clean(c.findtext("committee-fullname"))
        code = c.attrib.get("comcode")
        if name and re.fullmatch(r"[A-Z]{2}\d{2}", code or ""):
            if code in committee_defs and committee_defs[code] != name:
                committee_defs[code] = None
            else:
                committee_defs[code] = name
    for item in root.findall("members/member"):
        info = item.find("member-info")
        state = info.find("state").attrib["postal-code"]
        number = (item.findtext("statedistrict") or "")[-2:]
        seat = f"{state}-{number}"
        if seat not in atlas_ids and not (state in DELEGATIONS and number == "00"):
            raise ValueError(f"unknown House office: {seat}")
        if seat in offices:
            raise ValueError(f"duplicate House office: {seat}")
        bio, name = [clean(info.findtext(tag)) for tag in ("bioguideID", "official-name")]
        role = "Delegate" if state in DELEGATIONS and state != "PR" else "Resident Commissioner" if state == "PR" else "Representative"
        offices[seat] = {"state": state, "seat": seat, "role": role, "member": bio or None}
        if not (name or bio):
            continue
        party = clean(info.findtext("party"))
        if not BIO.fullmatch(bio) or bio in persons or not name or not party:
            raise ValueError(f"unexpected identity for {seat}")
        committees = []
        for a in item.findall("committee-assignments/committee"):
            code = a.attrib.get("comcode")
            if label := committee_defs.get(code):
                committees.append({"code": code, "name": label, "role": clean(a.attrib.get("leadership"))})
        persons[bio] = {"id": bio, "name": name, "sort": clean(info.findtext("sort-name")),
                        "chamber": "house", "state": state, "seat": seat, "party": party, "role": role,
                        "committees": sorted(committees, key=lambda c: c["name"])}
    if offices.keys() != atlas_ids | {f"{state}-00" for state in DELEGATIONS}:
        raise ValueError("incomplete House Clerk roster")
    return congress, session, source_date, offices, persons


def read_senate(contact, cvc, states):
    source = ET.fromstring(contact)
    xml = ET.fromstring(cvc)
    source_date = date_iso(xml.findtext("lastUpdate/date"), "%A, %B %d, %Y")
    known = {}
    for row in xml.findall("senator"):
        bio, lis = clean(row.findtext("bioguideId")), row.attrib.get("lis_member_id")
        if not BIO.fullmatch(bio) or not re.fullmatch(r"S\d+", lis or "") or bio in known:
            raise ValueError(f"unexpected Senate CVC mapping: {bio}")
        known[bio] = row
    persons, crosswalk = {}, {}
    for row in source.findall("member"):
        bio = clean(row.findtext("bioguide_id"))
        state = clean(row.findtext("state"))
        party = clean(row.findtext("party"))
        if bio not in known or bio in persons or state not in states or not party:
            raise ValueError(f"unexpected Senate roster row: {bio}")
        official = known[bio]
        if clean(official.findtext("state")) != state:
            raise ValueError(f"state mismatch for {bio}")
        lis = official.attrib["lis_member_id"]
        if lis in crosswalk:
            raise ValueError(f"duplicate Senate identifier: {lis}")
        crosswalk[lis] = bio
        first = clean(row.findtext("first_name"))
        last = clean(row.findtext("last_name"))
        suffix = clean(official.findtext("name/suffix"))
        name = " ".join(filter(None, [first, last, suffix if suffix and not last.endswith(suffix) else ""]))
        klass = clean(row.findtext("class"))
        website = clean(row.findtext("website"))
        domain = urlsplit(website)
        if domain.scheme != "https" or not (domain.hostname or "").endswith(".senate.gov") or domain.username or domain.password:
            website = ""
        committees = [{"code": a.attrib["code"], "name": clean(a.text), "role": ""}
                      for a in official.findall("committees/committee")
                      if re.fullmatch(r"[A-Z]{4}\d{2}", a.attrib.get("code", "")) and clean(a.text)]
        persons[bio] = {"id": bio, "name": name, "sort": f"{last}, {first}", "chamber": "senate", "state": state,
                        "seat": f"{state} · {klass}", "party": party, "role": "Senator", "class": klass,
                        "website": website, "committees": sorted(committees, key=lambda c: c["name"])}
    counts = Counter(v["state"] for v in persons.values())
    if set(counts) - states or not (1 <= len(persons) <= 100) or max(counts.values()) > 2 or set(persons) != set(known):
        raise ValueError("Senate source rosters disagree or contain invalid seat counts")
    return source_date, persons, crosswalk


def bill_slug(congress, issue):
    match = BILL_ID.fullmatch(re.sub(r"[.\s]", "", clean(issue)).upper())
    return f"{congress}-{match[1].lower()}-{match[2]}" if match else None


def vote_row(chamber, congress, session, year, number, raw, persons, senate_lis):
    root = ET.fromstring(raw)
    if chamber == "house":
        meta = root.find("vote-metadata")
        actual = (meta.findtext("congress"), clean(meta.findtext("session"))[:1], meta.findtext("rollcall-num"))
        day = date_iso(meta.findtext("action-date"), "%d-%b-%Y")
        question, subject, result, issue = [clean(meta.findtext(t)) for t in ("vote-question", "vote-desc", "vote-result", "legis-num")]
        entries = [(r.find("legislator").attrib.get("name-id"), clean(r.findtext("vote")))
                   for r in root.findall("vote-data/recorded-vote")]
        link = f"https://clerk.house.gov/Votes/{year}{number}"
    else:
        actual = (root.findtext("congress"), root.findtext("session"), root.findtext("vote_number"))
        day = date_iso(",".join((root.findtext("vote_date") or "").split(",")[:2]), "%B %d, %Y")
        question, subject, result = [clean(root.findtext(t)) for t in ("vote_question_text", "vote_document_text", "vote_result")]
        # Legislation introduced in an earlier Congress must not be mislabeled.
        dcongress = clean(root.findtext("document/document_congress"))
        issue = clean(root.findtext("document/document_type")) + " " + clean(root.findtext("document/document_number")) if dcongress == str(congress) else ""
        entries = [(senate_lis.get(r.findtext("lis_member_id")), clean(r.findtext("vote_cast")))
                   for r in root.findall("members/member")]
        link = f"https://www.senate.gov/legislative/LIS/roll_call_votes/vote{congress}{session}/vote_{congress}_{session}_{number:05}.htm"
    if tuple(map(int, actual)) != (congress, session, number) or not day.startswith(f"{year}-") or len(entries) < 50 or not question:
        raise ValueError(f"roll-call metadata mismatch: {chamber} #{number}")
    cast = {}
    for bio, value in entries:
        if not bio or bio not in persons:
            continue
        if bio in cast or not value:
            raise ValueError(f"duplicate or blank member roll entry: {bio}")
        cast[bio] = value
    return {"number": number, "day": day, "question": question, "title": subject, "result": result,
            "issue": issue.strip(), "bill": bill_slug(congress, issue), "url": link, "cast": cast}


def house_roll_numbers(page):
    return {int(n) for n in re.findall(r"rollnumber=(\d+)", page, flags=re.I) if SEQ.fullmatch(n)}


def senate_roll_numbers(raw, congress, session):
    data = ET.fromstring(raw)
    if (data.findtext("congress"), data.findtext("session")) != (str(congress), str(session)):
        raise ValueError("invalid Senate archive index")
    return {int(x.findtext("vote_number")) for x in data.findall("votes/vote")}


def snapshot_roll_maxima(snapshot):
    return {chamber: max((r["number"] for r in snapshot["votes"][chamber]), default=0)
            for chamber in ("house", "senate")}


def current_roll_maxima(congress, session, year, load):
    """Read the two official indexes without downloading individual votes or rosters."""
    with ThreadPoolExecutor(max_workers=2) as pool:
        h = pool.submit(load, "house-index", HOUSE_INDEX.format(year=year, index="index"))
        s = pool.submit(load, "senate-index", SENATE_INDEX.format(congress=congress, session=session))
        house = house_roll_numbers(h.result().decode("windows-1252"))
        senate = senate_roll_numbers(s.result(), congress, session)
    if not house or not senate:
        raise ValueError("one or both official roll call indexes did not contain any votes")
    return {"house": max(house), "senate": max(senate)}


def assert_no_roll_regression(actual, minimum):
    for chamber, count in minimum.items():
        if actual[chamber] < count:
            raise ValueError(f"{chamber} rolled back from #{count} to #{actual[chamber]}; last verified snapshot retained")


def vote_inputs(congress, session, year, load):
    h = load("house-index", HOUSE_INDEX.format(year=year, index="index")).decode("windows-1252")
    extra = re.findall(r'HREF="(ROLL_\d+).asp"', h, flags=re.I)
    if not extra:
        raise ValueError("House Clerk archive index is unavailable")
    hrolls = house_roll_numbers(h)
    for part in extra[:2]:
        archive = load("house-index-" + part[-3:], HOUSE_INDEX.format(year=year, index=part)).decode("windows-1252")
        hrolls.update(house_roll_numbers(archive))
    srolls = senate_roll_numbers(load("senate-index", SENATE_INDEX.format(congress=congress, session=session)), congress, session)
    if not hrolls or not srolls:
        raise ValueError("one or both official roll call indexes did not contain any votes")
    result = [(c, n) for c, rolls in [("house", hrolls), ("senate", srolls)] for n in sorted(rolls, reverse=True)[:VOTE_WINDOW]]
    if not result:
        raise ValueError("no rolls in either chamber")
    return result


def build(atlas, load):
    states = {row["state"] for row in atlas["districts"]}
    congress, session, house_day, offices, house = read_house(load("house", CLERK), atlas)
    senate_day, senate, senate_lis = read_senate(load("senate", SENATE), load("senate-cvc", SENATE_CVC), states)
    if set(house) & set(senate) or len(senate) < 90:
        raise ValueError("incomplete or conflicting chamber rosters")
    year = int(house_day[:4])
    sources = vote_inputs(congress, session, year, load)

    def fetch(item):
        c, n = item
        uri = f"https://clerk.house.gov/evs/{year}/roll{n:03}.xml" if c == "house" else (
            f"https://www.senate.gov/legislative/LIS/roll_call_votes/vote{congress}{session}/vote_{congress}_{session}_{n:05}.xml")
        persons = house if c == "house" else senate
        return c, vote_row(c, congress, session, year, n, load(f"votes/{c[0]}-{n}", uri), persons, senate_lis)

    votes = {"house": [], "senate": []}
    with ThreadPoolExecutor(max_workers=8) as pool:
        for c, row in pool.map(fetch, sources):
            votes[c].append(row)
    voter_ids = {"house": sorted(house), "senate": sorted(senate)}
    positions = sorted({v for rows in votes.values() for row in rows for v in row["cast"].values()})
    if len(positions) > 26:
        raise ValueError("too many vote labels for the value schema")
    codes = {text: chr(65+i) for i, text in enumerate(positions)}
    for chamber, rows in votes.items():
        for row in rows:
            row["cast"] = "".join(codes.get(row["cast"].get(bio), ".") for bio in voter_ids[chamber])
    chamber_days = {"house": house_day, "senate": senate_day}
    names = {row["code"]: row["name"] for row in atlas["states"]}
    names.update({"AS": "American Samoa", "DC": "District of Columbia", "GU": "Guam",
                  "MP": "Northern Mariana Islands", "PR": "Puerto Rico", "VI": "U.S. Virgin Islands"})
    return {"schema": 1, "congress": congress, "session": session, "vote_year": year, "roster_dates": chamber_days,
            "states": names, "house_offices": offices, "members": house | senate, "votes": votes, "voter_ids": voter_ids,
            "vote_codes": {code: value for value, code in codes.items()}}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--cache", type=Path, help="Read previously captured first-party sources")
    parser.add_argument("--atlas", type=Path, default=ATLAS)
    parser.add_argument("--out", type=Path, default=OUT)
    parser.add_argument("--if-new-votes", action="store_true", help="Check only official roll call indexes when already current")
    args = parser.parse_args()
    atlas = json.loads(args.atlas.read_text())

    def load(name, url):
        if args.cache:
            ext = ".html" if name.startswith("house-index") else ".xml"
            return (args.cache / f"{name}{ext}").read_bytes()
        return remote(url)

    previous = json.loads(args.out.read_text()) if args.out.exists() else None
    expected = None
    calendar_year = datetime.now(ZoneInfo("America/New_York")).year
    if args.if_new_votes and previous and previous.get("vote_year") == calendar_year:
        expected = current_roll_maxima(previous["congress"], previous["session"], calendar_year, load)
        have = snapshot_roll_maxima(previous)
        assert_no_roll_regression(expected, have)
        print("Official roll call index maxima:", json.dumps(expected, sort_keys=True))
        if expected == have:
            print("Already current; no roster or individual vote download needed.")
            return
    output = build(atlas, load)
    actual = snapshot_roll_maxima(output)
    if previous and all(previous.get(key) == output[key] for key in ("congress", "session", "vote_year")):
        assert_no_roll_regression(actual, expected or snapshot_roll_maxima(previous))
    args.out.write_text(json.dumps(output, ensure_ascii=False, sort_keys=True, separators=(",", ":"))+"\n")
    from collections import Counter
    print(json.dumps({"offices": len(output["house_offices"]), "members": Counter(x["chamber"] for x in output["members"].values()),
                      "votes": {c: len(v) for c, v in output["votes"].items()}, "latest_rolls": actual, "roster": output["roster_dates"]}))


if __name__ == "__main__":
    main()
