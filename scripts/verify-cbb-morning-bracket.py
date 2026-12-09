#!/usr/bin/env python3
"""Verify yesterday's Eastern D-I slate against the exact public Bracket Watch inputs.

This is read-only. Incomplete slates or disputed results never earn a passing
receipt, and this checker cannot change any score, venue, ranking or placement.
"""
import argparse
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta
import json
import math
import sys
import time
from urllib.request import Request, urlopen
from zoneinfo import ZoneInfo

EASTERN = ZoneInfo("America/New_York")
PAGES = "https://jbryancoburn-netizen.github.io/sporting-life-times"
ESPN = "https://site.api.espn.com/apis/site/v2/sports/basketball"
SEASON = "2026-27"
OFFICIAL_SCORES = {"espn_and_ncaa_origin", "ncaa_origin_final_espn_fixture",
                   "school_verified_score_correction"}
NOT_PLAYED = {"STATUS_CANCELED", "STATUS_CANCELLED", "STATUS_POSTPONED",
              "STATUS_ABANDONED", "STATUS_NO_CONTEST"}


def get(url, *, as_json=True):
    req = Request(url, headers={"User-Agent": "SLT-Basketball-Morning-Verification",
                               "Cache-Control": "no-cache"})
    with urlopen(req, timeout=20) as response:
        return json.load(response) if as_json else response.read().decode()


def eastern_day(value):
    if len(value) == 10:
        return date.fromisoformat(value)
    stamp = datetime.fromisoformat(value.replace("Z", "+00:00"))
    if stamp.tzinfo is None:
        raise ValueError("Tipoff timestamp lacks an offset")
    return stamp.astimezone(EASTERN).date()


def fetch_scoreboard(edition, day):
    base = f"{ESPN}/{edition}-college-basketball/scoreboard?"
    urls = [
        f"{base}{group}limit=1000&dates={d:%Y%m%d}"
        for d in (day, day + timedelta(days=1)) for group in ("", "groups=50&")
    ]
    combined = {}
    # Providers use single-date scoreboard windows. Supplement the first
    # window for later tips, then retain only the Eastern slate in compare().
    with ThreadPoolExecutor(max_workers=4) as pool:
        for payload in pool.map(get, urls):
            rows = payload.get("events")
            if not isinstance(rows, list) or len(rows) >= 1000:
                raise ValueError(f"Invalid or truncated {edition} scoreboard payload")
            for event in rows:
                key = str(event.get("id", ""))
                if not key.isdigit():
                    continue
                if key not in combined or not combined[key].get("status", {}).get("type", {}).get("completed"):
                    combined[key] = event
    return combined


def compare(day, primary, source, crosswalk, count, edition):
    ratings, finals = primary["rankings"], primary["events"]
    eligible = {str(r["team_id"]) for r in ratings}
    if (primary["season"] != SEASON or primary["model"] != "retro-clean-slate"
        or (primary.get("gender") == "women") != (edition == "womens")
        or primary["starting_elo"] != 1500 or len(ratings) != count or len(eligible) != count
        or not eligible <= set(crosswalk.values())
        or any(row["base_elo"] != 1500 or not math.isfinite(row["elo"]) for row in ratings)
        or primary["games_played"] != len(finals)):
        raise ValueError(f"{edition} RETRO data failed its edition safety gate")
    by_id = {str(g["id"]).removeprefix("espn:"): g for g in finals}
    by_fixture = {(eastern_day(g["date"]), str(g["home_id"]), str(g["away_id"])): g for g in finals}
    if len(by_id) != len(finals):
        raise ValueError(f"{edition} public RETRO contains duplicate final IDs")
    report = dict(matched=0, official_override=0, missing=[], pending=[], conflicting=[], eastern_slate=[],
                  provider_coverage=[])
    eligible_source_games = 0
    for event_id, event in source.items():
        if eastern_day(event["date"]) != day:
            continue
        season = event.get("season") or {}
        if season.get("year") not in (2027, None) or season.get("type") not in (2, 3, None):
            continue
        competition = (event.get("competitions") or [{}])[0]
        sides = {s["homeAway"]: s for s in competition.get("competitors", []) if "homeAway" in s}
        home, away = [
            crosswalk.get(str(sides.get(side, {}).get("team", {}).get("id", "")))
            for side in ("home", "away")
        ]
        if home not in eligible or away not in eligible or home == away:
            continue  # Non-D-I opponents are not part of the independent RETRO model.
        status = event.get("status", {}).get("type", {})
        if status.get("name") in NOT_PLAYED:
            continue
        eligible_source_games += 1
        landed = by_id.get(event_id) or by_fixture.get((day, home, away))
        if status.get("completed") is not True:
            report["pending"].append(event_id)
            continue
        try:
            expected = int(sides["home"]["score"]), int(sides["away"]["score"])
            if min(expected) < 1 or expected[0] == expected[1]:
                raise ValueError("Unusable completed scores")
        except (KeyError, TypeError, ValueError):
            report["pending"].append(event_id)
            continue
        if not landed:
            report["missing"].append(event_id)
            continue
        if (str(landed["home_id"]), str(landed["away_id"])) != (home, away):
            report["conflicting"].append(event_id)
            continue
        if eastern_day(landed["date"]) != day:
            report["eastern_slate"].append(event_id)
            continue
        actual = landed["home_score"], landed["away_score"]
        if actual == expected:
            report["matched"] += 1
        elif landed.get("score_certified") is True or landed.get("score_evidence") in OFFICIAL_SCORES:
            report["official_override"] += 1  # Preserve stronger published score evidence.
        else:
            report["conflicting"].append(event_id)
    if not eligible_source_games:
        published_count = sum(d == day and h in eligible and a in eligible for d, h, a in by_fixture)
        if published_count:
            report["provider_coverage"].append(f"No eligible scoreboard games; {published_count} published D-I finals on {day}")
    return report


def verify_edition(edition, day, stamp):
    is_women = edition == "womens"
    gender, route = ("women", "ncaaw") if is_women else ("men", "ncaam")
    page = get(f"{PAGES}/ncaam-tournament.html?gender={gender}&morning={stamp}", as_json=False)
    loader = "wbb-bracket-watch.js" if is_women else "mbb-newspaper.js"
    if loader not in page or "cbb-bracket-watch-layout.js" not in page:
        raise ValueError(f"{gender} public Bracket Watch loader is unavailable")
    primary = get(f"{PAGES}/data/{route}-2026-27-retro-primary.json?morning={stamp}")
    if is_women:
        crosswalk = {str(t["team_id"]): str(t["team_id"]) for t in primary["rankings"]}
    else:
        registry = get(f"{PAGES}/data/ncaam-2026-27-espn-team-crosswalk.json?morning={stamp}")
        crosswalk = {str(t["espn_id"]): str(t["id"]) for t in registry["teams"] if t.get("espn_id")}
    report = compare(day, primary, fetch_scoreboard(edition, day), crosswalk,
                     363 if is_women else 365, edition)
    print(f"{gender} · verified prior slate {day}: {json.dumps(report)}", flush=True)
    return not any(report[k] for k in ("missing", "pending", "conflicting", "eastern_slate", "provider_coverage"))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--day", type=date.fromisoformat,
                        default=datetime.now(EASTERN).date() - timedelta(days=1))
    parser.add_argument("--attempts", type=int, default=1)
    parser.add_argument("--wait", type=int, default=50)
    args = parser.parse_args()
    if not date(2026, 11, 1) <= args.day <= date(2027, 4, 30):
        print("No 2026–27 Division I tournament-projection slate to verify.")
        return 0
    for attempt in range(args.attempts):
        with ThreadPoolExecutor(max_workers=2) as pool:
            futures = [pool.submit(verify_edition, e, args.day, time.time_ns())
                       for e in ("mens", "womens")]
            outcomes = []
            for future in futures:
                try:
                    outcomes.append(future.result())
                except (OSError, ValueError, TypeError, KeyError) as error:
                    print(f"Source unavailable or invalid: {error}", file=sys.stderr, flush=True)
                    outcomes.append(False)
        if all(outcomes):
            return 0
        if attempt + 1 < args.attempts:
            time.sleep(args.wait)
    return 1


if __name__ == "__main__":
    sys.exit(main())
