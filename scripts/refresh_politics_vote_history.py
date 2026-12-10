#!/usr/bin/env python3
"""Collect and publish exact floor roll calls from the House Clerk and Senate."""
from __future__ import annotations
import argparse
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime
import hashlib
from html.parser import HTMLParser
from itertools import zip_longest
import json
from pathlib import Path
import re
import sys
import time
from urllib.error import HTTPError
from urllib.parse import parse_qs, urlsplit
from urllib.request import Request, urlopen
import xml.etree.ElementTree as ET
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "data/politics-vote-history"
BIO = re.compile(r"[A-Z]\d{6}\Z")
LIS = re.compile(r"S\d{1,5}\Z")
HOUSE = "https://clerk.house.gov"
SENATE = "https://www.senate.gov"
CVC = SENATE + "/legislative/LIS_MEMBER/cvc_member_data.xml"
HOUSE_ARCHIVE = HOUSE + "/Votes"
SENATE_ARCHIVE = SENATE + "/votes/"
ET_TZ = ZoneInfo("America/New_York")


def clean(v):
    return " ".join((v or "").split())


class HouseIndex(HTMLParser):
    def __init__(self, data, year):
        super().__init__()
        self.year = str(year)
        self.rolls = set()
        self.parts = set()
        self.feed(data.decode("windows-1252"))

    def handle_starttag(self, tag, attributes):
        if tag != "a":
            return
        href = dict(attributes).get("href", "")
        if re.fullmatch(r"ROLL_\d+\.asp", href, re.I):
            self.parts.add(href)
        parsed = urlsplit(href)
        keys = {k.lower(): v for k, v in parse_qs(parsed.query).items()}
        if keys.get("year") == [self.year]:
            if len(keys.get("rollnumber") or []) == 1 and re.fullmatch(r"\d{1,5}", keys["rollnumber"][0]):
                self.rolls.add(int(keys["rollnumber"][0]))


def year_of(congress, session):
    return 1787 + 2 * congress + session - 1


def senate_index(congress, session):
    return f"{SENATE}/legislative/LIS/roll_call_lists/vote_menu_{congress}_{session}.xml"


def senate_vote(congress, session, n):
    return f"{SENATE}/legislative/LIS/roll_call_votes/vote{congress}{session}/vote_{congress}_{session}_{n:05}"


def source_for(chamber, congress, session, n):
    year = year_of(congress, session)
    return f"{HOUSE}/evs/{year}/roll{n:03}.xml" if chamber == "house" else senate_vote(congress, session, n) + ".xml"


def vote_link(chamber, congress, session, n):
    year = year_of(congress, session)
    return f"{HOUSE}/Votes/{year}{n}" if chamber == "house" else senate_vote(congress, session, n) + ".htm"


def index_link(chamber, congress, session):
    year = year_of(congress, session)
    return f"{HOUSE}/evslegacy/{year}/index.asp" if chamber == "house" else senate_index(congress, session).replace(".xml", ".htm")


def fetch(url, name, cache, *, fresh=False, offline=False):
    path = cache / name if cache else None
    if path and path.exists() and (not fresh or offline):
        return path.read_bytes()
    if offline:
        raise FileNotFoundError(name)
    for attempt in range(2):
        try:
            req = Request(url, headers={"User-Agent": "Political Life and Times public legislative records"})
            with urlopen(req, timeout=16) as response:
                raw = response.read(3_000_001)
            if len(raw) > 3_000_000:
                raise ValueError("official record exceeded 3 MB cap")
            if path:
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_bytes(raw)
            return raw
        except (OSError, HTTPError) as exc:
            if attempt == 1 or getattr(exc, "code", 0) in (404, 410):
                raise
            time.sleep(0.5)
    raise AssertionError("unreachable")


def get_numbers(chamber, congress, session, load):
    year = year_of(congress, session)
    if chamber == "house":
        origin = f"{HOUSE}/evslegacy/{year}"
        main = HouseIndex(load(f"{origin}/index.asp", f"{year}-index.asp", fresh=True), year)
        rolls = set(main.rolls)
        for part in sorted(main.parts):
            rolls |= HouseIndex(load(f"{origin}/{part}", f"{year}-{part}", fresh=True), year).rolls
    else:
        xml = ET.fromstring(load(senate_index(congress, session), f"vote_menu_{congress}_{session}.xml", fresh=True))
        if xml.tag != "vote_summary" or (int(xml.findtext("congress")), int(xml.findtext("session")), int(xml.findtext("congress_year"))) != (congress, session, year):
            raise ValueError("mismatched Senate roll call index")
        rolls = {int(node.findtext("vote_number")) for node in xml.findall("votes/vote")}
    if not rolls or 0 in rolls:
        raise ValueError(f"empty or invalid {chamber} {congress}/{session} vote index")
    return sorted(rolls)


def collect(congress, sessions, load, workers, existing=None, limit=180, chambers=("house", "senate")):
    indexes, records = {}, {}
    existing = existing or {}
    keys = [(chamber, congress, session) for chamber in chambers for session in sessions]
    with ThreadPoolExecutor(max_workers=min(4, len(keys))) as pool:
        jobs = {pool.submit(get_numbers, *key, load): key for key in keys}
        for future in as_completed(jobs):
            k = jobs[future]
            try:
                indexes[k] = future.result()
                print(f"{k[0]} {k[1]}/{k[2]}: {len(indexes[k])} indexed votes", flush=True)
            except (OSError, TypeError, ValueError, ET.ParseError) as exc:
                print(f"{k[0]} {k[1]}/{k[2]}: unable to read index: {exc}", file=sys.stderr, flush=True)
    # Balance downloads across both chambers and sessions; refresh the active session's recent corrections.
    latest = max(sessions)
    mandatory, backlog = [], []
    for k, numbers in sorted(indexes.items()):
        recent = set(numbers[-6:]) if k[2] == latest else set()
        mandatory.extend((k, n, True) for n in sorted(recent, reverse=True))
        backlog.append([(k, n, False) for n in reversed(numbers) if n not in recent and (*k, n) not in existing])
    order = mandatory + [item for group in zip_longest(*backlog) for item in group if item is not None]
    if limit:
        order = order[:limit]
    with ThreadPoolExecutor(max_workers=workers) as pool:
        jobs = {}
        for k, n, fresh in order:
            c, g, s = k
            name = f"{c}-{g}-{s}/roll-{n}.xml"
            future = pool.submit(load, source_for(*k, n), name, fresh=fresh)
            jobs[future] = (*k, n)
        for i, future in enumerate(as_completed(jobs), 1):
            key = jobs[future]
            try:
                records[key] = future.result()
            except (OSError, ValueError) as exc:
                print(f"{key}: could not read official vote record: {exc}", file=sys.stderr, flush=True)
            if i % 100 == 0:
                print(f"{i}/{len(jobs)} records attempted ({len(records)} received)", flush=True)
    return indexes, records


def lis_crosswalk(raw, historical):
    result = {}
    root = ET.fromstring(raw)
    if root.tag != "senators":
        raise ValueError("invalid current Senate directory")
    for row in root.findall("senator"):
        lis, bio = row.get("lis_member_id", ""), clean(row.findtext("bioguideId"))
        if not LIS.fullmatch(lis) or not BIO.fullmatch(bio):
            raise ValueError(f"bad Senate ID mapping: {lis} / {bio}")
        if lis in result:
            raise ValueError(f"duplicate Senate ID mapping: {lis}")
        result[lis] = {"bioguide": bio, "state": clean(row.findtext("state"))}
    if len(result) < 90 or len({r["bioguide"] for r in result.values()}) != len(result):
        raise ValueError("incomplete or duplicate official Senate crosswalk")
    for row in historical:
        lis, bio = row["lis"], row["bioguide"]
        if not LIS.fullmatch(lis) or not BIO.fullmatch(bio) or not row["name"] or not row["sources"]:
            raise ValueError(f"bad archival Senate ID mapping: {lis} / {bio}")
        if result.get(lis, {}).get("bioguide", bio) != bio or (lis not in result and bio in {r["bioguide"] for r in result.values()}):
            raise ValueError(f"conflicting official Senate ID mapping: {lis} / {bio}")
        result[lis] = row
    return result


def bill_info(congress, issue):
    match = re.fullmatch(r"(HR|HRES|HJRES|HCONRES|S|SRES|SJRES|SCONRES)([1-9]\d*)",
                         re.sub(r"[.\s]", "", issue).upper())
    return f"{congress}-{match[1].lower()}-{match[2]}" if match else ""


def parse_roll(chamber, congress, session, number, raw, crosswalk):
    year = year_of(congress, session)
    xml = ET.fromstring(raw)
    unknown = {}
    if chamber == "house":
        meta = xml.find("vote-metadata")
        if xml.tag != "rollcall-vote" or meta is None:
            raise ValueError("not House roll-call XML")
        actual = (int(meta.findtext("congress")), int(clean(meta.findtext("session"))[:1]), int(meta.findtext("rollcall-num")))
        day = datetime.strptime(clean(meta.findtext("action-date")), "%d-%b-%Y").date()
        question = clean(meta.findtext("vote-question"))
        title = clean(meta.findtext("vote-desc"))
        issue = clean(meta.findtext("legis-num"))
        result = clean(meta.findtext("vote-result"))
        threshold = clean(meta.findtext("vote-type"))
        amendment_author = clean(meta.findtext("amendment-author"))
        amendment_number = clean(meta.findtext("amendment-num"))
        time_label = clean(meta.findtext("action-time"))
        totals = meta.find("vote-totals/totals-by-vote")
        labels = ("yea-total", "nay-total", "present-total", "not-voting-total")
        entries = []
        for rec in xml.findall("vote-data/recorded-vote"):
            leg = rec.find("legislator")
            if leg is None:
                raise ValueError("House cast row missing legislator element")
            key, position = leg.get("name-id", ""), clean(rec.findtext("vote"))
            entries.append((key, position, clean(leg.text), ""))
        bill = bill_info(congress, issue)
    else:
        if xml.tag != "roll_call_vote":
            raise ValueError("not Senate roll-call XML")
        actual = (int(xml.findtext("congress")), int(xml.findtext("session")), int(xml.findtext("vote_number")))
        day = datetime.strptime(",".join(clean(xml.findtext("vote_date")).split(",")[:2]), "%B %d, %Y").date()
        question = clean(xml.findtext("vote_question_text")) or clean(xml.findtext("question"))
        title = clean(xml.findtext("vote_title")) or clean(xml.findtext("vote_document_text"))
        issue = clean(xml.findtext("amendment/amendment_number")) or clean(xml.findtext("document/document_name"))
        result = clean(xml.findtext("vote_result"))
        threshold = clean(xml.findtext("majority_requirement"))
        amendment_author = clean(xml.findtext("amendment/amendment_purpose"))
        if amendment_author.casefold() == "no statement of purpose on file.":
            amendment_author = ""
        amendment_number = clean(xml.findtext("amendment/amendment_number"))
        time_label = clean(",".join(clean(xml.findtext("vote_date")).split(",")[2:]))
        totals = xml.find("count")
        labels = ("yeas", "nays", "present", "absent")
        entries = [(clean(r.findtext("lis_member_id")), clean(r.findtext("vote_cast")), clean(r.findtext("member_full")), clean(r.findtext("state")))
                   for r in xml.findall("members/member")]
        dc = clean(xml.findtext("document/document_congress"))
        di = clean(xml.findtext("document/document_type")) + clean(xml.findtext("document/document_number"))
        bill = bill_info(int(dc), di) if re.fullmatch(r"[1-9]\d{1,2}", dc) else ""
    if actual != (congress, session, number) or day.year != year or not question or not entries:
        raise ValueError(f"mismatched or blank vote record: {actual}, {day}, {question}")
    # Representative-by-name votes (for example Speaker ballots) are kept verbatim.
    cast = {}
    for source_id, position, name, state in entries:
        if not position:
            raise ValueError(f"blank official voter position: {source_id} {name}")
        if chamber == "house":
            bio = source_id
        else:
            person = crosswalk.get(source_id, {})
            bio = person.get("bioguide", "")
            if ((person.get("state") and person["state"] != state)
                or (person.get("starts") and day.isoformat() < person["starts"])
                or (person.get("ends") and day.isoformat() > person["ends"])):
                unknown[source_id or name or "<blank>"] = name + " (outside verified state or service dates)"
                continue
        if not BIO.fullmatch(bio):
            unknown[source_id or name or "<blank>"] = name
            continue
        if bio in cast:
            raise ValueError(f"duplicate voter: {bio}")
        cast[bio] = position
    if not cast:
        raise ValueError("no uniquely identified voters in chamber record")
    tally = {}
    if totals is not None:
        for field, name in zip(labels, ("yea", "nay", "present", "not_voting")):
            if re.fullmatch(r"\d+", clean(totals.findtext(field))):
                tally[name] = int(totals.findtext(field))
    return {"number": number, "date": day.isoformat(), "issue": issue, "bill": bill, "question": question,
            "title": title, "result": result, "tally": tally, "cast": cast,
            "threshold": threshold, "time": time_label, "amendment": amendment_number,
            "amendment_text": amendment_author,
            "unmapped": unknown, "source_url": vote_link(chamber, congress, session, number),
            "source_xml": source_for(chamber, congress, session, number)}


ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789"


def repack(chamber, congress, session, records):
    voter_ids = sorted({id for rec in records for id in rec["cast"]})
    values = sorted({vote for rec in records for vote in rec["cast"].values()})
    if len(values) > len(ALPHABET):
        raise ValueError(f"too many distinct official positions for {chamber} {congress}/{session}")
    codes = dict(zip(values, ALPHABET))
    rows = []
    for rec in sorted(records, key=lambda v: v["number"], reverse=True):
        rows.append(rec | {"cast": "".join(codes.get(rec["cast"].get(v), ".") for v in voter_ids)})
    return {"schema": 1, "chamber": chamber, "congress": congress, "session": session,
            "year": year_of(congress, session), "voter_ids": voter_ids, "codes": {v: k for k, v in codes.items()}, "votes": rows}


def stored_files(out):
    index_file = out / "index.json"
    result, metadata = {}, {}
    if not index_file.exists():
        return result, metadata
    index = json.loads(index_file.read_text())
    if index.get("schema") != 1:
        raise ValueError("unrecognized vote-history database")
    for entry in index["sessions"]:
        key = (entry["chamber"], entry["congress"], entry["session"])
        name = f"{key[0]}-{key[1]}-{key[2]}.json"
        if entry["path"] != name:
            raise ValueError("invalid shard file name in vote-history index")
        path = out / name
        raw = path.read_bytes()
        if hashlib.sha256(raw).hexdigest() != entry.get("sha256"):
            raise ValueError(f"published vote shard hash mismatch: {name}")
        shard = json.loads(raw)
        if shard["schema"] != 1 or (shard["chamber"], shard["congress"], shard["session"]) != key:
            raise ValueError(f"published vote shard identity mismatch: {name}")
        if key in metadata:
            raise ValueError(f"duplicate session shard: {name}")
        metadata[key] = entry
        voters = shard["voter_ids"]
        codes = shard["codes"]
        if (voters != sorted(set(voters)) or any(not BIO.fullmatch(bio) for bio in voters)
            or any(code not in ALPHABET or len(code) != 1 or not label for code, label in codes.items())):
            raise ValueError(f"invalid voter or position dictionary: {name}")
        for rec in shard["votes"]:
            number = rec["number"]
            if (not isinstance(number, int) or number < 1 or (*key, number) in result
                or not rec["question"] or len(rec["cast"]) != len(voters) or set(rec["cast"]) - set(codes) - {"."}
                or rec["source_url"] != vote_link(*key, number) or rec["source_xml"] != source_for(*key, number)):
                raise ValueError(f"corrupt member vote row {number} in {name}")
            result[(*key, number)] = rec | {
                "cast": {bio: codes[code] for bio, code in zip(voters, rec["cast"]) if code != "."}
            }
    return result, metadata


def to_bytes(obj):
    return (json.dumps(obj, ensure_ascii=False, sort_keys=True, separators=(",", ":")) + "\n").encode("utf-8")


def atomic_write(path, raw):
    if path.exists() and path.read_bytes() == raw:
        return False
    pending = path.with_suffix(path.suffix + ".pending")
    pending.write_bytes(raw)
    pending.replace(path)
    return True


def congress_now(now):
    return 1 + (now.year - 1789 - (now.year % 2 == 1 and (now.month, now.day, now.hour) < (1, 3, 12))) // 2


def session_now(now, congress):
    return 2 if now.year > year_of(congress, 1) else 1


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--congress", type=int, help="Explicit Congress for historical rebuild; default is current Congress")
    p.add_argument("--session", type=int, choices=(1, 2), action="append")
    p.add_argument("--chamber", choices=("house", "senate"), action="append")
    p.add_argument("--cache-dir", type=Path, default=ROOT / ".cache/politics-vote-history")
    p.add_argument("--out", type=Path, default=OUT)
    p.add_argument("--workers", type=int, default=8)
    p.add_argument("--max-fetch", type=int, default=180, help="Limit roll document fetch attempts per run; 0 disables the limit")
    p.add_argument("--offline", action="store_true", help="Use downloaded official source files in cache only")
    p.add_argument("--full-rebuild", action="store_true", help="Re-read previously covered rolls (preserve on source failures)")
    p.add_argument("--collect-only", action="store_true", help="Populate local official-source cache without writing site data")
    p.add_argument("--check", action="store_true", help="Validate the existing shipped index and shard checksums without network")
    args = p.parse_args()
    existing, previous = stored_files(args.out)
    if args.check:
        if not previous:
            p.error("no published archive to validate")
        for key, entry in previous.items():
            nums = {k[-1] for k in existing if k[:3] == key}
            entries = [record for k, record in existing.items() if k[:3] == key]
            missing = entry["missing"]
            if (len(nums) != entry["published"] or entry["published"] + len(missing) != entry["indexed"]
                or missing != sorted(set(missing)) or nums & set(missing)
                or min(r["date"] for r in entries) != entry["first"]
                or max(r["date"] for r in entries) != entry["through"]):
                p.error(f"roll totals or dates mismatch: {key}")
        print(f"Verified {len(existing)} vote rows in {len(previous)} sharded official session indexes")
        return
    now = datetime.now(ET_TZ)
    congress = args.congress or congress_now(now)
    if not (101 <= congress <= congress_now(now)):
        p.error("Congress is outside the official electronic recorded-vote range")
    sessions = args.session or range(1, 1 + (2 if args.congress and congress != congress_now(now) else session_now(now, congress)))
    from functools import partial
    load = partial(fetch, cache=args.cache_dir, offline=args.offline)
    if args.workers < 1 or args.max_fetch < 0:
        p.error("workers must be positive and max-fetch nonnegative")
    indexes, raw = collect(congress, sessions, load, args.workers,
                           None if args.full_rebuild or args.collect_only else existing, 0 if args.offline else args.max_fetch,
                           args.chamber or ("house", "senate"))
    if args.collect_only:
        return
    if not indexes:
        p.error("neither chamber exposed a verified vote index; previous archive preserved")
    historical_file = ROOT / "data/politics-vote-history-senate-ids.json"
    historical = json.loads(historical_file.read_text()) if historical_file.exists() else []
    crosswalk = lis_crosswalk(load(CVC, "cvc_member_data.xml", fresh=True), historical)
    updated = dict(existing)
    for key, source in raw.items():
        try:
            record = parse_roll(*key, source, crosswalk)
            old = existing.get(key)
            if old and (set(old["cast"]) - set(record["cast"])):
                raise ValueError("refresh would remove previously identified voters")
            updated[key] = record
        except (ET.ParseError, ValueError, TypeError, AttributeError) as exc:
            print(f"{key}: record rejected; previous verified row, if any, preserved: {exc}", file=sys.stderr)
    args.out.mkdir(parents=True, exist_ok=True)
    metadata = dict(previous)
    changed = 0
    for key, numbers in indexes.items():
        official = set(numbers)
        indexed_existing = {k[-1] for k in existing if k[:3] == key}
        if indexed_existing - official:
            print(f"{key}: fresh index omits previously seen rolls; preserving last archive.", file=sys.stderr)
            continue
        records = [updated[(*key, n)] for n in numbers if (*key, n) in updated]
        if not records:
            continue
        chamber, g, session = key
        shard = repack(*key, records)
        raw = to_bytes(shard)
        name = f"{chamber}-{g}-{session}.json"
        missing = sorted(official - {r["number"] for r in records})
        unresolved = {}
        for rec in records:
            unresolved.update(rec["unmapped"])
        metadata[key] = {"chamber": chamber, "congress": g, "session": session, "year": shard["year"],
                         "path": name, "sha256": hashlib.sha256(raw).hexdigest(), "indexed": len(numbers),
                         "published": len(records), "missing": missing,
                         "first": min(r["date"] for r in records), "through": max(r["date"] for r in records),
                         "unmapped": unresolved, "source_url": index_link(*key)}
        changed += atomic_write(args.out / name, raw)
        print(f"{key}: published {len(records)}/{len(numbers)} chamber rolls; {len(unresolved)} source IDs not matched")
    if not metadata:
        p.error("no verified roll calls, no data published")
    index = {"schema": 1, "chamber_archives": {"house": HOUSE_ARCHIVE, "senate": SENATE_ARCHIVE},
             "sessions": sorted(metadata.values(), key=lambda r: (-r["congress"], -r["session"], r["chamber"]))}
    changed += atomic_write(args.out / "index.json", to_bytes(index))
    print(f"Updated {changed} vote-history data files")


if __name__ == "__main__":
    main()
