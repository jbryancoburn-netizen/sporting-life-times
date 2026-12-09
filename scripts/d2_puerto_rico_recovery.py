"""Restore 2026–27 NCAA DII men's Puerto Rico independents and exact games."""
from datetime import date
from urllib.parse import urlsplit

IDS = {"pr-bayamon":"2239","pr-mayaguez":"2245","pr-rio-piedras":"2247"}


def load_teams(teams, evidence, gender):
    if gender != "men" or evidence.get("season") != "2026-27":
        return 0
    for row in evidence.get("teams", []):
        ident = row["id"]
        if ident not in IDS or IDS[ident] != row.get("ncaa_identity_id"):
            continue
        known = [t for key,t in teams.items() if key != ident and t.get("slug") == ident]
        if known:
            continue
        teams[ident] = {**teams.get(ident,{}),**row,"slug":ident,"conference":"Independent",
                        "d2_confirmed":True,"logo_source":"NCAA schools index",
                        "ncaa_identity_source":"https://www.ncaa.com/json/schools"}
    return sum(k in teams for k in IDS)


def apply_games(teams, games, evidence, gender, today):
    if gender != "men" or evidence.get("season") != "2026-27":
        return 0
    added = 0
    for g in evidence.get("games", []):
        away,home=g["away"],g["home"]
        ident=g["id"]
        if (sum(x in IDS for x in (away,home))!=1 or not all(teams.get(x,{}).get("d2_confirmed") is True
                and not teams[x].get("not_eligible_for_dii_elo") for x in (away,home))
                or not all(urlsplit(g.get(k,"")).scheme=="https" for k in ("source_url","school_source_url"))):
            continue
        matches=[x for x in games.values() if x["date"]==g["date"]
                 and {x["away"],x["home"]}=={away,home}]
        if len(matches)>1 or (ident in games and (not matches or games[ident] is not matches[0])):
            continue
        old=matches[0] if matches else None
        if g["status"]=="final":
            if g["date"]>today.isoformat() or not all(type(g.get(x)) is int and g[x]>=0 for x in ("away_score","home_score")) or g["away_score"]==g["home_score"]:
                continue
            if old and old.get("status")=="final" and (
                    old["away"]!=away or old["home"]!=home or
                    any(old[k]!=g[k] for k in ("away_score","home_score"))):
                continue
        elif g["status"]!="scheduled" or date.fromisoformat(g["date"])<today or old and old.get("status") in ("final","live"):
            continue
        if old and (old["away"]!=away or old["home"]!=home or old.get("ncaa_id") not in (ident,None)):
            continue
        payload={**g,"elo_eligible":True,"conference_game":False,"verified":True}
        if ident.isdigit():
            payload["ncaa_id"]=ident
        if old:
            original_id=old["id"]
            old.update({k:v for k,v in payload.items() if v not in ("",None) or not old.get(k)})
            old["id"]=original_id
            if original_id!=ident:
                old["game_id_aliases"]=list(dict.fromkeys([*(old.get("game_id_aliases") or []),ident]))
        else:
            games[ident]=payload
            added+=1
    return added
