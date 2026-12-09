"""Normalize exact date, school and score-checked official Sidearm DII boxes."""
from datetime import date, datetime, time
from urllib.parse import urlsplit
from zoneinfo import ZoneInfo
import re
import unicodedata


def normal(value):
    value="".join(c for c in unicodedata.normalize("NFKD",value) if not unicodedata.combining(c)).casefold()
    return re.sub(r"[^a-z0-9]+"," ",value).strip()


def number(value):
    if not re.fullmatch(r"\d{1,3}",value.strip()):
        raise ValueError("Invalid count")
    return int(value)


def pair(value):
    a,b=re.split(r"[–-]",value,maxsplit=1)
    return number(a),number(b)


def read_stats(cells):
    vals={c.get("data-label","").strip().upper():c.get_text(" ",strip=True)
          for c in cells if c.has_attr("data-label")}
    fgm,fga=pair(vals["FG"])
    tpm,tpa=pair(vals["3PT"])
    ftm,fta=pair(vals["FT"])
    orb,drb=pair(vals["ORB-DRB"])
    out=dict(fgm=fgm,fga=fga,tpm=tpm,tpa=tpa,ftm=ftm,fta=fta,orb=orb)
    for key,field in {"reb":"REB","ast":"A","to":"TO","stl":"STL","blk":"BLK","pf":"PF","points":"PTS"}.items():
        out[key]=number(vals[field])
    if not (tpm<=tpa<=fga and tpm<=fgm<=fga and ftm<=fta
            and orb+drb==out["reb"] and 2*fgm+tpm+ftm==out["points"]):
        raise ValueError("Invalid shooting/rebounding totals")
    minutes=vals.get("MIN","")
    return out,minutes if re.fullmatch(r"\d{1,3}(?::[0-5]\d)?",minutes) else None


def read_side(table,score):
    totals=None
    players=[]
    incomplete=False
    body=table.find("tbody")
    if body is None:
        raise ValueError("No player table")
    footer=table.find("tfoot",recursive=False)
    for row in body.find_all("tr",recursive=False)+(footer.find_all("tr",recursive=False) if footer else []):
        cells=row.find_all(["th","td"],recursive=False)
        if len(cells)<3:continue
        jersey=cells[0].get_text(" ",strip=True)
        for hidden in cells[1].select(".mobile-jersey-number"):
            hidden.decompose()
        a=cells[1].select_one("a.boxscore_player_link")
        name=(a or cells[1]).get_text(" ",strip=True)
        label=normal(name)
        if label=="totals":
            if totals is not None:raise ValueError("Duplicate totals")
            totals,_=read_stats(cells)
            continue
        if label in ("team","team totals") or jersey.upper()=="TM":
            continue
        if not name or not re.fullmatch(r"\d{1,3}",jersey) or not cells[-1].has_attr("data-label"):
            continue
        try:
            stats,minutes=read_stats(cells)
        except (KeyError,ValueError):
            incomplete=True
            continue
        if "," in name:
            last,first=name.split(",",1)
            name=f"{first.strip()} {last.strip()}"
        players.append(dict(stats,name=name,**({"minutes":minutes} if minutes is not None else {})))
    if totals is None or totals["points"]!=score:
        raise ValueError("Totals disagree with ledger")
    return totals,players if not incomplete and sum(p["points"] for p in players)==score else []


def reviewed_shooting(soup, game, source):
    """Require exact game identity and a reconciled scoring log for a reviewed totals correction."""
    review=source["reviewed_shooting"]
    fields=("id","date","away","home","away_score","home_score")
    if (any(game[k]!=review[k] for k in fields) or review["side"] not in ("away","home")
            or urlsplit(review["corroborating_scorebook"]).scheme!="https"
            or not urlsplit(review["corroborating_scorebook"]).hostname):
        raise ValueError("Wrong fixture or missing corroborating scorebook")
    sides=("away","home")
    totals={k:dict(points=0,fgm=0,fga=0,tpm=0,tpa=0,ftm=0,fta=0) for k in sides}
    tables=soup.select("#play-by-play table.play-by-play")
    if len(tables)<2:
        raise ValueError("Missing play-by-play periods")
    for table in tables:
        scores_before=tuple(totals[k]["points"] for k in sides)
        for row in table.select("tbody > tr"):
            cells=row.find_all(["th","td"],recursive=False)
            if len(cells)!=9:
                raise ValueError("Unexpected play-by-play row")
            _,away,away_score,_,home_score,home,_,_,_=[c.get_text(" ",strip=True) for c in cells]
            for side,play in zip(sides,(away,home)):
                shot=re.match(r"^(GOOD|MISS) (FT|3PTR|JUMPER|LAYUP|DUNK|TIPIN) by ",play)
                if not shot:
                    if play.startswith(("GOOD ","MISS ")):
                        raise ValueError("Unknown play-by-play shooting event")
                    continue
                good,kind=shot[1]=="GOOD",shot[2]
                if kind=="FT":
                    totals[side]["fta"]+=1
                    totals[side]["ftm"]+=good
                else:
                    totals[side]["fga"]+=1
                    totals[side]["fgm"]+=good
                    totals[side]["tpa"]+=kind=="3PTR"
                    totals[side]["tpm"]+=good and kind=="3PTR"
                totals[side]["points"]+=good*(1 if kind=="FT" else 3 if kind=="3PTR" else 2)
                if good:
                    ticks=[re.match(r"^(\d+)(?:\s|$)",v) for v in (away_score,home_score)]
                    if not all(ticks) or tuple(int(m[1]) for m in ticks)!=tuple(totals[k]["points"] for k in sides):
                        raise ValueError("Score progression disagrees with play-by-play")
        if scores_before==tuple(totals[k]["points"] for k in sides):
            raise ValueError("Empty play-by-play period")
    if any(totals[k]["points"]!=game[k+"_score"] for k in sides):
        raise ValueError("Missing scoring plays")
    side=review["side"]
    checked={field:totals[side][field] for field in ("fgm","fga","points")}
    if checked!=review["corrected"]:
        raise ValueError("Play-by-play disagrees with reviewed scorebook")
    return totals


def parse_school_boxscore(html,game,source,gender):
    from bs4 import BeautifulSoup
    try:
        soup=BeautifulSoup(html,"html.parser")
        title=soup.title.get_text(" ",strip=True) if soup.title else ""
        sport={"men":"Men's Basketball","women":"Women's Basketball"}[gender]
        alternate={"men":"Basketball (Men's)", "women":"Basketball (Women's)"}[gender]
        if not title.casefold().startswith((sport.casefold()+" ", alternate.casefold()+" ")) or "box score" not in title.casefold():
            return None
        stamp=re.search(r"\bon (\d{1,2})/(\d{1,2})/(\d{2}|\d{4})\s+-",title)
        if not stamp:return None
        month,day,year=map(int,stamp.groups())
        stated=date(year if year>=100 else 2000+year,month,day)
        if stated.isoformat()!=game["date"]:
            # Only an exact, reviewed Hawaiʻi fixture with a documented host
            # clock may cross into the next Eastern ledger date.
            if (source.get("source_timezone")!="Pacific/Honolulu" or source.get("local_date")!=stated.isoformat()
                    or source.get("ledger_date")!=game["date"] or urlsplit(source.get("time_source","")).scheme!="https"):
                return None
            tip=datetime.combine(stated,time.fromisoformat(source["local_tipoff"]),ZoneInfo("Pacific/Honolulu"))
            if tip.astimezone(ZoneInfo("America/New_York")).date().isoformat()!=game["date"]:
                return None
        wanted={side:normal(source[side+"_name"]) for side in ("away","home")}
        if not all(wanted.values()) or wanted["away"]==wanted["home"]:return None
        result={k:game[k] for k in ("id","date","away","home","away_score","home_score")}
        result.update(official_url=source["url"],source_type="school")
        review=source.get("reviewed_shooting")
        plays=reviewed_shooting(soup,game,source) if review is not None else None
        seen=set()
        # Sidearm can expose additional per-quarter or half player tables.
        # Their captions use the same team names but are not final totals.
        full_game = soup.find(id="box-score")
        scope = full_game if full_game is not None else soup
        for table in scope.select("table.overall-stats.full[sortable-table]"):
            caption=table.find("caption",recursive=False)
            label=re.fullmatch(r"(.+?)\s+(\d{1,3})",caption.get_text(" ",strip=True) if caption else "")
            if not label:continue
            side=next((k for k,v in wanted.items() if v==normal(label[1])),None)
            if not side or side in seen or int(label[2])!=game[side+"_score"]:return None
            score=game[side+"_score"]
            if plays is not None and side==review["side"]:
                # Preserve unchanged stats but check the exact original discrepancy.
                # The scoring log and scorebook establish shooting at team level only.
                previous=review["original"]
                stats,_=read_side(table,previous["points"])
                if any(stats[k]!=n for k,n in previous.items()) or any(
                        stats[k]!=plays[side][k] for k in ("tpm","tpa","ftm","fta")):
                    return None
                stats.update(review["corrected"])
                result[side+"_stats"],result[side+"_players"]=stats,[]
                result.update(
                    boxscore_support_url=review["corroborating_scorebook"],
                    boxscore_note="The official scoring log and period totals agree on the team figures. "
                                  "The player box omits one basket, and the scorer could not be confirmed.",
                )
            else:
                stats,players=read_side(table,score)
                if plays is not None and any(stats[k]!=n for k,n in plays[side].items()):
                    return None
                result[side+"_stats"],result[side+"_players"]=stats,players
            seen.add(side)
        return result if seen=={"away","home"} else None
    except (KeyError,TypeError,ValueError,AttributeError):
        return None


def parse_conference_boxscore(html,game,source,gender):
    """Conference page variant, with both identities already bound in the official index."""
    from bs4 import BeautifulSoup
    try:
        soup=BeautifulSoup(html,"html.parser")
        title=soup.title.get_text(" ",strip=True) if soup.title else ""
        sport={"men":"Men's Basketball","women":"Women's Basketball"}[gender]
        header=re.fullmatch(r"(.+?) vs\.? (.+?) - "+re.escape(sport)+r" - (\d{1,2})/(\d{1,2})/(\d{4}) - Box Score - .+",
                            title,re.I)
        if not header:return None
        a,b,mm,dd,yyyy=header.groups()
        if date(int(yyyy),int(mm),int(dd)).isoformat()!=game["date"]:return None
        aliases=source["side_aliases"]
        if {tuple(k for k,v in aliases.items() if normal(n) in v) for n in (a,b)}!={("away",),("home",)}:
            return None
        result={k:game[k] for k in ("id","date","away","home","away_score","home_score")}
        result.update(official_url=source["url"],source_type="conference")
        seen=set()
        for table in soup.select("table.sidearm-table"):
            caption=table.find("caption",recursive=False)
            if caption is None:continue
            name=re.fullmatch(r"(.+?) - Team Statistics",caption.get_text(" ",strip=True))
            if name is None:continue
            sides=[k for k,v in aliases.items() if normal(name[1]) in v]
            if len(sides)!=1 or sides[0] in seen:return None
            side=sides[0]
            result[side+"_stats"],result[side+"_players"]=read_side(table,game[side+"_score"])
            seen.add(side)
        return result if seen=={"away","home"} else None
    except (KeyError,TypeError,ValueError,AttributeError):
        return None
