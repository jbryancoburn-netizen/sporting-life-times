#!/usr/bin/env python3
"""Count completed men's regular-season games at the 2027 NCAA host venues.

Counts are conservative: no preseason, exhibition, conference tournament, TBD,
assumed site, or duplicate fixture supplies evidence for the NCAA >3 cutoff.
"""
import argparse
import collections
import json
import re
import unicodedata
from pathlib import Path

ARENAS = {
    "pittsburgh": ("ppg paints arena",),
    "omaha": ("chi health center",),
    "fort-worth": ("ariat arena", "dickies arena"),
    "spokane": ("numerica veterans arena", "spokane veterans memorial arena", "spokane arena"),
    "charlotte": ("spectrum center",),
    "minneapolis": ("target center",),
    "louisville": ("kfc yum center",),
    "sacramento": ("golden 1 center",),
    "dayton": ("ud arena", "university of dayton arena"),
    "wichita": ("intrust bank arena",),
    "new-york": ("madison square garden",),
    "los-angeles": ("crypto com arena", "staples center"),
    "san-antonio": ("frost bank center", "at t center", "att center"),
    "kansas-city": ("t mobile center", "sprint center"),
}
GROUPS = re.compile(r"\b(exhibition|scrimmage|ncaa tournament|conference tournament|conference championship|postseason)\b")
def fold(s):
    return " ".join(re.findall(r"[a-z0-9]+", unicodedata.normalize("NFKD", str(s or "")).lower()))
def read(path):
    return json.loads(path.read_text())
def game_key(day, ids):
    return (day, tuple(sorted(ids)))
def build(root, calendar_dir=None):
    crosswalk = read(root / "data/ncaam-2026-27-espn-team-crosswalk.json")
    true_ids = {str(t["espn_id"]): t["id"] for t in crosswalk["teams"] if t.get("espn_id")}
    primary = read(root / "data/ncaam-2026-27-retro-primary.json")
    registered = {t["team_id"] for t in primary["rankings"]}
    through = primary["as_of"][:10]
    finals = {game_key(g["date"][:10], [g["home_id"], g["away_id"]]) for g in primary["events"]}
    folder = calendar_dir or root / "data/mbb-schedules-2026-27"
    covered = set()
    found = collections.defaultdict(set)
    seen_sources = collections.defaultdict(set)
    for f in sorted(folder.glob("*.json")):
        schedule = read(f)
        owner = schedule.get("team_id")
        if owner not in registered or schedule.get("season") != "2026-27":
            continue
        covered.add(owner)
        for ev in schedule.get("events", []):
            day = str(ev.get("date", ""))[:10]
            if not "2026-10-25" <= day <= through:
                continue
            if str(ev.get("season", {}).get("type", "")) in {"1", "3"} or ev.get("exhibition") or ev.get("isExhibition"):
                continue
            context = fold(" ".join(str(ev.get(field, "")) for field in ("name", "shortName", "notes", "tournament", "eventLabel", "description")))
            # A named conference tournament may not carry a literal "conference" prefix.
            if GROUPS.search(context) or (day >= "2027-03-01" and ("tournament" in context or "championship" in context)):
                continue
            for comp in ev.get("competitions", []):
                venue = comp.get("venue") or {}
                if any("default_not_game_specific" in str(venue.get(k, "")) for k in ("arena_source_type", "source_type")):
                    continue
                text = " ".join(fold(venue.get(k)) for k in ("arenaName", "fullName", "official_school_location"))
                hits = [site for site, names in ARENAS.items() if any(re.search(r"\b"+re.escape(a)+r"\b", text) for a in names)]
                if len(hits)!=1:
                    continue
                ids = [str((p.get("team") or {}).get("id") or "") for p in comp.get("competitors", [])]
                if len(set(ids)) != 2 or not all(ids):
                    continue
                resolved = [true_ids.get(x, "espn:"+x) for x in ids]
                if owner not in resolved:
                    continue
                key = game_key(day, resolved)
                st = (comp.get("status") or ev.get("status") or {}).get("type", {})
                if st.get("name") in {"STATUS_CANCELED", "STATUS_POSTPONED", "STATUS_SUSPENDED"}:
                    continue
                if not (key in finals or (st.get("completed") is True and st.get("state") == "post")):
                    continue
                source = venue.get("arena_source_url") or ev.get("site_source_url") or ev.get("school_source_url") or schedule.get("source_url")
                if isinstance(source, str) and source.startswith("https://"):
                    found[key].add(hits[0])
                    seen_sources[key].add(source)
    # Conflicting source venues do not count; their conflict count remains inspectable.
    games = collections.defaultdict(collections.Counter)
    evidence = []
    for (day,ids), sites in sorted(found.items()):
        if len(sites)!=1:
            continue
        site = next(iter(sites))
        for school in ids:
            if school in registered:
                games[school][site] += 1
        evidence.append({"date":day,"teams":list(ids),"venue":site,"sources":sorted(seen_sources[day,ids])})
    return {"season":"2026-27","through":through,"calendarsReviewed":len(covered),
            "venueConflicts":sum(len(s)>1 for s in found.values()),
            "gamesByTeam":dict(sorted(games.items())),"evidence":evidence}

if __name__ == "__main__":
    cli=argparse.ArgumentParser()
    cli.add_argument("--root",type=Path,default=Path(__file__).resolve().parents[1])
    cli.add_argument("--calendar-dir",type=Path)
    cli.add_argument("--out",type=Path)
    args=cli.parse_args()
    d=build(args.root,args.calendar_dir)
    if d["calendarsReviewed"] < 360:
        raise SystemExit("Venue inventory requires at least 360 DI calendars; retain prior verified inventory.")
    if not d["evidence"]:
        raise SystemExit("Cannot replace the venue inventory with no completed game evidence.")
    path=args.out or args.root / "data/mbb-bracket-venue-usage.json"
    tmp=path.with_suffix(".tmp")
    tmp.write_text(json.dumps(d,indent=2,sort_keys=True)+"\n")
    tmp.replace(path)
    print(f"Bracket venue review: {d['calendarsReviewed']} school calendars, {len(d['evidence'])} distinct completed games, {d['venueConflicts']} held venue conflicts; through {d['through']}")
