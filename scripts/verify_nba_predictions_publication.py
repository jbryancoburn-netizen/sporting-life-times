#!/usr/bin/env python3
"""Independently validate NBA reader depth and compare the deployed edition to staging."""
import argparse
from datetime import datetime, timedelta, timezone
import json
import math
from pathlib import Path
import re
import time
from urllib.request import Request, urlopen


def timestamp(value):
    result = datetime.fromisoformat(value.replace("Z", "+00:00"))
    if result.tzinfo is None:
        raise ValueError("NBA timestamp has no time zone")
    return result


def canonical(value):
    return {"NY": "NYK", "SA": "SAS", "GS": "GSW", "NO": "NOP", "WSH": "WAS", "UTAH": "UTA"}.get(value, value)


def game_id(value):
    match = re.fullmatch(r"(?:espn-nba-)?([0-9]{7,12})", str(value))
    return match[1] if match else None


def verify(edition, schedule, now=None):
    """Reject stale, malformed, or partial editions. An honest verified empty slate is valid."""
    now = now or datetime.now(timezone.utc)
    assert edition["schema"] == "slt-nba-game-predictions-v1" and edition["league"] == "NBA" and edition["season"] == "2026-27"
    assert edition["status"] == "ready", "Reader forecasts withheld: " + str(edition.get("reason"))
    generated = timestamp(edition["generated_at"])
    schedule_stamp = timestamp(schedule["updated_at"])
    assert generated <= now + timedelta(minutes=5) and now - schedule_stamp <= timedelta(hours=6), "Stale NBA prediction edition"
    assert schedule_stamp <= generated + timedelta(minutes=5)
    assert edition["source"]["schedule_updated_at"] == schedule["updated_at"], "Forecast and published schedule revisions differ"
    assert edition["source"]["schedule"] == schedule["source"] and bool(schedule["dates_checked"])
    fixtures = set()
    for game in schedule["games"]:
        if game["state"] != "pre" or timestamp(game["date"]) <= generated:
            continue
        sides = {team["home_away"]: canonical(team["code"]) for team in game["teams"]}
        identity = game_id(game["id"])
        assert identity, "Missing future-game identity"
        fixtures.add((identity, timestamp(game["date"]), sides["away"], sides["home"]))

    rows = edition["games"]
    count = edition["coverage"]
    assert count["projected_upcoming"] == count["scheduled_upcoming"] == len(rows) == len(fixtures)
    assert count["teams"] == 30 and count["settled_boxscores"] >= 20
    actual = set()
    ids = set()
    for row in rows:
        identity = row["id"]
        assert identity not in ids and game_id(identity) == identity, "Invalid or duplicate prediction identity"
        ids.add(identity)
        actual.add((identity, timestamp(row["date"]), row["away"], row["home"]))
        delta = row["home_margin"]
        spread = row["spread_points"]
        assert math.isfinite(delta) and spread == math.copysign(math.floor(abs(delta) * 2 + 0.5) / 2, delta), "Non-half-point or mismatched spread"
        assert type(row["home_score"]) is int and type(row["away_score"]) is int and row["home_score"] != row["away_score"]
        assert 0 < row["home_win_probability"] < 1
    assert actual == fixtures, "Projected NBA matchups do not exactly match upcoming published fixtures"
    return len(rows)


def verify_deployed(root, site):
    files = ("data/nba-game-predictions.json", "data/nba-upcoming-schedule.json")
    local = [json.loads((root / f).read_text()) for f in files]
    # Withholding must not interrupt unrelated final-score, news, or docket
    # publication. Confirm it reached the reader honestly; the independent
    # audit still fails and alerts when usable forecasts are unavailable.
    if local[0]["status"] == "ready":
        verify(*local)
    else:
        assert local[0]["status"] == "unavailable" and local[0]["reason"] and local[0]["games"] == []
    last = None
    for attempt in range(8):
        try:
            stamp = str(time.time_ns())
            public = []
            for f in files:
                request = Request(site.rstrip("/") + "/" + f + "?nba-verify=" + stamp,
                                  headers={"User-Agent": "SLT-NBA-Publication/1.0", "Cache-Control": "no-cache"})
                with urlopen(request, timeout=15) as result:
                    public.append(json.load(result))
            assert public == local, "Published forecasts and schedule do not match the staged edition"
            print("Verified public NBA forecast edition:", public[0]["status"], public[0]["coverage"]["projected_upcoming"], "scheduled projections")
            return
        except (AssertionError, OSError, ValueError, KeyError) as error:
            last = error
            if attempt < 7:
                time.sleep(9)
    raise SystemExit("Public NBA forecast publication unverified: " + str(last))


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--root", type=Path, required=True)
    parser.add_argument("--site", required=True)
    args = parser.parse_args()
    verify_deployed(args.root, args.site)
