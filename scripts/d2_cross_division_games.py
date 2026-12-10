"""Publish verified outside-division opponents without adding them to DII RETRO."""
import re
from datetime import date
from urllib.parse import urlsplit

# Canadian CCAA is not the NCAA DII California Collegiate Athletic Association.
DIVISIONS = {"DI","DIII","NAIA","USCAA","NCCAA","NJCAA","CCAA (Canada)","U SPORTS (Canada)","Other"}
SEASON = "2026-27"
OPPONENT_ID = re.compile(r"outside-[a-z0-9]+(?:-[a-z0-9]+)*")
CLOCK = re.compile(r"(?:[1-9]|1[0-2]):[0-5][0-9] [AP]M ET")

# Public NCAA provisional entry already has its own canonical school identity.
# Authoritative conference policy identifies participating transition and
# scheduling-guest schools who do not count as DII opponents for 2026–27.
PROVISIONAL_2026_27 = {
    "lackawanna-college": "https://psacsports.org/sports/2026/7/10/GEN_0710264525.aspx",
    "texas-a-m-university-texarkana":
        "https://lonestarconference.org/news/2026/7/13/general-texas-am-texarkana-to-join-lsc-membership-july-1-2027.aspx",
}



def https(value):
    if not isinstance(value, str):
        return False
    url = urlsplit(value)
    return bool(url.scheme == "https" and url.hostname and not url.username and not url.password)


def active_dii(team):
    return team.get("d2_confirmed") is True and not team.get("not_eligible_for_dii_elo")


def reviewed_provisional_pair(teams, eligible_id, guest_id, source):
    if (not isinstance(eligible_id, str) or not isinstance(guest_id, str)
            or eligible_id == guest_id or PROVISIONAL_2026_27.get(guest_id) != source
            or not https(source) or not active_dii(teams.get(eligible_id, {}))):
        return False
    guest = teams.get(guest_id, {})
    return (guest.get("d2_confirmed") is False
            and guest.get("not_eligible_for_dii_elo") is True
            and guest.get("membership_source") == source)


def canonical_outside_school_id(game, teams):
    """Existing canonical guest, with a record allowed only for the active DII side."""
    active, guest = game.get("overall_dii_team_id"), game.get("canonical_provisional_opponent")
    source = game.get("canonical_provisional_membership_source")
    if (game.get("nonmember_opponent") is True
            and reviewed_provisional_pair(teams, active, guest, source)
            and {active, guest} == {game.get("away"), game.get("home")}):
        return active
    return None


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
        away_is_dii, home_is_dii = active_dii(teams.get(a, {})), active_dii(teams.get(h, {}))
        school_id, other_id = (a, h) if away_is_dii else (h, a)
        school = teams.get(school_id, {})
        provisional = row.get("canonical_provisional_opponent")
        source = row.get("canonical_provisional_membership_source")
        canonical_provisional = (provisional == other_id
                                 and reviewed_provisional_pair(teams, school_id, provisional, source))
        hosts = (away_is_dii != home_is_dii and (canonical_provisional if provisional is not None
                                                 else other_id in opponents))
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
        if canonical_provisional:
            game.update(canonical_provisional_opponent=provisional,
                        canonical_provisional_membership_source=source,
                        overall_dii_team_id=school_id)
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
