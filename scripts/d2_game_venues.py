"""Fill DII venue gaps from each game's official NCAA SportsEvent metadata."""
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta
from html import unescape
from html.parser import HTMLParser
import json
import re
from urllib.request import Request, urlopen

GAME_URL = "https://www.ncaa.com/game/"
METHOD = "NCAA game page SportsEvent"
ID = re.compile(r"[1-9][0-9]{5,9}")
UNNAMED = re.compile(
    r"\b(?:tba|tbd|pending|unknown|not available|to be (?:announced|determined)|"
    r"campus site|home site|neutral site)\b", re.I
)


def place(value):
    if not isinstance(value, str):
        return ""
    value = " ".join(unescape(value).split())
    return value if 2 <= len(value) <= 150 and not UNNAMED.search(value) else ""


class EventMetadata(HTMLParser):
    def __init__(self):
        super().__init__()
        self.buffer = None
        self.events = []

    def handle_starttag(self, tag, attrs):
        if tag == "script" and dict(attrs).get("type") == "application/ld+json":
            self.buffer = []

    def handle_data(self, data):
        if self.buffer is not None:
            self.buffer.append(data)

    def handle_endtag(self, tag):
        if tag != "script" or self.buffer is None:
            return
        try:
            value = json.loads("".join(self.buffer))
            if isinstance(value, dict) and value.get("@type") == "SportsEvent":
                self.events.append(value)
        except ValueError:
            pass
        self.buffer = None


def parse_venue(html, contest, day, gender, away_slug, home_slug):
    """Require exact contest, edition, local date and schools; don't infer site."""
    parser = EventMetadata()
    parser.feed(html)
    venues = set()
    marker = "NCAA DII Basketball " + ("Men" if gender == "men" else "Women")
    for event in parser.events:
        if (str(event.get("identifier")) != contest
                or not re.search(r"\b" + marker + r"\b", str(event.get("description", "")))
                or str(event.get("startDate", ""))[:10] != day
                or not isinstance(event.get("awayTeam"), dict)
                or not isinstance(event.get("homeTeam"), dict)
                or event["awayTeam"].get("alternateName") != away_slug
                or event["homeTeam"].get("alternateName") != home_slug
                or re.search(r"cancel|postpon|reschedul", str(event.get("eventStatus", "")), re.I)):
            continue
        location = event.get("location")
        if not isinstance(location, dict) or location.get("@type") != "Place":
            continue
        address = location.get("address")
        if not isinstance(address, dict):
            continue
        arena, city, region = map(place, (
            location.get("name"), address.get("addressLocality"), address.get("addressRegion")))
        if arena and city and region and arena.casefold() not in {city.casefold(), region.casefold()}:
            venues.add(f"{arena} · {city}, {region}")
    return next(iter(venues)) if len(venues) == 1 else ""


def contest_id(game):
    ident = str(game.get("ncaa_id") or "")
    if ID.fullmatch(ident):
        return ident
    url = str(game.get("source_url") or "")
    ident = url.removeprefix(GAME_URL)
    return ident if url.startswith(GAME_URL) and ID.fullmatch(ident) else ""


def game_key(game):
    return [game.get(field) for field in ("date", "away", "home")]


def default_fetch(ident):
    url = GAME_URL + ident
    request = Request(url, headers={"User-Agent": "SportingLifeTimes/1.0", "Accept": "text/html"})
    with urlopen(request, timeout=5) as response:
        if response.geturl() != url:
            return ""
        return response.read(1_500_000).decode("utf-8", "replace")


def collect(gender, games, teams, fetch=default_fetch, workers=8):
    """Capture reusable evidence; a timeout or incomplete NCAA page leaves a gap."""
    records = sorted(games, key=lambda game: (game["date"], game["id"]))
    counts = Counter(contest_id(game) for game in records)

    def read(game):
        ident = contest_id(game)
        away, home = [teams.get(game[k], {}).get("slug") for k in ("away", "home")]
        if not ident or counts[ident] != 1 or not away or not home or away == home:
            return None
        try:
            value = parse_venue(fetch(ident), ident, game["date"], gender, away, home)
        except (OSError, ValueError):
            return None
        return (ident, [*game_key(game), value]) if value else None

    with ThreadPoolExecutor(max_workers=workers) as pool:
        return dict(row for row in pool.map(read, records) if row)


def apply_venues(games, entries, refresh=False):
    """Only enrich a uniquely matched game; never change scores, clocks or site."""
    counts = Counter(contest_id(game) for game in games)
    applied = 0
    for game in games:
        ident = contest_id(game)
        entry = entries.get(ident) if ident and counts[ident] == 1 else None
        if not isinstance(entry, list) or len(entry) != 4 or entry[:3] != game_key(game):
            continue
        if place(game.get("venue")) and not (refresh and game.get("venue_method") == METHOD):
            continue
        value = place(entry[3])
        if not value or " · " not in value:
            continue
        game.update(venue=value, venue_source_url=GAME_URL + ident, venue_method=METHOD)
        applied += 1
    return applied


def enrich(gender, games, teams, today, cache, daily=False):
    published = apply_venues(games, cache)
    if not daily:
        return {"seed_applied": published, "checked": 0, "updated": 0}
    # Bound the daily source read; the rapid scoreboard path does no venue I/O.
    # Include a rotating backlog so unavailable recent pages cannot starve it.
    counts = Counter(contest_id(g) for g in games)
    candidates = [g for g in games if contest_id(g) and counts[contest_id(g)] == 1
                  and (not place(g.get("venue")) or g.get("venue_method") == METHOD)]
    lower, upper = str(today - timedelta(days=1)), str(today + timedelta(days=2))
    recent = sorted((g for g in candidates if lower <= g["date"] <= upper),
                    key=lambda g: (g["date"] != str(today), bool(place(g.get("venue"))),
                                   g["date"], contest_id(g)))[:96]
    backlog = sorted((g for g in candidates if g["date"] < lower and not place(g.get("venue"))),
                     key=lambda g: (g["date"], contest_id(g)))
    offset = (today.toordinal() * 32) % len(backlog) if backlog else 0
    backlog = (backlog[offset:] + backlog[:offset])[:32]
    evidence = collect(gender, recent + backlog, teams)
    return {"seed_applied": published, "checked": len(recent) + len(backlog),
            "updated": apply_venues(games, evidence, refresh=True)}
