"""Separate DII men's and women's opponent-adjusted, possession-based ratings."""
import datetime as dt
import json
import re
import time
from collections import Counter
from urllib.error import HTTPError
from urllib.request import Request, urlopen

try:
    from scripts.build_cbb_retro_efficiency import fit, ranks
except ModuleNotFoundError:
    from build_cbb_retro_efficiency import fit, ranks

MIN_GAMES = 3
MIN_TEAM_SHARE = .65
NATIONAL_GAMES_SHARE = .75
NATIONAL_TEAMS_SHARE = .75
MODEL = "d2-box-efficiency-v1"
SPORT = {"men": "MBB", "women": "WBB"}
BOX_FIELDS = ("points", "fieldGoalsAttempted", "freeThrowsAttempted", "offensiveRebounds", "turnovers")


def integer(value):
    if type(value) is int and value >= 0:
        return value
    if isinstance(value, str) and re.fullmatch(r"[0-9]{1,3}", value):
        return int(value)
    raise ValueError("Incomplete team totals")


def contest_id(game):
    explicit = str(game.get("ncaa_id") or "")
    if re.fullmatch(r"[0-9]{6,10}", explicit):
        return explicit
    match = re.fullmatch(r"https://www\.ncaa\.com/game/([0-9]{6,10})/?", str(game.get("source_url")))
    return match[1] if match else None


def final_games(payload, teams, through):
    unique = {}
    for game in sorted(payload["games"], key=lambda g: str(g["id"])):
        a, h = game["away"], game["home"]
        if (game["status"] != "final" or game.get("verified") is not True
                or game.get("elo_eligible") is not True or game.get("exhibition")
                or re.search(r"disput|conflict|review|suspend|cancel", str(game.get("status_detail", "")), re.I)
                or not all(key in teams for key in (a,h)) or a == h
                or not all(type(game.get(key)) is int and game[key] > 0 for key in ("away_score", "home_score"))
                or game["away_score"] == game["home_score"] or game["date"] > through):
            continue
        key = (game["date"], *sorted((a, h)))
        prev = unique.get(key)
        if not prev or (contest_id(game) and not contest_id(prev)):
            unique[key] = game
    return list(unique.values())


def identity(team, alias):
    # A curated mapping takes precedence over old/fuzzy registry slugs.
    # The NCAA schools-index numeric IDs and contest participant IDs are
    # different namespaces. Match the exact school slug; join totals by the
    # contest's own teamId below.
    return str(alias.get("slug") or team.get("slug") or "")


def match(raw, cid, game, side_keys, gender):
    if (not isinstance(raw, dict) or str(raw.get("contestId")) != cid
            or raw.get("sportCode") != SPORT[gender] or str(raw.get("division")) != "2"
            or raw.get("status") != "F"):
        return None
    listed, boxes = raw.get("teams"), raw.get("teamBoxscore")
    if not isinstance(listed,list) or not isinstance(boxes,list) or len(listed)!=2 or len(boxes)!=2:
        return None
    if not all(isinstance(row,dict) and row.get("teamId") is not None for row in listed+boxes):
        return None
    if len({str(row["teamId"]) for row in listed}) != 2 or len({str(row["teamId"]) for row in boxes}) != 2:
        return None
    rates = []
    seen = set()
    for index, slug in enumerate(side_keys):
        side = "away" if index == 0 else "home"
        hits = [row for row in listed if slug and row.get("seoname") == slug]
        if len(hits) != 1:
            return None
        team = hits[0]
        if not game.get("neutral") and team.get("isHome") is not bool(index):
            return None
        key = str(team["teamId"])
        if key in seen:
            return None
        seen.add(key)
        totals = next((b.get("teamStats") for b in boxes if str(b.get("teamId")) == key), None)
        if not isinstance(totals, dict):
            return None
        try:
            points, fga, fta, oreb, tov = map(lambda k: integer(totals.get(k)), BOX_FIELDS)
            fgm, ftm, threes = map(lambda k: integer(totals.get(k)), ("fieldGoalsMade", "freeThrowsMade", "threePointsMade"))
        except ValueError:
            return None
        if (points != game[side+"_score"] or 2*fgm+ftm+threes != points
                or not 0 <= threes <= fgm <= fga <= 180 or not 0 <= ftm <= fta <= 100
                or not 0 <= oreb <= fga or not 0 <= tov <= 65):
            return None
        rates.append(fga + .475*fta - oreb + tov)
    p = sum(rates)/2
    return round(p, 3) if 35 <= p <= 150 and abs(rates[0]-rates[1]) <= 15 else None


def get_box(cid):
    # NCAA mirror exposes the NCAA contest box; program, scoreboard and
    # team-total consistency are independently checked before any use.
    req = Request("https://ncaa-api.henrygd.me/game/"+cid+"/boxscore",
                  headers={"User-Agent":"SportingLifeTimes/1.0 (+https://github.com/jbryancoburn-netizen/sporting-life-times)"})
    with urlopen(req, timeout=5) as response:
        return json.load(response)


def enrich(payload, crosswalk, now, budget, fetch=get_box):
    gender = payload["gender"]
    if payload.get("division") != "II" or gender not in SPORT or payload.get("season") != crosswalk.get("season"):
        raise ValueError("Mismatched DII ledger")
    teams = {t["id"]:t for t in payload["teams"] if not t.get("not_eligible_for_dii_elo")}
    cutoff = now.date().isoformat()
    finals = final_games(payload,teams,cutoff)
    finals.sort(key=lambda g:(g["date"],str(g["id"])),reverse=True)
    id_counts = Counter(contest_id(g) for g in finals)
    slugs = {t:identity(team,crosswalk.get(gender,{}).get(t,{})) for t,team in teams.items()}
    slug_counts = Counter(slugs.values())
    deadline = time.monotonic()+135
    old = payload.get("efficiency_box_cache") or {}
    cache = {}
    attempts = 0
    observations = []
    counted = Counter()
    known = Counter()
    for g in finals:
        a,h = g["away"],g["home"]
        known.update((a,h))
        cid = contest_id(g)
        if cid is None or id_counts[cid]>1:
            continue
        side_keys = [slugs[a],slugs[h]]
        if any(not key or slug_counts[key]!=1 for key in side_keys):
            continue
        sig = [MODEL,cid,g["date"],a,h,g["away_score"],g["home_score"],bool(g.get("neutral")),
               side_keys]
        gid = str(g["id"])
        saved = old.get(gid)
        saved = saved if isinstance(saved,dict) and saved.get("signature")==sig else None
        if saved and not (type(saved.get("possessions")) in (int,float) and 35 <= saved["possessions"] <= 150):
            try:
                retry_due = dt.date.fromisoformat(saved["checked"]) + dt.timedelta(days=5) <= now.date()
            except (ValueError,TypeError,KeyError):
                retry_due = True
        else:
            retry_due = saved is None
        if retry_due and attempts < budget and time.monotonic()<deadline:
            attempts += 1
            try:
                p = match(fetch(cid),cid,g,side_keys,gender)
            except HTTPError as e:
                if e.code in (429,403) or e.code >=500:
                    # Yield the rest of this batch on a rate limit or upstream issue.
                    budget = attempts
                    p = None
                else:
                    p = None
            except (OSError,ValueError):
                p = None
            saved = {"signature":sig,"possessions":p,"checked":cutoff}
            if fetch is get_box:
                time.sleep(.4)
        if not saved:
            continue
        cache[gid] = saved
        p = saved["possessions"]
        if type(p) not in (int,float) or not 35 <= p <= 150:
            continue
        # Estimate the venue coefficient only when home court is documented.
        site = int(g.get("neutral") is False and bool(g.get("venue_source_url")))
        counted.update((a,h))
        observations.append((h,a,g["home_score"],g["away_score"],p,site))
    offense, defense, mean, edge = fit(teams,observations)
    adequate = [t for t in teams if counted[t]>=MIN_GAMES and counted[t]>=MIN_TEAM_SHARE*known[t]]
    active = sum(n>=MIN_GAMES for n in known.values())
    national = (bool(finals) and active>=30 and len(observations)>=NATIONAL_GAMES_SHARE*len(finals)
                and len(adequate)>=NATIONAL_TEAMS_SHARE*active)
    rows = []
    if mean is not None:
        for t in adequate:
            rows.append({"team_id":t,"games":counted[t],"verified_finals":known[t],
                         "adj_o":round(mean+offense[t],2),"adj_d":round(mean+defense[t],2)})
    if national:
        ranks(rows,"adj_o","offense_rank",True,MIN_GAMES)
        ranks(rows,"adj_d","defense_rank",False,MIN_GAMES)
    summary = {"version":MODEL,"through":cutoff,"verified_boxes":len(observations),
               "verified_finals":len(finals),"active_teams":active,"rated_teams":len(rows),
               "national_ranks":national,"min_games":MIN_GAMES,"teams":rows,
               "estimated_venue_effect":round(edge,2),"league_rate":round(mean,2) if mean is not None else None}
    return summary, cache


def update_file(path, crosswalk, now, budget):
    payload = json.loads(path.read_text())
    efficiency, cache = enrich(payload,crosswalk,now,budget)
    if payload.get("retro_efficiency") == efficiency and payload.get("efficiency_box_cache") == cache:
        return efficiency
    payload["retro_efficiency"] = efficiency
    payload["efficiency_box_cache"] = cache
    tmp = path.with_suffix(".efficiency.tmp")
    tmp.write_text(json.dumps(payload,ensure_ascii=False,separators=(",",":"))+"\n")
    tmp.replace(path)
    return efficiency
