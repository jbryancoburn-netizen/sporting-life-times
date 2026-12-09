"""Verified university location and season home court; never a game site fallback."""
from urllib.parse import urlsplit

def source_url(url):
    if not isinstance(url,str):
        return False
    u=urlsplit(url)
    return u.scheme=="https" and bool(u.hostname) and not u.username


def apply_team_venues(teams,evidence,gender):
    counts={"locations":0,"season_home_venues":0}
    if evidence.get("season")!="2026-27":
        return counts
    for ident,row in evidence.get(gender,{}).items():
        school=teams.get(ident)
        if not school or school.get("name")!=row.get("name") or school.get("d2_confirmed") is not True:
            continue
        v=row.get("location",{})
        if v.get("city") and v.get("state") and source_url(v.get("source_url")):
            school["team_location"]={k:v[k] for k in ("city","state","source_url")}
            counts["locations"]+=1
        def valid(arena):
            return (all(arena.get(k) for k in ("venue","city","state"))
                    and arena.get("source_urls") and all(map(source_url,arena["source_urls"])))
        arenas=[{k:a[k] for k in ("venue","city","state","source_urls")}
                for a in row.get("home_arenas",[]) if valid(a)]
        if arenas:
            school["season_home_venues"]=arenas
            school.pop("season_home_venue",None)
            counts["season_home_venues"]+=1
            continue
        arena=row.get("home_arena",{})
        urls=arena.get("source_urls",[])
        if all(arena.get(k) for k in ("venue","city","state")) and urls and all(map(source_url,urls)):
            school["season_home_venue"]={k:arena[k] for k in ("venue","city","state","source_urls")}
            counts["season_home_venues"]+=1
    return counts
