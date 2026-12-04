#!/usr/bin/env python3
"""Build the Team Desk index from explicitly flagged ESPN regular-season fixtures."""
import argparse
import concurrent.futures
import datetime as dt
import json
import pathlib
import time
import urllib.request
from zoneinfo import ZoneInfo

ET = ZoneInfo("America/New_York")
SEASON = "2026-27"
LIMIT = 365


def collect(gender, day, cache=None):
    lane = "mens" if gender == "men" else "womens"
    url = (f"https://site.api.espn.com/apis/site/v2/sports/basketball/{lane}-college-basketball/"
           f"scoreboard?dates={day:%Y%m%d}&groups=50&limit={LIMIT}")
    dump = cache / (gender + "-" + str(day) + ".json") if cache else None
    if dump and dump.exists():
        data = json.loads(dump.read_text())
    else:
        for attempt in range(3):
            try:
                with urllib.request.urlopen(url, timeout=18) as response:
                    data = json.load(response)
                break
            except Exception:
                if attempt == 2:
                    raise
                time.sleep(1 + attempt)
        if dump:
            dump.write_text(json.dumps(data))
    if not isinstance(data.get("events"), list):
        raise ValueError(f"Source returned no events field: {day} {gender}")
    if len(data["events"]) >= LIMIT:
        raise ValueError(f"Possible truncated division schedule: {day} {gender}")
    rows = set()
    for event in data["events"]:
        if event.get("season", {}).get("year") != 2027 or event.get("season", {}).get("type") != 2:
            continue
        for game in event.get("competitions", []):
            if game.get("conferenceCompetition") is not True or game.get("neutralSite") is not False:
                continue
            status = game.get("status", event.get("status", {})).get("type", {}).get("name", "")
            if status not in {"STATUS_SCHEDULED", "STATUS_IN_PROGRESS", "STATUS_HALFTIME", "STATUS_END_PERIOD", "STATUS_FINAL", "STATUS_FINAL_OVERTIME"}:
                continue
            date = dt.datetime.fromisoformat(game.get("date", event["date"]).replace("Z", "+00:00")).astimezone(ET).date()
            ids = sorted(str(side.get("team", {}).get("id", "")) for side in game.get("competitors", []))
            if date == day and len(ids) == 2 and ids[0] != ids[1] and all(i.isdigit() for i in ids):
                rows.add("-".join(ids))
    return day.isoformat(), sorted(rows)


def days(start, end):
    return [start + dt.timedelta(days=i) for i in range((end-start).days + 1)]


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--start", type=dt.date.fromisoformat, default=dt.date(2026, 11, 1))
    p.add_argument("--end", type=dt.date.fromisoformat, default=dt.date(2027, 3, 14))
    p.add_argument("--output", type=pathlib.Path, default=pathlib.Path("data"))
    p.add_argument("--cache", type=pathlib.Path)
    args = p.parse_args()
    if args.cache:
        args.cache.mkdir(parents=True, exist_ok=True)
    args.output.mkdir(parents=True, exist_ok=True)
    span = days(args.start, args.end)
    with concurrent.futures.ThreadPoolExecutor(max_workers=12) as pool:
        pending = {(g,d):pool.submit(collect,g,d,args.cache) for g in ("men","women") for d in span}
        for gender in ("men","women"):
            rows = dict(pending[gender,d].result() for d in span)
            rows = {d:games for d,games in rows.items() if games}
            if not rows:
                raise ValueError(f"No flagged games in {gender}")
            payload = {"season":SEASON,"gender":gender,"source":"ESPN DI scoreboard; explicit regular-season conference flag; non-neutral only","first_day":str(args.start),"last_day":str(args.end),"days":rows}
            path = args.output / f"cbb-conference-game-tags-{gender}-2027.json"
            path.write_text(json.dumps(payload, separators=(",",":")) + "\n")
            print(gender, len(rows), sum(map(len,rows.values())), path, flush=True)


if __name__ == "__main__":
    main()
