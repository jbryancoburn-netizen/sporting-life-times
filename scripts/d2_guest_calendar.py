"""Extend the two verified Lackawanna calendars outside the rolling scoreboard."""
from collections import defaultdict
from datetime import date
import re
from urllib.parse import urlparse

GUEST = "lackawanna-college"
POLICY = "https://psacsports.org/sports/2026/7/10/GEN_0710264525.aspx"
CLOCK = re.compile(r"(?:[1-9]|1[0-2]):[0-5][0-9] [AP]M ET")
NCAA = re.compile(r"[1-9][0-9]{6}")


def _key(row):
    return row.get("date"), frozenset((row.get("away"), row.get("home")))


def _source(value):
    if not isinstance(value, str):
        return ""
    parts = urlparse(value)
    return parts.hostname if parts.scheme == "https" and not parts.username else ""


def apply_guest_schedule(gender, games, teams, today, evidence):
    """Add only future campus-confirmed games; preserve scores and DII boundaries."""
    stats = {"created": 0, "matched": 0, "venues_added": 0, "held": 0}
    if (evidence.get("season") != "2026-27" or evidence.get("membership_source") != POLICY
            or teams.get(GUEST, {}).get("not_eligible_for_dii_elo") is not True):
        return stats
    by_key, by_id = defaultdict(list), defaultdict(set)
    for key, game in games.items():
        by_key[_key(game)].append(game)
        for ident in (key, game.get("id"), game.get("ncaa_id")):
            if ident:
                by_id[str(ident)].add(key)
    seen = set()
    for row in evidence.get(gender, []):
        key = _key(row)
        day, pair = key
        try:
            calendar_date = date.fromisoformat(day)
        except (TypeError, ValueError):
            stats["held"] += 1
            continue
        opponent = teams.get(next(iter(pair - {GUEST}), ""), {})
        sources = row.get("school_sources", [])
        domains = {_source(u) for u in sources}
        clock = row.get("start_time", "")
        raw_id = row.get("ncaa_id", "")
        if (key in seen or GUEST not in pair or len(pair) != 2
                or opponent.get("d2_confirmed") is not True
                or opponent.get("not_eligible_for_dii_elo")
                or not (date(2026, 11, 1) <= calendar_date <= date(2027, 3, 15))
                or len(sources) != 2 or len(domains) != 2 or "" in domains
                or "lackawannafalcons.com" not in domains or not CLOCK.fullmatch(clock)
                or (raw_id and not NCAA.fullmatch(raw_id))):
            stats["held"] += 1
            continue
        seen.add(key)
        matches = by_key[key]
        byides = by_id.get(raw_id, set())
        if ((byides and (not matches or any(games[k] is not matches[0] for k in byides)))
                or len(matches) > 1):
            stats["held"] += 1
            continue
        if matches:
            game = matches[0]
            if (any(game.get(s) != row[s] for s in ("home", "away")) or game.get("neutral")
                    or game.get("status") in {"canceled", "cancelled", "postponed"}):
                stats["held"] += 1
                continue
            stats["matched"] += 1
        else:
            if calendar_date < today:
                continue  # a historic calendar line isn't a result
            ident = raw_id or f"d2guest-2026-{gender}-{day}-{next(iter(pair - {GUEST}))}"
            if ident in games:
                stats["held"] += 1
                continue
            game = games[ident] = dict(
                id=ident, date=day, away=row["away"], home=row["home"],
                status="scheduled", away_score=None, home_score=None, neutral=False,
                elo_eligible=False, conference_game=False, nonmember_opponent=True,
                source="Two official school schedules", source_url=sources[0], verified=True)
            if raw_id:
                game["ncaa_id"] = raw_id
            stats["created"] += 1
        game["official_schedule_sources"] = list(dict.fromkeys(
            [*(game.get("official_schedule_sources") or []), *sources]))
        if not game.get("start_time"):
            game.update(start_time=clock, tipoff_source_url=sources[0])
        venue = row.get("venue", "")
        venue_url = row.get("venue_source_url", "")
        if (not game.get("venue") and " · " in venue and _source(venue_url) in domains):
            game.update(venue=venue, venue_source_url=venue_url,
                        venue_method="named venue on official school schedule")
            stats["venues_added"] += 1
    return stats
