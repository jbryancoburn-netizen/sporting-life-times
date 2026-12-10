#!/usr/bin/env python3
"""Verify that House district and congressional dossier inputs reach readers."""
import argparse
import json
from pathlib import Path
from time import sleep
from urllib.parse import urlencode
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
