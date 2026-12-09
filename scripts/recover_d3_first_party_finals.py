#!/usr/bin/env python3
"""Recover explicit final results from validated first-party school grids.
Produce evidence candidates; quarantine conflicting scores/sites, never guess.
"""
import concurrent.futures as cf
import datetime as dt
import json
import re
from collections import defaultdict
from urllib.parse import urlsplit
from build_d3_official_schedules import (DATA, official_index, fetch_calendar,
    parse_calendar, compact, calendar_date, resolve, SEASON_START, SEASON_END, BeautifulSoup)

def extract(html, gender, owner, url, by_org, exact, today):
    fixtures, _ = parse_calendar(html, gender, owner, url, by_org, exact)
    accepted = {(f["date"], f["away_org_id"], f["home_org_id"]): f for f in fixtures}
    out = []
    doc = BeautifulSoup(html, "html.parser")
    for table in doc.select("table"):
        headers = [compact(x.get_text(" ", strip=True)).lower() for x in table.select("thead th")]
        if not all(headers.count(x) == 1 for x in ("date", "at", "opponent", "result")):
            continue
        # SIDEARM serves matching rows directly under some tables, without
        # a tbody. Accept either form, but never read nested tables or headers.
        for tr in table.select("tr"):
            if tr.find_parent("table") is not table or not tr.find("td", recursive=False):
                continue
            cells = [compact(x.get_text(" ", strip=True)) for x in tr.find_all(["td","th"], recursive=False)]
            if len(cells) != len(headers): continue
            row = dict(zip(headers,cells))
            date = calendar_date(row["date"])
            opponent = resolve(row["opponent"],by_org,exact)
            if not date or date > today or not opponent or opponent == owner: continue
            site = row.get("at","").lower()
            if site not in ("home","away","neutral"): continue
            away,home = (owner,opponent) if site=="away" else (opponent,owner)
            fixture = accepted.get((date,away,home))
            if not fixture: continue
            # Only explicit W/L followed by the reporting team's score first.
            match = re.fullmatch(r"([WL])\s*,?\s*(\d{1,3})\s*[-–]\s*(\d{1,3})(?:\s*\((?:\d*OT)\))?",row["result"],re.I)
            if not match: continue
            outcome, a,b = match.group(1).upper(),int(match.group(2)),int(match.group(3))
            if a==b or (outcome=="W")!=(a>b): continue
            # Neutral fixtures get a stable orientation; zero home edge.
            if site=="neutral": away,home=sorted((owner,opponent))
            scores={owner:a,opponent:b}
            out.append(dict(date=date,away_org_id=away,home_org_id=home,
                away_score=scores[away],home_score=scores[home],neutral=site=="neutral",
                venue=fixture["venue"],venue_location=fixture["venue_location"],
                source_url=url,owner_org_id=owner))
    return out

def https_evidence_url(value):
    if not isinstance(value,str) or not value.strip():
        return False
    try:
        source=urlsplit(value)
        return source.scheme=="https" and bool(source.hostname) and not (
            source.username or source.password)
    except ValueError:
        return False

def reviewed_candidate(row, as_of):
    """Return an exact, already reviewed in-season result, or nothing."""
    if not isinstance(row, dict):
        return None
    a,h=row.get("away_org_id"),row.get("home_org_id")
    if any(type(org) is not int or org <= 0 for org in (a,h)) or a==h:
        return None
    if row.get("source_type") not in ("official_box_score","official_conference_result"):
        return None
    if not isinstance(row.get("neutral"),bool):
        return None
    if not all(type(row.get(k)) is int and row[k]>=0 for k in ("away_score","home_score")) or row["away_score"]==row["home_score"]:
        return None
    if any(not isinstance(row.get(k), str) or not row[k].strip()
           for k in ("date", "source_url", "review_note", "verified_at")):
        return None
    try:
        day=dt.date.fromisoformat(row["date"])
        if day.isoformat()!=row["date"] or not SEASON_START <= day <= min(SEASON_END, as_of):
            return None
        if not https_evidence_url(row["source_url"]):
            return None
        stamp=row["verified_at"]
        if re.fullmatch(r"\d{4}-\d{2}-\d{2}",stamp):
            verified_day=dt.date.fromisoformat(stamp)
        else:
            verified=dt.datetime.fromisoformat(stamp)
            if verified.utcoffset() is None:
                return None
            verified_day=verified.date()
        if not day <= verified_day <= as_of:
            return None
    except (TypeError, ValueError):
        return None
    result=dict(row,venue=compact(row.get("venue")),venue_location=compact(row.get("venue_location")))
    if result["neutral"] and a>h:
        result.update(away_org_id=h,home_org_id=a,away_score=row["home_score"],home_score=row["away_score"])
    return result

def reconcile(rows, fixture_evidence=(), reviewed=(), *, as_of=None):
    if as_of is None:
        as_of=dt.datetime.now(dt.timezone.utc).date()
    reviewed_by_key=defaultdict(list)
    for row in reviewed:
        r=reviewed_candidate(row,as_of)
        if r:
            reviewed_by_key[(r["date"],*sorted((r["away_org_id"],r["home_org_id"])))].append(r)

    verified_sites=defaultdict(set)
    for f in fixture_evidence:
        if f.get('source_verification') not in ('reciprocal','single_official_conference') or f.get('neutral_home_designation_unconfirmed') or f.get('neutral') not in (True,False): continue
        a,h=f.get('away_org_id'),f.get('home_org_id')
        if not isinstance(a,int) or not isinstance(h,int) or a==h: continue
        if f['neutral']: a,h=sorted((a,h))
        verified_sites[(f['date'],*sorted((a,h)))].add((a,h,f['neutral']))
    groups=defaultdict(list)
    for r in rows: groups[(r["date"],*sorted((r["away_org_id"],r["home_org_id"])))].append(r)
    finals,conflicts=[],[]
    for key in sorted(groups.keys() | reviewed_by_key.keys()):
        items=groups.get(key,[])
        signatures={(r["away_org_id"],r["home_org_id"],r["away_score"],r["home_score"],r["neutral"]) for r in items}
        resolution=None
        reviewed_rows=reviewed_by_key.get(key,[])
        reviewed_signatures={(r["away_org_id"],r["home_org_id"],r["away_score"],r["home_score"],r["neutral"]) for r in reviewed_rows}
        if len(reviewed_signatures)>1:
            conflicts.append(dict(key=key,evidence=items+reviewed_rows,reason="authoritative sources disagree"));continue
        if len(reviewed_signatures)==1:
            # A reviewed result need not be present on a scraped calendar.
            # Do not inherit potentially disputed venue or site data from a
            # scraper; official sources that disagree on venue leave it blank.
            choices=sorted(reviewed_rows,key=lambda x: (x["source_type"]!="official_box_score",
                           not bool(x["venue"]),x["source_url"]))
            r=dict(choices[0])
            for field in ("venue","venue_location"):
                values={x[field] for x in reviewed_rows if x[field]}
                r[field]=next(iter(values)) if len(values)==1 else ""
            resolution="reviewed official box score or conference result"
        elif len(signatures)!=1:
            # Resolve site-only disagreements using previously independently
            # verified fixture evidence, provided all scores agree by school.
            scores={tuple(sorted(((r['away_org_id'],r['away_score']),(r['home_org_id'],r['home_score'])))) for r in items}
            sites=verified_sites.get(key,set())
            if len(scores)==1 and len(sites)==1 and len({r['owner_org_id'] for r in items})>=2:
                a,h,neutral=next(iter(sites))
                score=dict(next(iter(scores)))
                r=dict(items[0],away_org_id=a,home_org_id=h,neutral=neutral,away_score=score[a],home_score=score[h],venue="",venue_location="")
                resolution="site resolved by independently verified official fixture; reciprocal school scores agree"
            else:
                conflicts.append(dict(key=key,evidence=items,reason="score disagreement" if len(scores)>1 else "site evidence insufficient or contradictory"));continue
        else:
            r=dict(items[0])
        if resolution: r["resolution"]=resolution
        sources={x["source_url"] for x in items+reviewed_rows}
        for review in reviewed_rows:
            supplemental=review.get("corroborating_urls")
            if isinstance(supplemental,list):
                sources.update(url for url in supplemental if https_evidence_url(url))
        r["sources"]=sorted(sources)
        r["independent_school_count"]=len({x["owner_org_id"] for x in items})
        finals.append(r)
    return finals,conflicts

def main():
    register=json.loads((DATA/"d3-calendar-source-register-2026-27.json").read_text())
    as_of=dt.datetime.now(dt.timezone.utc).date()
    today=as_of.isoformat()
    for gender in ("men","women"):
        data=json.loads((DATA/f"d3-{gender}-2026-27.json").read_text())
        by_org,exact=official_index(data["teams"])
        schools={x["ncaa_org_id"]:x for x in register["schools"] if x["gender"]==gender}
        def work(owner):
            entry=schools.get(owner,{})
            url=entry.get("previously_verified_university_url") or (entry.get("verified_2026_27_schedule_url") if entry.get("status")=="verified_university" else "")
            if not url: return owner,[],"No independently verified university grid"
            try:
                _,_,html=fetch_calendar((owner,url))
                return owner,extract(html,gender,owner,url,by_org,exact,today),None
            except Exception as e: return owner,[],str(e)[:180]
        with cf.ThreadPoolExecutor(max_workers=12) as pool:
            checks=list(pool.map(work,sorted(by_org)))
        rows=[r for _,games,_ in checks for r in games]
        # Retain evidence from prior successful crawls during outages.
        path=DATA/f"d3-{gender}-first-party-final-evidence-2026-27.json"
        previous=json.loads(path.read_text()) if path.exists() else {}
        # A fresh explicit result supersedes the same school's older report of that contest.
        # Keep old observations separately for audit; never discard a game merely because a page omits it.
        def observation_key(r):
            return (r['owner_org_id'],r['date'],*sorted((r['away_org_id'],r['home_org_id'])))
        refreshed={observation_key(r) for r in rows}
        old=previous.get('observations',[])
        history=previous.get('superseded_observations',[])+[r for r in old if observation_key(r) in refreshed and r not in rows]
        all_rows=[r for r in old if observation_key(r) not in refreshed]+rows
        unique={json.dumps(r,sort_keys=True):r for r in all_rows}
        fixture_path=DATA/f'd3-{gender}-official-fixtures-2026-27.json'
        fixture_data=json.loads(fixture_path.read_text()) if fixture_path.exists() else {}
        fixture_evidence=fixture_data.get('fixtures',[]) if fixture_data.get('gender')==gender and fixture_data.get('season')=='2026-27' else []
        review_path=DATA/'d3-reviewed-result-corrections-2026-27.json'
        review=json.loads(review_path.read_text()) if review_path.exists() else {}
        reviewed=[r for r in review.get('corrections',[]) if isinstance(r,dict) and r.get('gender')==gender and type(r.get('away_org_id')) is int and type(r.get('home_org_id')) is int and r['away_org_id'] in by_org and r['home_org_id'] in by_org] if review.get('season')=='2026-27' and review.get('division')=='d3' else []
        finals,conflicts=reconcile(unique.values(),fixture_evidence,reviewed,as_of=as_of)
        result=dict(division="d3",gender=gender,season="2026-27",as_of=today,
            observations=list(unique.values()),superseded_observations=list({json.dumps(r,sort_keys=True):r for r in history}.values()),finals=finals,conflicts=conflicts,
            program_audit=[dict(org_id=o,new_results=len(g),error=e) for o,g,e in checks],
            certified=False)
        path.write_text(json.dumps(result,indent=2)+"\n")
        print(gender,len(checks),"programs",len(finals),"candidate finals",len(conflicts),"conflicts")
if __name__=="__main__": main()
