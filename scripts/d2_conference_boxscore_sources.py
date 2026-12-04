"""Exact DII box-score link discovery from verified conference season indexes."""
import datetime as dt
import re
from collections import defaultdict
from urllib.parse import parse_qs,urljoin,urlsplit

try:
    from scripts.d2_school_boxscore import normal
except ModuleNotFoundError:
    from d2_school_boxscore import normal

HOSTS={"GNAC":"gnacsports.com","GSC":"gscsports.org"}
# Reviewed published abbreviated forms; no unrestricted fuzzy team matching.
VARIANTS={
    "montana state billings":("mont st billings",),
    "montana state university billings":("montana state billings","mont st billings"),
    "northwest nazarene university":("northwest nazarene",),
    "university of alaska fairbanks":("alaska fairbanks","alas fairbanks","alaska"),
    "western oregon university":("western oregon","western ore"),
    "central washington university":("central washington","central wash"),
    "western washington university":("western washington","western wash"),
    "saint martin s university":("saint martin s","st martin s"),
    "seattle pacific university":("seattle pacific",),
    "simon fraser university":("simon fraser",),
    "university of alaska anchorage":("alaska anchorage","alas anchorage"),
}


def aliases(teams, crosswalk):
    out={}
    for t in teams:
        explicit=crosswalk.get(t["id"],{})
        labels={normal(x) for x in (t.get("name"),explicit.get("ncaa_name"),explicit.get("registry_school"))
                if isinstance(x,str) and x}
        labels |= {v for label in list(labels) for v in VARIANTS.get(label,())}
        out[t["id"]]=labels
    return out


def discover(html,index_url,games,teams,crosswalk,gender):
    from bs4 import BeautifulSoup
    host=urlsplit(index_url).hostname
    if host not in HOSTS.values(): return {}
    sport="mbball" if gender=="men" else "wbball"
    known=aliases(teams,crosswalk)
    by_label=defaultdict(set)
    for id_,names in known.items():
        for name in names:by_label[name].add(id_)
    exact=defaultdict(list)
    for game in games:
        if game.get("status")!="final" or game.get("verified") is not True or game["away"]==game["home"]:continue
        sig=tuple(sorted(((game["away"],game["away_score"]),(game["home"],game["home_score"]))))
        exact[(game["date"],sig)].append(game)
    found=defaultdict(dict)
    soup=BeautifulSoup(html,"html.parser")
    for row in soup.select("tr"):
        a=row.select_one('td a[href*="boxscore.aspx"]')
        stamp=row.select_one("th[scope=row] > span.hide-on-small-down")
        if a is None or stamp is None:continue
        try:
            day=dt.datetime.strptime(stamp.get_text(" ",strip=True),"%m/%d/%Y").date().isoformat()
        except ValueError:
            continue
        result=re.fullmatch(r"\*?\s*(.+?)\s+(\d{1,3})\s*,\s*(.+?)\s+(\d{1,3})",a.get_text(" ",strip=True))
        if not result:continue
        left,lpts,right,rpts=result.groups()
        l,r=by_label.get(normal(left),set()),by_label.get(normal(right),set())
        if len(l)!=1 or len(r)!=1:continue
        sig=tuple(sorted(((next(iter(l)),int(lpts)),(next(iter(r)),int(rpts)))))
        exact_rows=exact.get((day,sig),[])
        if len(exact_rows)!=1:continue
        game=exact_rows[0]
        url=urljoin(index_url,a["href"])
        u=urlsplit(url)
        q=parse_qs(u.query)
        if u.scheme!="https" or u.netloc!=host or u.path.lower()!="/boxscore.aspx" or q.get("path")!=[sport] or len(q.get("id",[]))!=1:
            continue
        found[game["id"]][url]={"url":url,"index_url":index_url,"side_aliases":{
            side:sorted(known[game[side]]) for side in ("away","home")}}
    return {gid:next(iter(candidates.values())) for gid,candidates in found.items() if len(candidates)==1}
