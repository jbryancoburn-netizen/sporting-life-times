"""Publish verified outside-division opponents without adding them to DII RETRO."""
import re
from datetime import date
from urllib.parse import urlsplit

# Canadian CCAA is not the NCAA DII California Collegiate Athletic Association.
DIVISIONS = {"DI","DIII","NAIA","USCAA","NCCAA","NJCAA","CCAA (Canada)","Other"}
SEASON = "2026-27"
OPPONENT_ID = re.compile(r"outside-[a-z0-9]+(?:-[a-z0-9]+)*")
CLOCK = re.compile(r"(?:[1-9]|1[0-2]):[0-5][0-9] [AP]M ET")


def https(value):
    if not isinstance(value, str):
        return False
    url = urlsplit(value)
    return bool(url.scheme == "https" and url.hostname and not url.username and not url.password)


def collect(teams, games, evidence, gender, today):
    """Compile only verified, reviewable entries; don't alter canonical DII rows."""
    if evidence.get("season") != SEASON or gender not in ("men", "women"):
        return {}, []
    edition = evidence.get(gender, {})
    opponents = {
        o["id"]: {k: o[k] for k in ("id","name","division","official_url")}
        for o in edition.get("opponents", [])
        if OPPONENT_ID.fullmatch(o.get("id", "")) and o["id"] not in teams
        and o.get("division") in DIVISIONS and https(o.get("division_source"))
        and isinstance(o.get("name"), str) and o["name"].strip() and https(o.get("official_url"))
    }
    used = set(games)
    used.update(str(g.get("ncaa_id")) for g in games.values() if g.get("ncaa_id"))
    # The NCAA feed can later publish a verified school-origin fixture under a
    # new result ID. Match the exact date and canonical pair, not the source ID.
    pairs = {(g.get("date"), frozenset((g.get("away"), g.get("home"))))
             for g in games.values() if g.get("away") and g.get("home")}
    verified = []
    for row in edition.get("games", []):
        gid = row.get("id","")
        a,h = row.get("away"),row.get("home")
        away_is_dii = a in teams and teams[a].get("d2_confirmed") is True
        home_is_dii = h in teams and teams[h].get("d2_confirmed") is True
        hosts = away_is_dii and h in opponents or home_is_dii and a in opponents
        school = teams.get(a) if away_is_dii else teams.get(h)
        # The calendar may prove a scheduled event before the school publishes
        # whether it is an exhibition. Such a row may never enter an overall
        # record without an explicit classification, even if later given a score.
        exhibition = row.get("exhibition")
        exhibition_unconfirmed = ("exhibition" in row and exhibition is None
                                  and row.get("status") == "scheduled"
                                  and https(row.get("classification_source_url"))
                                  and bool(row.get("status_note")))
        if (not gid or gid in used or not hosts or school.get("not_eligible_for_dii_elo")
                or not https(row.get("official_url")) or not https(row.get("corroboration_url"))
                or row["official_url"]==row["corroboration_url"]
                or row.get("status") not in ("final","scheduled")
                or (type(exhibition) is not bool and not exhibition_unconfirmed)
                or type(row.get("neutral")) is not bool):
            continue
        try:
            day = date.fromisoformat(row["date"])
        except (KeyError, TypeError, ValueError):
            continue
        if not date(2026,10,15) <= day <= date(2027,4,12):
            continue
        key = (day.isoformat(), frozenset((a,h)))
        if key in pairs:
            continue
        sa,sh=(row.get(k) for k in ("away_score","home_score"))
        if row["status"] == "final":
            if (day > today or not https(row.get("box_url"))
                    or type(sa) is not int or type(sh) is not int or min(sa,sh)<0 or sa==sh):
                continue
        elif sa is not None or sh is not None:
            continue
        used.add(gid)
        pairs.add(key)
        game = {k:row[k] for k in ("id","date","away","home","status","neutral","exhibition")}
        game.update(
            away_score=sa,home_score=sh,verified=True,elo_eligible=False,
            conference_game=False,nonmember_opponent=True,
            counts_overall=(row["status"]=="final" and not row["exhibition"]),
            source="Official cross-division schedule",
            source_url=row["official_url"],
            official_schedule_sources=[row["official_url"],row["corroboration_url"]],
        )
        if exhibition_unconfirmed:
            game["exhibition_status_note"] = row["status_note"]
            game["exhibition_status_source_url"] = row["classification_source_url"]
        if row["status"]=="scheduled" and day < today:
            game["score_pending"]=True
        if https(row.get("box_url")): game["official_box_url"] = row["box_url"]
        if row.get("venue") and https(row.get("venue_source_url")):
            game.update(venue=row["venue"],venue_source_url=row["venue_source_url"])
        if CLOCK.fullmatch(row.get("start_time") or ""):
            game["start_time"]=row["start_time"]
        verified.append(game)
    included={x for g in verified for x in (g["away"], g["home"]) if x in opponents}
    return {k:v for k,v in opponents.items() if k in included},verified
