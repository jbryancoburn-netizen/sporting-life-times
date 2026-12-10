#!/usr/bin/env python3
"""Gate the reserve DII workflow without fetching or inventing a score.

GitHub can delay or drop cron events. A separate active CBB workflow wakes
this gate. The publication ledger's as_of is NOT the last successful check:
the lean DII builder intentionally emits no commit for an unchanged slate.
"""
from __future__ import annotations

import argparse
from datetime import date, datetime, time, timedelta, timezone
import json
import os
from pathlib import Path
import re
from urllib.parse import quote, urlencode
from urllib.request import Request, urlopen
from zoneinfo import ZoneInfo

ET = ZoneInfo("America/New_York")
SCORE_CHECK = "Validate newly collected scoreboards before publication"
ARCHIVE_CHECK = "Backfill verified boxes independently of the score commit"
SCORE_COMMIT = "Commit verified game scores before researching the archive"
ARCHIVE_COMMIT = "Commit verified DII-only archive and player data"
ACTIVE_RUN = {"queued", "in_progress", "waiting", "requested", "pending"}
BOX_SIGNATURE = ("id", "date", "away", "home", "away_score", "home_score")
SCORE_GAP = timedelta(minutes=45)
ARCHIVE_GAP = timedelta(hours=2)
PREGAME_MARGIN = timedelta(minutes=20)
SEASON = "2026-27"
ACTIVE = {"live", "scheduled", "unverified"}
ROLE_EXCLUDED = re.compile(r"disput|conflict|review|suspend|cancel", re.I)
ET_CLOCK = re.compile(r"(?P<hh>1[0-2]|[1-9]):(?P<mm>[0-5][0-9])\s*(?P<ampm>AM|PM)\s*(?:ET|EST|EDT)", re.I)


def stamp(value):
    try:
        parsed=datetime.fromisoformat(str(value).replace("Z", "+00:00"))
        return parsed if parsed.tzinfo else None
    except (TypeError, ValueError):
        return None


def active_fixture(game, now):
    if game.get("status") not in ACTIVE or ROLE_EXCLUDED.search(str(game.get("status_detail") or "")):
        return False
    try:
        day=date.fromisoformat(game["date"])
    except (TypeError, ValueError, KeyError):
        return False
    local=now.astimezone(ET)
    if not local.date()-timedelta(days=2) <= day <= local.date()+timedelta(days=1):
        return False
    if game.get("status")=="live" or day < local.date():
        return True
    kickoff=ET_CLOCK.fullmatch(str(game.get("start_time") or "").strip())
    if not kickoff:
        # When tip-off isn't confirmed, allow a bounded same-day source check.
        return day==local.date()
    hour=int(kickoff["hh"]) % 12 + (12 if kickoff["ampm"].upper()=="PM" else 0)
    start=datetime.combine(day,time(hour,int(kickoff["mm"])),ET)
    return start <= local+PREGAME_MARGIN


def verified_final(game):
    return (game.get("status")=="final" and game.get("verified") is True
            and game.get("id") and game.get("away") and game.get("home") and game["away"] != game["home"] and not ROLE_EXCLUDED.search(str(game.get("status_detail") or ""))
            and all(type(game.get(k)) is int and game[k]>=0 for k in ("away_score","home_score"))
            and game["away_score"]!=game["home_score"])


def read_workloads(data_path, now):
    dates={(now.astimezone(ET).date()-timedelta(days=i)).isoformat() for i in range(3)}
    score, archive = 0, 0
    for gender in ("men", "women"):
        doc=json.loads((data_path/f"d2-{gender}-{SEASON}.json").read_text())
        if (doc.get("division"),doc.get("season"),doc.get("gender"))!=("II",SEASON,gender) or not isinstance(doc.get("games"),list):
            raise ValueError(f"Wrong {gender} DII ledger")
        boxes_by_id={}
        for day in dates:
            path=data_path/"d2-boxscores"/gender/(day+".json")
            if not path.exists():
                continue
            boxes=json.loads(path.read_text())
            if ((boxes.get("schema"),boxes.get("division"),boxes.get("season"),boxes.get("gender"),boxes.get("date"))
                    != (1,"II",SEASON,gender,day) or not isinstance(boxes.get("games"),dict)):
                raise ValueError(f"Wrong edition or date in {path.name} box archive")
            boxes_by_id.update(boxes["games"])
        score+=sum(active_fixture(g,now) for g in doc["games"]+doc.get("outside_dii",{}).get("games",[]))
        archive+=sum(1 for g in doc["games"] if verified_final(g) and g.get("date") in dates
                     and not box_matches(boxes_by_id.get(str(g["id"])),g))
    return score, archive


def box_matches(box, game):
    return (isinstance(box,dict) and all(box.get(key)==game[key] for key in BOX_SIGNATURE)
            and all(isinstance(box.get(side+"_stats"),dict)
                    and box[side+"_stats"].get("points")==game[side+"_score"] for side in ("away","home")))


def recent_check(job_records, check_name, commit_name, now, gap):
    for job in job_records:
        steps={step.get("name"): step for step in job.get("steps",[])}
        check,commit=steps.get(check_name,{}),steps.get(commit_name,{})
        ended=stamp(check.get("completed_at"))
        if (check.get("conclusion")==commit.get("conclusion")=="success"
                and ended and now-gap<=ended<=now):
            return True
    return False


def choose(score, archive, jobs, now, *, busy=False):
    return {"scores": bool(not busy and score and not recent_check(jobs,SCORE_CHECK,SCORE_COMMIT,now,SCORE_GAP)),
            "archive": bool(not busy and archive and not recent_check(jobs,ARCHIVE_CHECK,ARCHIVE_COMMIT,now,ARCHIVE_GAP))}


def previous_jobs(repository, now, token):
    if not re.fullmatch(r"[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+",repository):
        raise ValueError("Invalid GitHub repository name")
    base="https://api.github.com/repos/"+quote(repository,safe="/")+"/actions/"
    since=(now-ARCHIVE_GAP-timedelta(minutes=10)).isoformat(timespec="seconds").replace("+00:00","Z")
    headers={"Accept":"application/vnd.github+json","X-GitHub-Api-Version":"2022-11-28",
             "User-Agent":"Sporting-Life-DII-freshness"}
    if token:headers["Authorization"]="Bearer "+token
    def get(path):
        with urlopen(Request(base+path,headers=headers),timeout=7) as response:
            return json.load(response)
    result=get("workflows/d2-basketball.yml/runs?"+urlencode({"branch":"main","per_page":15,"created":">="+since}))
    if not isinstance(result.get("workflow_runs"),list):
        raise ValueError("Missing workflow runs in the GitHub response")
    if any(row.get("status") in ACTIVE_RUN for row in result["workflow_runs"]):
        return [],True
    jobs=[]
    for row in result["workflow_runs"]:
        ident=row.get("id")
        if type(ident) is not int or row.get("status")!="completed":
            continue
        # A score step may have succeeded before an independent archive
        # failure. Inspect step receipts, not just workflow conclusions.
        run_jobs=get("runs/"+str(ident)+"/jobs?per_page=10").get("jobs")
        if not isinstance(run_jobs,list):
            raise ValueError("Missing workflow jobs in the GitHub response")
        jobs.extend(run_jobs)
        coverage=choose(True,True,jobs,now)
        if not any(coverage.values()):
            break
    return jobs,False


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--data",type=Path,default=Path("data"))
    args=p.parse_args()
    now=datetime.now(timezone.utc)
    outputs={"scores":False,"archive":False}
    try:
        score, archive = read_workloads(args.data, now)
        busy=False
        if score or archive:
            jobs,busy=previous_jobs(os.environ["GITHUB_REPOSITORY"],now,os.environ.get("GH_TOKEN"))
            outputs=choose(score,archive,jobs,now,busy=busy)
        print(f"DII reserve: {score} active / unresolved fixtures; {archive} recent verified finals missing boxes; "
              f"active_run={busy}, scores={outputs['scores']}, archive={outputs['archive']}.")
    except (KeyError, OSError, ValueError) as exc:
        # Don't repeatedly dispatch blind refreshes when job receipts are down.
        # The independent scheduled and push refreshes are still in place.
        print(f"::warning::DII reserve check could not verify freshness: {type(exc).__name__}; the regular schedule remains enabled.")
    if notice:=os.environ.get("GITHUB_OUTPUT"):
        with open(notice,"a",encoding="utf-8") as output:
            for key,value in outputs.items():
                output.write(f"{key}={str(value).lower()}\n")
            output.write(f"needed={str(any(outputs.values())).lower()}\n")


if __name__=="__main__":
    main()
