"""Verify and publish DII team and player box scores by edition and game date."""
import argparse
import datetime as dt
import json
import re
import time
from urllib.request import Request, urlopen
from urllib.parse import urlsplit
from collections import Counter, defaultdict
from pathlib import Path
from urllib.error import HTTPError
from zoneinfo import ZoneInfo

try:
    from scripts.d2_retro_efficiency import (
        MODEL, SPORT, MIN_GAMES, MIN_TEAM_SHARE, NATIONAL_GAMES_SHARE, NATIONAL_TEAMS_SHARE,
        contest_id, final_games, fit, get_box, identity, integer, ranks,
    )
except ModuleNotFoundError:
    from d2_retro_efficiency import (
        MODEL, SPORT, MIN_GAMES, MIN_TEAM_SHARE, NATIONAL_GAMES_SHARE, NATIONAL_TEAMS_SHARE,
        contest_id, final_games, fit, get_box, identity, integer, ranks,
    )
try:
    from .d2_verified_site_orientation import reorient_archived_box, reviewed_school_box_source
except ImportError:
    from d2_verified_site_orientation import reorient_archived_box, reviewed_school_box_source

SCHEMA = 1
SEASON = "2026-27"
FIELDS = dict(zip(
    "points fga fgm fta ftm tpa tpm orb reb ast to stl blk pf".split(),
    ("points fieldGoalsAttempted fieldGoalsMade freeThrowsAttempted freeThrowsMade "
     "threePointsAttempted threePointsMade offensiveRebounds totalRebounds assists "
     "turnovers steals blockedShots personalFouls").split(),
))
KEYS_REQUIRED = {"points","fga","fgm","fta","ftm","tpm","orb","to"}
SIG_FIELDS = ("id","date","away","home","away_score","home_score")
DAY = re.compile(r"\d{4}-\d{2}-\d{2}\Z")
RATE_DELAY = .52


def counts(row):
    if not isinstance(row,dict):
        return {}
    out = {}
    for key, field in FIELDS.items():
        try:
            out[key] = integer(row.get(field))
        except ValueError:
            pass
    return out


def checked_totals(values, official):
    if not KEYS_REQUIRED <= values.keys():
        return False
    s = values
    return (s["points"] == official == 2*s["fgm"]+s["ftm"]+s["tpm"]
            and 0 <= s["tpm"] <= s["fgm"] <= s["fga"] <= 180
            and 0 <= s["ftm"] <= s["fta"] <= 100 and s["orb"] <= s["fga"]
            and s["to"] <= 65 and ("tpa" not in s or s["tpm"] <= s["tpa"] <= s["fga"])
            and ("reb" not in s or s["orb"] <= s["reb"]))


def verified_players(rows, points):
    if not isinstance(rows,list):
        return []
    players = []
    seen = set()
    for row in rows:
        if not isinstance(row,dict):
            return []
        first,last = row.get("firstName"),row.get("lastName")
        name = " ".join(v.strip() for v in (first,last) if isinstance(v,str) and v.strip())
        player_id = str(row.get("id", ""))
        key = (player_id,name)
        values = counts(row)
        if not name or len(name)>150 or key in seen or "points" not in values:
            return []
        seen.add(key)
        person = {"name":name,**values}
        minutes = str(row.get("minutesPlayed", ""))
        if re.fullmatch(r"\d{1,2}(?:(?:\.\d{1,2})|(?::[0-5]\d))?",minutes):
            person["minutes"] = minutes
        players.append(person)
    return players if sum(p["points"] for p in players)==points else []


def reconcile_verified_scores(games, evidence, gender):
    """Correct only an exact prior result independently verified by both schools."""
    if not isinstance(evidence,dict) or evidence.get("season")!=SEASON:
        return 0
    hits=0
    for gid,fix in evidence.get("score_corrections",{}).get(gender,{}).items():
        game=games.get(gid)
        if (not game or game.get("status")!="final" or game.get("verified") is not True
                or any(game.get(k)!=fix.get(k) for k in ("date","away","home"))
                or contest_id(game)!=fix.get("ncaa_id")):
            continue
        prior=fix.get("prior")
        final=fix.get("official")
        urls=fix.get("evidence",[])
        if (not isinstance(prior,list) or len(prior)!=2 or not all(type(n) is int and n>0 for n in prior)
                or not isinstance(final,list) or len(final)!=2 or not all(type(n) is int and n>0 for n in final)
                or (fix.get("kind")!="score_disagreement" and final!=prior[::-1]) or final[0]==final[1]
                or len(urls)!=2 or any(urlsplit(u).scheme!="https" or not urlsplit(u).hostname for u in urls)
                or urlsplit(urls[0]).hostname==urlsplit(urls[1]).hostname):
            continue
        if [game.get("away_score"),game.get("home_score")]==prior:
            game["away_score"],game["home_score"]=final
            game["score_correction"]={"reason":"verified official school score assignment","evidence":urls}
            hits+=1
    for gid,fix in evidence.get("neutral_site_corrections",{}).get(gender,{}).items():
        game=games.get(gid)
        if (game and game.get("status")=="final" and game.get("verified") is True
                and game.get("neutral") is False and contest_id(game)==gid
                and all(game.get(k)==fix.get(k) for k in ("date","away","home"))
                and [game.get("away_score"),game.get("home_score")]==fix.get("score")):
            game.update(neutral=True,venue=fix["venue"],venue_source_url=fix["evidence"],neutral_site_evidence=fix["box_url"])
    return hits


def ncaa_identity_matches(team, expected):
    if expected.startswith("ncaa-name:"):
        _,id_,name=expected.split(":",2)
        return str(team.get("teamId"))==id_ and str(team.get("nameFull","")).strip().casefold()==name.casefold()
    return team.get("seoname")==expected


def official_box(raw, cid, game, slugs, gender):
    if (not isinstance(raw,dict) or str(raw.get("contestId"))!=cid
            or raw.get("status")!="F" or str(raw.get("division"))!="2"
            or raw.get("sportCode")!=SPORT[gender]
            or not isinstance(raw.get("teams"),list) or len(raw["teams"])!=2
            or not isinstance(raw.get("teamBoxscore"),list) or len(raw["teamBoxscore"])!=2):
        return None
    listed,boxes=raw["teams"],raw["teamBoxscore"]
    if (not all(isinstance(t,dict) and t.get("teamId") is not None for t in listed+boxes)
            or len({str(t["teamId"]) for t in listed})!=2 or len({str(t["teamId"]) for t in boxes})!=2):
        return None
    result = {f:game[f] for f in SIG_FIELDS}
    result["ncaa_id"] = cid
    result["official_url"] = f"https://www.ncaa.com/game/{cid}/boxscore"
    result["source_type"] = "ncaa"
    for index,side in enumerate(("away","home")):
        matches=[team for team in listed if ncaa_identity_matches(team,slugs[index])
                 and (game.get("neutral") is True or team.get("isHome") is bool(index))]
        if len(matches)!=1:
            return None
        team=matches[0]
        box=next((record for record in boxes if str(record["teamId"])==str(team["teamId"])),{})
        stats=counts(box.get("teamStats"))
        if not checked_totals(stats,game[side+"_score"]):
            return None
        result[side+"_stats"]=stats
        result[side+"_players"]=verified_players(box.get("playerStats"),stats["points"])
    return result


def read_archive(folder, gender):
    games = {}
    for path in sorted(folder.glob("*.json")):
        day = path.stem
        if not DAY.fullmatch(day):
            continue
        payload = json.loads(path.read_text())
        if ((payload.get("schema"),payload.get("division"),payload.get("season"),payload.get("gender"),payload.get("date"))
                != (SCHEMA,"II",SEASON,gender,day) or not isinstance(payload.get("games"),dict)):
            raise ValueError(f"Wrong edition in {path}")
        if games.keys() & payload["games"].keys():
            raise ValueError("Duplicate game in published box archive")
        games.update(payload["games"])
    return games


def write_json(path, obj):
    data = json.dumps(obj,ensure_ascii=False,separators=(",",":"))+"\n"
    if path.exists() and path.read_text()==data:
        return
    path.parent.mkdir(parents=True,exist_ok=True)
    temp=path.with_suffix(".tmp")
    temp.write_text(data)
    temp.replace(path)


def archive_matches(box,g,cid):
    return (isinstance(box,dict) and all(box.get(key)==g[key] for key in SIG_FIELDS)
            and (box.get("source_type")!="ncaa" or box.get("ncaa_id")==cid)
            and all(isinstance(box.get(side+"_stats"),dict) and
                    checked_totals(box[side+"_stats"],g[side+"_score"]) for side in ("away","home")))


def archive_fit(payload, finals, boxes, cutoff):
    teams = {t["id"]:t for t in payload["teams"] if not t.get("not_eligible_for_dii_elo")}
    eligible = final_games({**payload,"games":finals},teams,cutoff)
    counted,known = Counter(),Counter()
    observations=[]
    for g in eligible:
        a,h=g["away"],g["home"]
        known.update((a,h))
        box=boxes.get(g["id"])
        if not box:
            continue
        estimates=[]
        for side in ("away","home"):
            s=box[side+"_stats"]
            estimates.append(s["fga"]+.475*s["fta"]-s["orb"]+s["to"])
        p=sum(estimates)/2
        if not 35<=p<=150 or abs(estimates[0]-estimates[1])>15:
            continue
        site=int(g.get("neutral") is False and bool(g.get("venue_source_url")))
        observations.append((h,a,g["home_score"],g["away_score"],p,site))
        counted.update((a,h))
    offense,defense,mean,edge=fit(teams,observations)
    adequate=[t for t in teams if counted[t]>=MIN_GAMES and counted[t]>=MIN_TEAM_SHARE*known[t]]
    active=sum(n>=MIN_GAMES for n in known.values())
    national=(bool(eligible) and active>=30 and len(observations)>=NATIONAL_GAMES_SHARE*len(eligible)
              and len(adequate)>=NATIONAL_TEAMS_SHARE*active)
    rows=[]
    if mean is not None:
        for t in adequate:
            rows.append({"team_id":t,"games":counted[t],"verified_finals":known[t],
                         "adj_o":round(mean+offense[t],2),"adj_d":round(mean+defense[t],2)})
    if national:
        ranks(rows,"adj_o","offense_rank",True,MIN_GAMES)
        ranks(rows,"adj_d","defense_rank",False,MIN_GAMES)
    return {"version":MODEL,"through":cutoff,"verified_boxes":len(observations),
            "verified_finals":len(eligible),"rated_teams":len(rows),"active_teams":active,
            "national_ranks":national,"min_games":MIN_GAMES,"teams":rows,
            "estimated_venue_effect":round(edge,2),"league_rate":round(mean,2) if mean is not None else None}


def get_school_box(g, evidence, gender):
    try:
        from scripts.d2_school_boxscore import parse_school_boxscore, parse_conference_boxscore
    except ModuleNotFoundError:
        from d2_school_boxscore import parse_school_boxscore, parse_conference_boxscore
    url=evidence["url"]
    req=Request(url,headers={"User-Agent":"Mozilla/5.0 (compatible; SportingLifeTimes/1.0; +https://github.com/jbryancoburn-netizen/sporting-life-times)"})
    with urlopen(req,timeout=7) as response:
        html=response.read(3_000_000).decode("utf-8",errors="replace")
    return (parse_conference_boxscore if evidence.get("index_url") else parse_school_boxscore)(html,g,evidence,gender)


def full_players(box):
    return bool(box and box.get("away_players") and box.get("home_players"))


def collect(payload, crosswalk, old, today, *, fetch=get_box, budget=100, duration=155,
            school_sources=None, school_fetch=get_school_box, ncaa_overrides=None, conference_sources=None):
    gender=payload["gender"]
    if (payload.get("division"), payload.get("season"), crosswalk.get("season"))!=("II",SEASON,SEASON) or gender not in SPORT:
        raise ValueError("Mismatched DII ledger")
    finals=[g for g in payload["games"] if g.get("status")=="final" and g.get("verified") is True
            and isinstance(g.get("date"),str) and DAY.fullmatch(g["date"]) and g["date"]<=today.isoformat()
            and not re.search(r"disput|conflict|review|suspend|cancel",str(g.get("status_detail","")),re.I)
            and all(type(g.get(k)) is int and g[k]>=0 for k in ("away_score","home_score"))
            and g["away_score"]!=g["home_score"] and g.get("away") and g.get("home") and g["away"]!=g["home"]]
    source_counts=Counter(contest_id(g) for g in finals)
    official_slugs={t["id"]:identity(t,crosswalk.get(gender,{}).get(t["id"],{})) for t in payload["teams"]}
    for team, evidence in (ncaa_overrides or {}).items():
        if team in official_slugs and evidence.get("identity"):
            official_slugs[team]=evidence["identity"]
    slug_counts=Counter(official_slugs.values())
    old_attempts=payload.get("boxscore_attempts") or {}
    school_sources=school_sources or {}
    conference_sources=conference_sources or {}
    failures={}
    boxes={}
    results=Counter()
    attempts=0
    deadline=time.monotonic()+duration
    def priority(g):
        # Use the request budget on missing team boxes before retrying a
        # verified box that only lacks some player rows.
        have_team_box=archive_matches(reorient_archived_box(g,old.get(g["id"])),g,contest_id(g))
        return (not have_team_box,g["id"] in school_sources,g["date"],g["id"])
    for g in sorted(finals,key=priority,reverse=True):
        gid,cid=g["id"],contest_id(g)
        prior=reorient_archived_box(g,old.get(gid))
        if archive_matches(prior,g,cid):
            boxes[gid]=prior
            if full_players(prior):
                continue
        else:
            prior=None
        # Curated school boxes may resolve missing NCAA IDs. A conference
        # candidate is used after an NCAA source miss, not instead of an
        # already verified canonical result.
        source=school_sources.get(gid) or (conference_sources.get(gid) if not cid or gid in old_attempts else None)
        source=reviewed_school_box_source(g,source)
        if source and attempts<budget and time.monotonic()<deadline:
            try:
                attempts+=1
                candidate=school_fetch(g,source,gender)
            except (OSError,ValueError,KeyError):
                candidate=None
            if archive_matches(candidate,g,cid):
                if not prior or full_players(candidate):
                    boxes[gid]=candidate
                if full_players(candidate) or not cid:
                    continue
            if not cid:
                if gid not in boxes:results["official_school_box_not_reconciled"]+=1
                continue
        slugs=[official_slugs.get(g[side]) for side in ("away","home")]
        if not cid:
            if gid not in boxes:results["missing_contest_id"]+=1
            continue
        if source_counts[cid]!=1 or any(not slug or slug_counts[slug]!=1 for slug in slugs):
            if gid not in boxes:results["unresolved_identity"]+=1
            continue
        signature=[cid,g["away_score"],g["home_score"],g["away"],g["home"],slugs,bool(g.get("neutral"))]
        retry=old_attempts.get(gid)
        if isinstance(retry,dict) and retry.get("signature")==signature:
            try:
                if dt.date.fromisoformat(retry["checked"])+dt.timedelta(days=3)>today:
                    failures[gid]=retry
                    if gid not in boxes:
                        results[retry["reason"]]+=1
                    continue
            except (ValueError,TypeError,KeyError):
                pass
        if attempts>=budget or time.monotonic()>=deadline:
            if gid not in boxes:results["not_yet_checked"]+=1
            continue
        attempts+=1
        not_found=False
        try:
            raw=fetch(cid)
        except HTTPError as exc:
            if exc.code in (404,428):
                raw=None
                not_found=True
            elif exc.code==429:
                # Stop on rate limiting / upstream trouble. A transient
                # failure is never cached as a game with no official box.
                if gid not in boxes:results["upstream_retry"]+=1
                budget=attempts
                continue
            else:
                if gid not in boxes:results["upstream_retry"]+=1
                continue
        except FileNotFoundError:
            if gid not in boxes:results["not_yet_checked"]+=1
            continue
        except (OSError,ValueError):
            if gid not in boxes:results["upstream_retry"]+=1
            continue
        finally:
            if fetch is get_box:
                time.sleep(RATE_DELAY)
        box=official_box(raw,cid,g,slugs,gender)
        if box and (gid not in boxes or full_players(box)):
            boxes[gid]=box
        if gid in boxes:
            if not full_players(boxes[gid]):
                failures[gid]={"signature":signature,"checked":today.isoformat(),"reason":"player_box_incomplete"}
        else:
            reason="source_not_found" if not_found else "box_not_reconciled"
            failures[gid]={"signature":signature,"checked":today.isoformat(),"reason":reason}
            results[reason]+=1
    coverage={"through":today.isoformat(),"verified_finals":len(finals),"published_boxes":len(boxes),
              "complete_player_boxes":sum(full_players(x) for x in boxes.values()),
              "unavailable":dict(results)}
    return coverage,archive_fit(payload,finals,boxes,today.isoformat()),boxes,failures


def collect_conference_evidence(payload,crosswalk):
    try:
        from scripts.d2_conference_boxscore_sources import HOSTS,discover
    except ModuleNotFoundError:
        from d2_conference_boxscore_sources import HOSTS,discover
    if not payload.get("boxscore_attempts"):
        return {}
    gender=payload["gender"]
    sport="mbball" if gender=="men" else "wbball"
    wanted=[g for g in payload["games"] if g["id"] in payload["boxscore_attempts"] or not contest_id(g) and g.get("status")=="final"]
    evidence={}
    for host in HOSTS.values():
        url=f"https://{host}/stats.aspx?path={sport}&year=2026"
        try:
            req=Request(url,headers={"User-Agent":"Mozilla/5.0"})
            with urlopen(req,timeout=7) as response:
                if urlsplit(response.geturl()).hostname!=host:
                    continue
                html=response.read(2_500_000).decode("utf-8",errors="replace")
            evidence.update(discover(html,url,wanted,payload["teams"],crosswalk.get(gender,{}),gender))
        except (OSError,ValueError):
            continue
    return evidence


def publish_boxscores(path,crosswalk,now,*,budget,duration,fetch=get_box,conference_fallback=False):
    payload=json.loads(path.read_text())
    gender=payload["gender"]
    if gender not in SPORT:
        raise ValueError("Invalid DII gender")
    folder=path.parent/"d2-boxscores"/gender
    old=read_archive(folder,gender)
    source_path=path.parent/f"d2-boxscore-sources-{SEASON}.json"
    sources=json.loads(source_path.read_text()) if source_path.exists() else {}
    if sources and sources.get("season")!=SEASON:
        raise ValueError("Wrong season for school box score evidence")
    coverage,ratings,boxes,failures=collect(payload,crosswalk,old,now.date(),fetch=fetch,budget=budget,duration=duration,
                                            school_sources=sources.get(gender,{}),
                                            ncaa_overrides=sources.get("ncaa_identity_overrides",{}).get(gender,{}),
                                            conference_sources=collect_conference_evidence(payload,crosswalk) if conference_fallback else {})
    by_date=defaultdict(dict)
    for gid,box in sorted(boxes.items()):
        by_date[box["date"]][gid]=box
    for day,games in sorted(by_date.items()):
        write_json(folder/(day+".json"),{"schema":SCHEMA,"division":"II","gender":gender,"season":SEASON,"date":day,"games":games})
    for path_day in folder.glob("*.json"):
        if DAY.fullmatch(path_day.stem) and path_day.stem not in by_date:
            path_day.unlink()
    payload["boxscore_coverage"]=coverage
    payload["boxscore_attempts"]=failures
    payload["retro_efficiency"]=ratings
    write_json(path,payload)
    return coverage,ratings


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data",type=Path,default=Path(__file__).resolve().parents[1]/"data")
    parser.add_argument("--raw-cache",type=Path,help="Replay locally acquired raw NCAA responses without network requests")
    parser.add_argument("--budget",type=int,default=100)
    parser.add_argument("--conference-fallback",action="store_true")
    parser.add_argument("--duration",type=int,default=155)
    args=parser.parse_args()
    crosswalk=json.loads((args.data/"d2-ncaa-identity-aliases-2026-27.json").read_text())
    def cached(cid):
        return json.loads((args.raw_cache/(cid+".json")).read_text())
    for gender in SPORT:
        coverage,ratings=publish_boxscores(args.data/f"d2-{gender}-{SEASON}.json",crosswalk,
            dt.datetime.now(ZoneInfo("America/New_York")),budget=args.budget,duration=args.duration,
            fetch=cached if args.raw_cache else get_box,
            conference_fallback=args.conference_fallback and args.raw_cache is None)
        print(gender,json.dumps(coverage),ratings["rated_teams"],"rated teams; national ranks:",ratings["national_ranks"])


if __name__=="__main__":
    main()
