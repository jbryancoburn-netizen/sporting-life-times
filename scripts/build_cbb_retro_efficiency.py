"""Current-season opponent-adjusted efficiency and player Impact splits.
Uses only matched, complete D-I player box scores; never modifies Elo.
"""
import json
from pathlib import Path
from collections import defaultdict
from math import isfinite

ROOT = Path(__file__).resolve().parents[1] / "data"
SEASON = "2026-27"

def load(name):
    return json.loads((ROOT / name).read_text())

def possession(rows):
    return sum(r[9] + .475*r[10] - r[3] + r[8] for r in rows)

def impact(r):
    return (r[2] - .85*r[9] - .374*r[10] + 1.05*r[3] + 1.25*r[5] - 1.65*r[8],
            .35*r[4] + 1.65*r[6] + .90*r[7])

def ranks(rows, field, target, reverse, minimum=3):
    valid = sorted((r for r in rows if r["games"] >= minimum), key=lambda r: (-1 if reverse else 1)*r[field])
    last = None
    rank = None
    for i, r in enumerate(valid, 1):
        if r[field] != last:
            rank = i
        r[target] = rank
        last = r[field]

def fit(teams, games):
    # Additive ridge model: efficiency = league mean + offense + opponent defensive allowance + venue.
    obs = []
    for h,a,hs,aw,p,site in games:
        obs += [(h,a,100*hs/p,p,site),(a,h,100*aw/p,p,-site)]
    if not obs:
        return {}, {}, None, 0
    mu = sum(y*w for _,_,y,w,_ in obs)/sum(w for _,_,_,w,_ in obs)
    off = dict.fromkeys(teams, 0.0)
    de = off.copy()
    edge = 0.0
    by_o, by_d = defaultdict(list), defaultdict(list)
    for h,a,y,w,s in obs:
        by_o[h].append((a,y,w,s))
        by_d[a].append((h,y,w,s))
    prior = 3*sum(g[4] for g in games)/len(games)
    for _ in range(120):
        for t in teams:
            rows = by_o[t]
            off[t] = sum(w*(y-mu-de[a]-edge*s) for a,y,w,s in rows)/(prior+sum(r[2] for r in rows))
        for t in teams:
            rows = by_d[t]
            de[t] = sum(w*(y-mu-off[h]-edge*s) for h,y,w,s in rows)/(prior+sum(r[2] for r in rows))
        edge = sum(w*s*(y-mu-off[h]-de[a]) for h,a,y,w,s in obs)/(10*prior+sum(w*s*s for _,_,_,w,s in obs))
    return off,de,mu,edge

def build(gender):
    prefix = "ncaam" if gender == "men" else "ncaaw"
    ledger = load(f"{prefix}-{SEASON}-retro-primary.json")
    boxes = load(f"cbb-game-impact-{gender}.json")
    if boxes["season"] != SEASON or boxes["gender"] != gender or ledger["season"] != SEASON:
        raise ValueError("Wrong edition")
    teams = {str(t["team_id"]):t for t in ledger["rankings"]}
    espn = {str(k):str(v[0]) for k,v in boxes["teams"].items()}
    events = {str(g["id"]).removeprefix("espn:"):g for g in ledger["events"]}
    games, team_games, players = [], defaultdict(list), {}
    seen = set()
    for key,b in boxes["games"].items():
        g = events.get(key)
        if not g:
            continue
        h,a = str(g["home_id"]),str(g["away_id"])
        hs,aw = g["home_score"],g["away_score"]
        sig = b["signature"]
        if (espn.get(str(sig[0])),espn.get(str(sig[1])),sig[2],sig[3]) != (h,a,hs,aw):
            continue
        fixture = (g["date"],*sorted((h,a)))
        if fixture in seen or h not in teams or a not in teams:
            continue
        home,away = b["home"],b["away"]
        if not all(rows and all(len(r)==11 and all(isinstance(v,(int,float)) and isfinite(v) and v>=0 for v in r[2:]) for r in rows) for rows in (home,away)):
            continue
        if sum(r[2] for r in home)!=hs or sum(r[2] for r in away)!=aw:
            continue
        ph,pa = possession(home),possession(away)
        p = (ph+pa)/2
        if not 35<=p<=150 or abs(ph-pa)>15:
            continue
        seen.add(fixture)
        site = int(g.get("site_verified") is True and not g.get("neutral"))
        games.append((h,a,hs,aw,p,site))
        for t,rows,points,against in ((h,home,hs,aw),(a,away,aw,hs)):
            oi,di = map(sum,zip(*(impact(r) for r in rows)))
            team_games[t].append((p,points,against,oi,di))
            for r in rows:
                k=(t,str(r[0]))
                v=players.setdefault(k,{"player_id":k[1],"team_id":t,"name":r[1],"games":0,"offensive_impact":0,"defensive_impact":0})
                o,d=impact(r)
                v["games"]+=1
                v["offensive_impact"]+=o
                v["defensive_impact"]+=d
    off,de,mu,edge=fit(teams,games)
    rows=[]
    for t,info in teams.items():
        gg=team_games[t]
        n=len(gg)
        p=sum(x[0] for x in gg)
        row={"team_id":t,"team":info["team"],"conference":info.get("conference",""),"elo":info["elo"],"overall_rank":info.get("rank"),"games":n,"verified_finals":info.get("games_played",0),"offense_rank":None,"defense_rank":None,"conference_offense_rank":None,"conference_defense_rank":None,"adj_o":None,"adj_d":None,"adj_em":None,"possessions_per_game":None,"player_offense":None,"player_defense":None}
        if n:
            row.update(adj_o=round(mu+off[t],2),adj_d=round(mu+de[t],2),adj_em=round(off[t]-de[t],2),possessions_per_game=round(p/n,2),player_offense=round(100*sum(x[3] for x in gg)/p,2),player_defense=round(100*sum(x[4] for x in gg)/p,2))
        rows.append(row)
    ranks(rows,"adj_o","offense_rank",True)
    ranks(rows,"adj_d","defense_rank",False)
    for conf in {r["conference"] for r in rows if r["conference"]}:
        subset=[r for r in rows if r["conference"]==conf]
        ranks(subset,"adj_o","conference_offense_rank",True)
        ranks(subset,"adj_d","conference_defense_rank",False)
    pp=list(players.values())
    for r in pp:
        for field in ("offensive_impact","defensive_impact"):
            r[field]=round(r[field]/r["games"],3)
    ranks(pp,"offensive_impact","offense_rank",True)
    ranks(pp,"defensive_impact","defense_rank",True)
    out={"season":SEASON,"gender":gender,"as_of":ledger.get("as_of"),"games":len(games),"expected":len(ledger["events"]),"boxscore_expected":boxes.get("expected"),"league_efficiency":round(mu,3) if mu is not None else None,"venue_effect":round(edge,3),"minimum_games":3,"teams":rows,"players":pp,"espn_to_team":espn,"method":"Player-summed estimated possessions; opponent and venue adjusted ridge efficiency, three-game prior. Player Impact splits are descriptive, not separately added to team efficiency. Team rebounds/turnovers and overtime duration unavailable in this feed."}
    (ROOT/f"cbb-retro-efficiency-{gender}.json").write_text(json.dumps(out,ensure_ascii=False,separators=(",",":"))+"\n")
    print(gender,len(games),"/",len(ledger["events"]),"games",len(pp),"players")

if __name__=="__main__":
    for gender in ("men","women"):
        build(gender)
