#!/usr/bin/env python3
"""Request a bounded DIII source check after a missed Actions schedule."""
from __future__ import annotations

import argparse
from datetime import datetime, timedelta, timezone
import json
import os
from pathlib import Path
import re
from urllib.parse import quote, urlencode
from urllib.request import Request, urlopen

from d2_refresh_watchdog import ACTIVE_RUN, ET, SCORE_GAP, SEASON, active_fixture, recent_check

BUILD = "Build NCAA DIII scoreboard and verify every eligible final"
AUDIT = "Audit DIII-only publication contracts"
COMMIT = "Commit DIII-only verified snapshots (never modify DI or DII)"


def read_edition(data, gender, *, official=False):
    middle = "-official-fixtures" if official else ""
    path = data / f"d3-{gender}{middle}-{SEASON}.json"
    doc = json.loads(path.read_text(encoding="utf-8"))
    key = "fixtures" if official else "games"
    if (doc.get("division"), doc.get("gender"), doc.get("season")) != ("d3", gender, SEASON) or not isinstance(doc.get(key), list):
        raise ValueError(f"Wrong DIII edition: {path.name}")
    return doc


def workloads(data, now):
    """Count near-tip or unresolved NCAA cards, plus dated official-only games."""
    result = {}
    for gender in ("men", "women"):
        ledger = read_edition(data, gender)
        official = read_edition(data, gender, official=True)
        if not isinstance(ledger.get("teams"), list):
            raise ValueError("Missing DIII team identities")
        orgs = {t["id"]: t.get("ncaa_org_id") for t in ledger["teams"]}

        def signature(day, away, home):
            if not (type(away) is int and type(home) is int and away > 0 and home > 0 and away != home):
                return None
            return day, *sorted((away, home))

        # The display overlay can still say 'scheduled' for a game already final
        # in the NCAA feed, or the designation may swap for a neutral site.
        matched = {
            signature(g.get("date"), orgs.get(g.get("away")), orgs.get(g.get("home")))
            for g in ledger["games"]
        }
        active = {
            str(g["id"]) for g in ledger["games"] if g.get("id")
            and not any(g.get(k) for k in ("result_disputed", "reviewed_postponement"))
            and active_fixture(g, now)
        }
        local = now.astimezone(ET)
        for g in official["fixtures"]:
            key = signature(g.get("date"), g.get("away_org_id"), g.get("home_org_id"))
            if not key or key in matched or not g.get("id") or g.get("status") != "scheduled":
                continue
            if g.get("neutral_home_designation_unconfirmed") or g.get("result_disputed"):
                continue
            # A raw school tip is not Eastern; don't guess a start or query a
            # same-day calendar-only game before the afternoon Eastern.
            if g.get("date") == local.date().isoformat() and local.hour < 14:
                continue
            if active_fixture({"date": g["date"], "status": "scheduled", "start_time": g.get("start_time_et")}, now):
                active.add(str(g["id"]))
        result[gender] = len(active)
    return result


def needed(work, jobs, now, *, busy):
    return bool(sum(work.values()) and not busy and not recent_check(
        [j for j in jobs if any(s.get("name") == AUDIT and s.get("conclusion") == "success" for s in j.get("steps", []))],
        BUILD, COMMIT, now, SCORE_GAP
    ))


def previous_jobs(repository, now, token):
    if not re.fullmatch(r"[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+", repository):
        raise ValueError("Invalid GitHub repository")
    base = "https://api.github.com/repos/" + quote(repository, safe="/") + "/actions/"
    since = (now - SCORE_GAP - timedelta(minutes=45)).isoformat(timespec="seconds").replace("+00:00", "Z")
    headers = {
        "Accept": "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "Sporting-Life-DIII-freshness",
    }
    if token:
        headers["Authorization"] = "Bearer " + token

    def get(route):
        with urlopen(Request(base + route, headers=headers), timeout=7) as response:
            return json.load(response)

    route = "workflows/d3-basketball.yml/runs?" + urlencode({"branch": "main", "per_page": 20, "created": ">=" + since})
    rows = get(route)["workflow_runs"]
    if not isinstance(rows, list):
        raise ValueError("Missing DIII runs")
    if any(r.get("status") in ACTIVE_RUN for r in rows):
        return [], True
    jobs = []
    for row in rows:
        if type(row.get("id")) is not int or row.get("status") != "completed" or row.get("conclusion") != "success":
            continue
        batch = get(f"runs/{row['id']}/jobs?per_page=5")["jobs"]
        if not isinstance(batch, list):
            raise ValueError("Missing DIII job receipts")
        jobs.extend(batch)
        if not needed({"all": 1}, jobs, now, busy=False):
            break
    return jobs, False


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data", type=Path, default=Path("data"))
    args = parser.parse_args()
    now = datetime.now(timezone.utc)
    reserve = False
    try:
        work = workloads(args.data, now)
        records, busy = previous_jobs(os.environ["GITHUB_REPOSITORY"], now, os.environ.get("GH_TOKEN")) if sum(work.values()) else ([], False)
        reserve = needed(work, records, now, busy=busy)
        print(f"DIII reserve: {work['men']} men's and {work['women']} women's active/unresolved games; active_run={busy}, needed={reserve}.")
    except (KeyError, OSError, TypeError, ValueError) as exc:
        print(f"::warning::DIII reserve couldn't verify refresh receipts ({type(exc).__name__}); existing publisher triggers remain in place.")
    if output := os.environ.get("GITHUB_OUTPUT"):
        with open(output, "a", encoding="utf-8") as file:
            file.write(f"needed={str(reserve).lower()}\n")


if __name__ == "__main__":
    main()
