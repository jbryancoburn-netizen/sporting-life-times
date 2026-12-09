"""Publish game-specific DII venue evidence without guessing or changing ratings."""
from collections import Counter
import json
import re
from urllib.parse import parse_qs, urlsplit

try:
    from .d2_game_venues import place
except ImportError:
    from d2_game_venues import place


CONFERENCES = set("""
caccathletics.org conferencecarolinas.com eccsports.org gliac.org glvcsports.com
gnacsports.com goccaa.org greatamericanconference.com greatmidwestsports.com
gscsports.org lonestarconference.org mountaineast.org northeast10.org northernsun.org
peachbeltconference.org psacsports.org rmacsports.org sunshinestateconference.com
theciaa.com themiaa.com thepacwest.com thesac.com thesiac.com
""".split())


def secure_url(value):
    if not isinstance(value, str) or any(c in value for c in '\n\r\t'):
        return None
    try:
        url = urlsplit(value)
    except ValueError:
        return None
    return url if url.scheme == "https" and url.hostname and not url.username else None


def official_game_box(url, gender):
    if not url:
        return False
    sport = "mens-basketball" if gender == "men" else "womens-basketball"
    short_sports = {"mbb", "mbball", "basketball-men"} if gender == "men" else {
        "wbb", "wbball", "wbasket", "basketball-women"}
    if url.hostname == "www.ncaa.com":
        return bool(re.fullmatch(r"/game/[0-9]+", url.path))
    if (re.search(r"/sports/" + sport + r"/stats/2026-(?:20)?27/", url.path) and
            re.search(r"/boxscore/[^/]+$", url.path)):
        return True
    if url.path.endswith("/boxscore.aspx"):
        params = parse_qs(url.query)
        short = params.get("path", [""])[0].lower()
        return bool(params.get("id") and short in short_sports)
    if url.hostname in CONFERENCES and url.path.endswith("/stats.aspx"):
        params = parse_qs(url.query)
        return params.get("year") == ["2026"] and params.get("path", [""])[0].lower() in short_sports
    return False


def dated_schedule(url, gender):
    if not url:
        return False
    sport = "mens-basketball" if gender == "men" else "womens-basketball"
    if "/sports/" + sport + "/schedule" in url.path:
        return True
    short_sports = {"mbb", "mbball", "basketball-men"} if gender == "men" else {
        "wbb", "wbball", "wbasket", "basketball-women"}
    q = parse_qs(url.query)
    short_path=(url.hostname in {"govalkyries.com","wnmumustangs.com"} and
                any(re.fullmatch(r"/sports/"+short+r"/schedule(?:/2026-27(?:26)?|/)?",
                                 url.path) for short in short_sports))
    return short_path or (url.path.endswith("/schedule.aspx") and (
        url.hostname in CONFERENCES or q.get("path", [""])[0].lower() in short_sports))


def exact(game, row, gender):
    if not isinstance(row, dict) or any(row.get(k) != game.get(k) for k in ("id", "date", "away", "home")):
        return None
    val = place(row.get("venue"))
    city = place(row.get("venue_city"))
    arena, sep, city_part = val.partition(" · ")
    if not sep or not city or city != city_part or arena.casefold() == city.casefold():
        return None
    url = secure_url(row.get("source_url"))
    kind = row.get("kind")
    if kind == "official_final_box":
        if (game.get("status") != "final" or game.get("verified") is not True
                or any(type(row.get(k)) is not int or row.get(k) != game.get(k)
                       for k in ("away_score", "home_score"))
                or not official_game_box(url, gender)):
            return None
        return "Official game box score"
    if game.get("status") not in {"scheduled", "live", "final"}:
        return None
    if kind == "broadcast_event":
        bcast_id = str(row.get("broadcaster_event_id") or "")
        if (not url or url.hostname != "www.flohoops.com" or not bcast_id.isdecimal()
                or not url.path.startswith(f"/events/{bcast_id}-")
                or not secure_url(row.get("facility_verification_url"))):
            return None
    elif kind == "official_dated_schedule":
        college_calendar = (url and url.hostname == "www.cn.edu"
                            and re.fullmatch(r"/event/(?:mens|womens)-basketball-(?:at|vs)-[^/]+/",url.path)
                            and url.path.startswith("/event/" + ("mens" if gender=="men" else "womens") + "-")
                            and row.get("source_school") in {"carson-newman", "carson-newman-university"}
                            and dated_schedule(secure_url(row.get("school_schedule_url")),gender))
        if not (dated_schedule(url, gender) or college_calendar):
            return None
    elif kind == "official_utd_calendar_event":
        if (not url or url.hostname != "calendar.utdallas.edu" or
                not re.fullmatch(r"/event/comet-womensmens-basketball-[0-9]+",url.path) or
                row.get("source_school") != "university-of-texas-at-dallas" or
                row.get("source_role") != "home" or
                row.get("date_as_posted") != game["date"] or
                row.get("facility_verification_url") != "https://utdcomets.com/sports/2025/7/14/utd-activity-center.aspx" or
                arena != "UTD Activity Center (Main Gym)" or city != "Richardson, TX"):
            return None
    elif kind == "official_ticket_event":
        schedule=secure_url(row.get("school_schedule_url"))
        if (not url or url.hostname!="events.hometownticketing.com"
                or url.path!="/boxoffice/shepherdrams/entity/schools/1"
                or row.get("source_school") not in {"shepherd", "shepherd-university"}
                or not schedule or schedule.hostname!="shepherdrams.com"
                or not dated_schedule(schedule,gender)
                or row.get("vendor_authority_url")!="https://shepherdrams.com/news/2026/7/24/general-shepherd-athletics-is-moving-to-hometown-ticketing.aspx"
                or row.get("facility_verification_url")!="https://shepherdrams.com/sports/2018/7/30/facilities.aspx"
                or arena!="Butcher Athletic Center" or city!="Shepherdstown, WV"):
            return None
    else:
        return None
    role = row.get("source_role")
    school = row.get("source_school")
    if role == "neutral":
        if not game.get("neutral") or school not in (game["away"], game["home"]):
            return None
    elif role not in {"home", "away"} or game.get("neutral") or game.get(role) != school:
        return None
    return {"broadcast_event": "Dated broadcast event; facility independently verified",
            "official_ticket_event": "Named venue on dated school ticket listing",
            "official_dated_schedule": "Named venue on exact official school fixture",
            "official_utd_calendar_event": "Named venue on official UT Dallas varsity event calendar"}[kind]


def apply_verified_venue_batch(gender, games, evidence):
    """Fill only a vacant unique fixture or supersede an explicitly reviewed bad venue."""
    applied = Counter()
    if evidence.get("season") != "2026-27":
        return {}
    paircounts = Counter((g["date"], frozenset((g["away"], g["home"]))) for g in games)
    game_ids = Counter(g["id"] for g in games)
    records = evidence.get(gender, {})
    for game in games:
        row = records.get(game["id"])
        if row is None:
            continue
        if (game_ids[game["id"]] != 1 or
                paircounts[(game["date"], frozenset((game["away"], game["home"])))] != 1):
            applied["ambiguous_fixture"] += 1
            continue
        method = exact(game, row, gender)
        if not method:
            applied["rejected"] += 1
            continue
        current = place(game.get("venue"))
        replace = place(row.get("replace_venue"))
        if "replace_venue" in row:
            corroboration = secure_url(row.get("corroborating_source_url"))
            primary = secure_url(row.get("source_url"))
            if (row["kind"] != "official_final_box" or not replace or not primary or
                    not corroboration or corroboration.hostname == primary.hostname or
                    not official_game_box(corroboration, gender) or replace == place(row["venue"])):
                applied["rejected"] += 1
                continue
            if current and current.casefold() not in {replace.casefold(), place(row["venue"]).casefold()}:
                applied["changed_since_review"] += 1
                continue
        if current and (not replace or current.casefold() == place(row["venue"]).casefold()):
            applied["already_named"] += 1
            continue
        game.update(venue=place(row["venue"]), venue_city=place(row["venue_city"]),
                    venue_source_url=row["source_url"], venue_method=method)
        proof = row.get("facility_verification_url")
        if proof:
            game["venue_facility_source_url"] = proof
        if replace:
            game["venue_corroboration_url"] = row["corroborating_source_url"]
            if current:
                game["prior_venue_as_reported"] = current
        applied[row["kind"]] += 1
    return dict(applied)


def load_verified_venue_batch(path):
    if not path.exists():
        return {}
    return json.loads(path.read_text(encoding="utf-8"))
