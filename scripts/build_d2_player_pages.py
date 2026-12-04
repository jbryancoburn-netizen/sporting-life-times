"""Publish DII player profiles from verified box shards and official rosters."""
import argparse
import hashlib
import json
import re
import unicodedata
from pathlib import Path
from urllib.parse import urlsplit

try:
    from scripts.d2_verified_boxscores import SEASON, SPORT, archive_matches, contest_id, read_archive, write_json
except ModuleNotFoundError:
    from d2_verified_boxscores import SEASON, SPORT, archive_matches, contest_id, read_archive, write_json

SCHEMA=1
COUNTS=("points","fga","fgm","tpa","tpm","fta","ftm","orb","reb","ast","to","stl","blk","pf")
SAFE=re.compile(r"[a-z0-9][a-z0-9-]{0,100}\Z")


def identity(name):
    # Keep spelling, punctuation and accents, but normalize spacing and Unicode
    # composition. Do not link or merge merely similar names.
    return " ".join(unicodedata.normalize("NFC",name).split()).casefold()


def player_id(name):
    key=identity(name)
    label=re.sub("[^a-z0-9]+","-",unicodedata.normalize("NFKD",key).encode("ascii","ignore").decode()).strip("-")
    return (label[:55].rstrip("-") or "player")+"-"+hashlib.sha256(key.encode()).hexdigest()[:12]


def valid_name(name):
    return isinstance(name,str) and 1<=len(name.strip())<=150 and not re.search(r"[\x00-\x1f<>]",name)


def https(value):
    if not isinstance(value,str) or len(value)>2000 or re.search(r"[\s<>]",value):
        return None
    parsed=urlsplit(value)
    return value if (parsed.scheme=="https" and parsed.hostname and not parsed.username and not parsed.password) else None


def stat_number(value):
    return value if type(value) is int and 0<=value<=200 else None


def minute_seconds(value):
    if not isinstance(value,str):
        return None
    if re.fullmatch(r"\d{1,2}:[0-5]\d",value):
        m,s=map(int,value.split(":"))
        return 60*m+s
    if re.fullmatch(r"\d{1,2}(?:\.\d{1,2})?",value):
        return round(float(value)*60)
    return None


def public_metadata(row):
    output={}
    for key in ("position","class_year","height","hometown","previous_school","jersey"):
        v=row.get(key)
        if isinstance(v,str) and 0<len(v.strip())<=100 and not re.search(r"[\x00-\x1f<>]",v):
            output[key]=v.strip()
    for key in ("photo_source_url","roster_url","player_source_url"):
        if v:=https(row.get(key)):
            output[key]=v
    if ("photo_source_url" in output or "player_source_url" in output) and (photo:=https(row.get("photo_url"))):
        output["photo_url"]=photo
    return output


def source_rows(rosters,team_id):
    out={}
    ambiguous=set()
    for row in rosters.get(team_id,[]):
        if not isinstance(row,dict) or not valid_name(row.get("name")):
            continue
        k=identity(row["name"])
        if k in out:
            ambiguous.add(k)
        else:
            out[k]=row
    for k in ambiguous:
        del out[k]
    return out,ambiguous


def metrics(logs):
    totals={}
    averages={}
    stat_games={}
    for key in (*COUNTS,"minutes_seconds","retro_offense_impact","retro_defense_impact","retro_impact"):
        values=[line[key] for line in logs if key in line]
        if values:
            totals[key]=round(sum(values),2)
            averages[key]=round(sum(values)/len(values),2)
            stat_games[key]=len(values)
    shooting={}
    for made,attempted,name in (("fgm","fga","fg_pct"),("tpm","tpa","tp_pct"),("ftm","fta","ft_pct")):
        rows=[line for line in logs if made in line and attempted in line and line[made]<=line[attempted]]
        attempts=sum(line[attempted] for line in rows)
        if attempts:
            shooting[name]=round(100*sum(line[made] for line in rows)/attempts,1)
    return totals,averages,stat_games,shooting


def game_impact(stats):
    """DI RETRO efficiency split, using only complete verified inputs."""
    result={}
    if all(k in stats for k in ("points","fga","fta","orb","ast","to")):
        result["retro_offense_impact"]=round(stats["points"]-.85*stats["fga"]-.374*stats["fta"]+
            1.05*stats["orb"]+1.25*stats["ast"]-1.65*stats["to"],2)
    if all(k in stats for k in ("reb","orb","stl","blk")) and stats["orb"]<=stats["reb"]:
        result["retro_defense_impact"]=round(.35*(stats["reb"]-stats["orb"])+1.65*stats["stl"]+.9*stats["blk"],2)
    if len(result)==2:
        result["retro_impact"]=round(sum(result.values()),2)
    return result


def collect(payload,archive,evidence):
    gender=payload.get("gender")
    if (payload.get("season"),payload.get("division"))!=(SEASON,"II") or gender not in SPORT or evidence.get("season")!=SEASON:
        raise ValueError("Mismatched DII player data")
    teams={t["id"]:t for t in payload["teams"] if isinstance(t.get("id"),str) and SAFE.fullmatch(t["id"])
           and not t.get("not_eligible_for_dii_elo")}
    names={t["id"]:t.get("name",t["id"]) for t in payload["teams"]}
    players={id_:{} for id_ in teams}
    ambiguous={}
    for team_id in teams:
        approved,dup=source_rows(evidence.get(gender,{}),team_id)
        ambiguous[team_id]=dup
        for key,row in approved.items():
            players[team_id][key]={"id":player_id(row["name"]),"name":row["name"].strip(),"roster_verified":True,
                                   **public_metadata(row),"game_log":[]}

    complete_sides=0
    verified_team_boxes=0
    ledger=[g for g in payload["games"] if g.get("status")=="final" and g.get("verified") is True]
    for g in ledger:
        gid=g["id"]
        box=archive.get(gid)
        if not archive_matches(box,g,contest_id(g)):
            continue
        verified_team_boxes+=1
        for side,other in (("away","home"),("home","away")):
            team_id=g[side]
            if team_id not in teams:
                continue
            rows=box.get(side+"_players")
            if (not isinstance(rows,list) or not rows or any(not isinstance(row,dict) or not valid_name(row.get("name"))
                    or stat_number(row.get("points")) is None for row in rows)
                    or sum(row["points"] for row in rows)!=g[side+"_score"]):
                continue
            keys=[identity(row["name"]) for row in rows]
            for k in set(keys):
                if keys.count(k)>1:
                    ambiguous[team_id].add(k)
            complete_sides+=1
            for key,row in zip(keys,rows):
                if key in ambiguous[team_id]:
                    continue
                card=players[team_id].setdefault(key,{"id":player_id(row["name"]),"name":row["name"].strip(),
                                                      "roster_verified":False,"game_log":[]})
                if any(x["id"]==gid for x in card["game_log"]):
                    continue
                stats={k:v for k in COUNTS if (v:=stat_number(row.get(k))) is not None}
                line={"id":gid,"date":g["date"],"opponent":g[other],"opponent_name":names.get(g[other],g[other]),
                      "site":"Neutral" if g.get("neutral") else side.title(),
                      "team_score":g[side+"_score"],"opponent_score":g[other+"_score"],
                      **stats,**game_impact(stats)}
                if raw_minutes:=row.get("minutes"):
                    if (m:=minute_seconds(raw_minutes)) is not None:
                        line.update(minutes=raw_minutes,minutes_seconds=m)
                if source:=https(box.get("official_url")):
                    line["box_source_url"]=source
                card["game_log"].append(line)

    base={"schema":SCHEMA,"season":SEASON,"division":"II","gender":gender}
    roster_count=0
    photo_count=0
    tracked_players=0
    shards={}
    directory=[]
    for team_id in teams:
        published=[]
        for key,card in players[team_id].items():
            if key in ambiguous[team_id]:
                continue
            logs=sorted(card["game_log"],key=lambda line:(line["date"],line["id"]),reverse=True)
            totals,avg,stat_games,shooting=metrics(logs)
            enriched={**card,"team_id":team_id,"team_name":names[team_id],"games":len(logs),"game_log":logs,
                      "totals":totals,"averages":avg,"stat_games":stat_games,"shooting":shooting}
            published.append(enriched)
            roster_count+=int(card["roster_verified"])
            photo_count+=bool(card.get("photo_url"))
            tracked_players+=bool(logs)
            directory.append({k:v for k,v in enriched.items() if k not in ("game_log","stat_games","totals","averages","shooting")})
        if published:
            shards[team_id]={**base,"team_id":team_id,"team_name":names[team_id],
                             "players":sorted(published,key=lambda player:(-player["games"],player["name"].casefold(),player["id"]))}
    coverage={"players":len(directory),"players_with_logs":tracked_players,"official_roster_players":roster_count,
              "players_with_photos":photo_count,"teams_with_profiles":len(shards),"teams_in_edition":len(teams),
              "team_boxes":verified_team_boxes,"complete_player_sides":complete_sides,"verified_finals":len(ledger),
              "ambiguous_names_withheld":sum(len(keys) for keys in ambiguous.values())}
    return {**base,"coverage":coverage,"as_of":payload.get("as_of"),
            "players":sorted(directory,key=lambda p:(p["name"].casefold(),p["team_id"]))},shards


def build(data,gender):
    payload=json.loads((data/f"d2-{gender}-{SEASON}.json").read_text())
    photos=data/f"d2-player-photo-evidence-{SEASON}.json"
    evidence=json.loads(photos.read_text()) if photos.exists() else {"season":SEASON}
    archive=read_archive(data/"d2-boxscores"/gender,gender)
    index,shards=collect(payload,archive,evidence)
    folder=data/"d2-players"/gender
    write_json(folder/"index.json",index)
    for key,body in shards.items():
        write_json(folder/"teams"/(key+".json"),body)
    for path in (folder/"teams").glob("*.json"):
        if SAFE.fullmatch(path.stem) and path.stem not in shards:
            path.unlink()
    return index["coverage"]


def main():
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--data",type=Path,default=Path(__file__).resolve().parents[1]/"data")
    ap.add_argument("--gender",choices=tuple(SPORT))
    args=ap.parse_args()
    for gender in (args.gender,) if args.gender else SPORT:
        print(gender,json.dumps(build(args.data,gender)))


if __name__=="__main__":
    main()
