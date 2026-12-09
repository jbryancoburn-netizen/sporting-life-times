"""Add only game-date venue facts reported by an official participant calendar."""
from collections import Counter
from urllib.parse import urlsplit

try:
    from .d2_game_venues import place
except ImportError:  # build_d2_basketball.py also runs as a script
    from d2_game_venues import place

METHOD = "Named venue on exact official school fixture"


def key(row):
    return row.get("date"), row.get("away"), row.get("home")


def matches(game, row, gender):
    if not isinstance(row, dict) or key(game) != key(row):
        return False
    normalized = place(row.get("venue"))
    city = place(row.get("venue_city"))
    arena, sep, stated_city = normalized.partition(" · ")
    if not sep or not city or not arena or city != stated_city or arena.casefold() == city.casefold():
        return False
    source = row.get("source_url")
    if not isinstance(source, str):
        return False
    try:
        url = urlsplit(source)
        if url.scheme != "https" or not url.hostname or url.username:
            return False
    except ValueError:
        return False
    sport = "mens-basketball" if gender == "men" else "womens-basketball"
    campus_event = (row.get("source_school") == "southeastern-oklahoma-state-university"
                    and url.hostname == "www.se.edu" and url.path.startswith("/event/"))
    conference_partner = (
        row.get("source_school") == "christian-brothers-university" and url.hostname == "www.flohoops.com"
        and url.path == "/conferences/12793137-gulf-south-conference/schedule"
        and row.get("school_schedule_url") ==
            "https://cbubucs.com/sports/womens-basketball/schedule/2026-27?grid=true")
    if not ("/sports/" + sport + "/schedule" in url.path or url.path.endswith("/schedule.aspx")
            or campus_event or conference_partner):
        return False
    role, school = row.get("source_role"), row.get("source_school")
    if role == "neutral":
        return game.get("neutral") is True and school in (game["away"], game["home"])
    return (role in ("home", "away") and game.get("neutral") is not True
            and school == game[role])


def apply_school_venues(gender, games, evidence):
    """Never overwrite a named location or infer a game model's site designation."""
    ids = Counter(str(game.get("id")) for game in games)
    pairs = Counter((g.get("date"), frozenset((g.get("away"), g.get("home")))) for g in games)
    stats = dict(applied=0, venue_already_reported=0, rejected=0)
    if evidence.get("season") != "2026-27":
        return stats
    records = evidence.get(gender, {})
    for game in games:
        ident = str(game.get("id"))
        row = records.get(ident)
        if row is None:
            continue
        pair = (game.get("date"), frozenset((game.get("away"), game.get("home"))))
        if (ids[ident] != 1 or pairs[pair] != 1 or not isinstance(row, dict) or row.get("id") != ident
                or game.get("status") in {"cancelled", "canceled", "postponed", "suspended"}
                or not matches(game, row, gender)):
            stats["rejected"] += 1
            continue
        if place(game.get("venue")):
            stats["venue_already_reported"] += 1
            continue
        game.update(venue=place(row["venue"]), venue_city=place(row["venue_city"]),
                    venue_source_url=row["source_url"], venue_method=METHOD,
                    venue_source_role=row["source_role"])
        stats["applied"] += 1
    return stats


def load_school_venues(path):
    """Decode a compact reviewable season registry of explicit stadium listings."""
    import json
    evidence = json.loads(path.read_text()) if path.exists() else {}
    if evidence.get("schema") != "d2-official-game-venues-v1":
        return evidence
    days, teams, places, sources = (evidence[k] for k in ("days", "teams", "places", "sources"))
    out = {"season": evidence.get("season")}
    for gender in ("men", "women"):
        out[gender] = {
            ident: {"id": ident, "date": days[day], "away": teams[away], "home": teams[home],
                    "venue": places[site][0], "venue_city": places[site][1], "source_url": sources[url],
                    "source_school": teams[school], "source_role": ("home", "away", "neutral")[role]}
            for ident, day, away, home, site, url, school, role in evidence[gender]
        }
    return out


def apply_confirmed_neutral_sites(gender, games, evidence):
    """Correct a listed home side only with independent exact official schedules."""
    if evidence.get("season") != "2026-27":
        return 0
    records = evidence.get(gender, {})
    pairs = Counter((g.get("date"), frozenset((g.get("away"), g.get("home")))) for g in games)
    fixed = 0
    for game in games:
        ident = str(game.get("id"))
        row = records.get(ident, {})
        pair = (game.get("date"), frozenset((game.get("away"), game.get("home"))))
        if (not row or row.get("id") != ident or pairs[pair] != 1 or game.get("conference_game") is True
                or game.get("status") not in {"scheduled", "live", "final"}
                or not matches({**game, "neutral": True}, row, gender)
                or row.get("source_role") != "neutral"):
            continue
        same_school_role_sources = {}
        corroborating = list(row.get("corroborating_schedule_rows", []))
        if isinstance(row.get("second_school_neutral_row"), dict):
            corroborating.append(row["second_school_neutral_row"])
        for item in corroborating:
            if (item.get("source_school") != row["source_school"] and item.get("source_role") == "neutral"
                    and matches({**game, "neutral": True}, {**row, **item}, gender)):
                same_school_role_sources[urlsplit(item["source_url"]).hostname] = item["source_url"]
        host = urlsplit(row["source_url"]).hostname
        same_school_role_sources.pop(host, None)
        if not same_school_role_sources or (place(game.get("venue")) and
                place(game["venue"]).casefold() != place(row["venue"]).casefold()):
            continue
        fixed += int(game.get("neutral") is not True)
        game.update(neutral=True, site_designation="Neutral site; confirmed by both official school schedules",
                    neutral_source_url=row["source_url"],
                    neutral_source_urls=[row["source_url"], *same_school_role_sources.values()],
                    venue=place(row["venue"]), venue_city=place(row["venue_city"]),
                    venue_source_url=row["source_url"], venue_method=METHOD, venue_source_role="neutral")
    return fixed
