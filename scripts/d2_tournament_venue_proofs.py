"""Apply reviewed, game-specific neutral tournament and event-site evidence."""
from collections import Counter
from datetime import date
import re

try:
    from .d2_game_venues import place
    from .d2_verified_venue_recovery import secure_url
except ImportError:
    from d2_game_venues import place
    from d2_verified_venue_recovery import secure_url


ORGANIZERS = {"www.sporttours.net", "collegetournamentshawaii.com"}


# These are reviewed exact event pages, not blanket host allowlists. In
# particular, a general facility page never proves a specific matchup.
EXACT_NEUTRAL_EVENTS = {
    "https://smcathletics.com/sports/mens-basketball/schedule/2026-27?grid=true": {
        ("men", "Best Western Windjammer Doc Jacobs Classic", "Ross Sports Center", "Colchester, VT"),
    },
    "https://puertoricocollegesportstours.com/game-schedule-d2-1": {
        ("women", "2026 Puerto Rico Clasico", "Coliseo Roger Luis Mendoza", "Caguas, PR"),
        ("women", "2026 Puerto Rico Clasico", "Coliseo Guillermo Angulo", "Carolina, PR"),
    },
    "https://fscmocs.com/sports/mens-basketball/schedule/2026-27?grid=true": {
        ("men", "Mocs Christmas Classic", "George W. Jenkins Field House", "Lakeland, FL"),
    },
    "https://smusaints.com/sports/mens-basketball/schedule/2026-27?grid=true": {
        ("men", "Bob Grisham Invitational", "Marcus Pavilion", "Lacey, WA"),
    },
    "https://nsusharks.com/sports/mens-basketball/schedule/2026-27?grid=true": {
        ("men", "West Liberty Christmas Invitational", "Academic, Sports and Recreation Complex", "West Liberty, WV"),
    },
    "https://athletics.biola.edu/sports/mens-basketball/schedule/2026-27?grid=true": {
        ("men", "46th Tom Byron Classic", "Murchison Gymnasium", "Santa Barbara, CA"),
    },
    "https://saintleolions.com/sports/mens-basketball/schedule/2026-27?grid=true": {
        ("men", "Saint Leo Christmas Classic", "Marion Bowman Activities Center", "Saint Leo, FL"),
    },
    "https://daemenwildcats.com/sports/womens-basketball/schedule/2026-27?grid=true": {
        ("women", "Lynn Holiday Classic", "de Hoernle Sports Center", "Boca Raton, FL"),
    },
    "https://lynnfightingknights.com/news/2026/9/24/womens-basketball-lynn-womens-basketball-announces-2026-27-schedule.aspx": {
        ("women", "Lynn Holiday Classic", "de Hoernle Sports Center", "Boca Raton, FL"),
    },
}

# Only the actual basketball calendar of each of the two participants may
# independently support a change to a game's modeled site designation.
PARTICIPANT_CALENDARS = {
    ("men", "alaska-fairbanks"): "https://alaskananooks.com/sports/mens-basketball/schedule/2026-27?grid=true",
    ("men", "american-international"): "https://aicyellowjackets.com/sports/mens-basketball/schedule/2026-27?grid=true",
    ("men", "biola"): "https://athletics.biola.edu/sports/mens-basketball/schedule/2026-27?grid=true",
    ("men", "lubbock-christian"): "https://lcuchaps.com/sports/mens-basketball/schedule/2026-27?grid=true",
    ("men", "michigan-tech"): "https://michigantechhuskies.com/sports/mens-basketball/schedule/2026-27?grid=true",
    ("men", "molloy"): "https://molloylions.com/sports/mens-basketball/schedule/2026-27?grid=true",
    ("men", "nova-southeastern"): "https://nsusharks.com/sports/mens-basketball/schedule/2026-27?grid=true",
    ("men", "point-park"): "https://pointparksports.com/sports/mens-basketball/schedule/2026-27?grid=true",
    ("men", "post"): "https://posteagles.com/sports/mens-basketball/schedule/2026-27?grid=true",
    ("men", "middle-georgia"): "https://mgaknights.com/sports/mens-basketball/schedule/2026-27?grid=true",
    ("men", "palm-beach-atlantic"): "https://pbasailfish.com/sports/mens-basketball/schedule/2026-27?grid=true",
    ("women", "daemen-university"): "https://daemenwildcats.com/sports/womens-basketball/schedule/2026-27?grid=true",
    ("women", "middle-georgia-state-university"): "https://mgaknights.com/sports/womens-basketball/schedule/2026-27?grid=true",
    ("women", "palm-beach-atlantic-university"): "https://pbasailfish.com/sports/womens-basketball/schedule/2026-27?grid=true",
}


def _participant_neutral_urls(gender, row, fixture):
    proofs = row.get("neutral_participant_proofs", {})
    teams = {fixture["away"], fixture["home"]}
    if not isinstance(proofs, dict) or len(teams) != 2 or set(proofs) != teams:
        return []
    urls = []
    for team in sorted(teams):
        proof = proofs[team]
        if not isinstance(proof, dict):
            return []
        url = proof.get("source_url")
        if (proof.get("date") != fixture["date"] or proof.get("role") != "neutral"
                or proof.get("opponent") not in teams - {team}
                or not url or url != PARTICIPANT_CALENDARS.get((gender, team))
                or url not in {row["source_url"], *row.get("corroborating_urls", [])}):
            return []
        urls.append(url)
    return urls if len({secure_url(url).hostname for url in urls}) == 2 else []


EXACT_EVENT_CORROBORATORS = {
    "https://smcathletics.com/sports/mens-basketball/schedule/2026-27?grid=true": {
        PARTICIPANT_CALENDARS[("men", "american-international")],
        PARTICIPANT_CALENDARS[("men", "molloy")],
        "https://dyusaints.com/sports/mens-basketball/schedule/2026-27?grid=true",
    },
    "https://puertoricocollegesportstours.com/game-schedule-d2-1": {
        "https://uvawisecavs.com/sports/womens-basketball/schedule",
        "https://gotiffindragons.com/sports/womens-basketball/schedule/2026-27?grid=true",
        "https://maryvillesaints.com/sports/womens-basketball/schedule/2026-27?grid=true",
        "https://disfrutacarolina.com/descubre-carolina-2/servicios-al-turista-extranjero/",
    },
    "https://fscmocs.com/sports/mens-basketball/schedule/2026-27?grid=true": {
        PARTICIPANT_CALENDARS[("men", "post")],
        PARTICIPANT_CALENDARS[("men", "lubbock-christian")],
        PARTICIPANT_CALENDARS[("men", "michigan-tech")],
    },
    "https://smusaints.com/sports/mens-basketball/schedule/2026-27?grid=true": {
        "https://wildcatsports.com/sports/mens-basketball/schedule/2026-27?grid=true",
        "https://hpusharks.com/sports/mens-basketball/schedule/2026-2027?grid=true",
    },
    "https://nsusharks.com/sports/mens-basketball/schedule/2026-27?grid=true": {
        PARTICIPANT_CALENDARS[("men", "point-park")],
        "https://events.pointpark.edu/event/point-park-university-mens-basketball-vs-nova-southeastern",
    },
    "https://athletics.biola.edu/sports/mens-basketball/schedule/2026-27?grid=true": {
        PARTICIPANT_CALENDARS[("men", "alaska-fairbanks")],
        "https://athletics.westmont.edu/sports/mens-basketball/schedule/2026-27?grid=true",
    },
    "https://saintleolions.com/sports/mens-basketball/schedule/2026-27?grid=true": {
        PARTICIPANT_CALENDARS[("men", "middle-georgia")],
        PARTICIPANT_CALENDARS[("men", "palm-beach-atlantic")],
    },
    "https://daemenwildcats.com/sports/womens-basketball/schedule/2026-27?grid=true": {
        PARTICIPANT_CALENDARS[("women", "palm-beach-atlantic-university")],
        "https://lynnfightingknights.com/news/2026/9/24/womens-basketball-lynn-womens-basketball-announces-2026-27-schedule.aspx",
    },
    "https://lynnfightingknights.com/news/2026/9/24/womens-basketball-lynn-womens-basketball-announces-2026-27-schedule.aspx": {
        PARTICIPANT_CALENDARS[("women", "middle-georgia-state-university")],
        PARTICIPANT_CALENDARS[("women", "palm-beach-atlantic-university")],
    },
}


def _apply_exact_neutral_proof(gender, games, row, outcomes):
    primary = row.get("source_url")
    identity = gender, row.get("tournament"), row.get("arena"), row.get("city")
    source = secure_url(primary)
    allowed = EXACT_EVENT_CORROBORATORS.get(primary, set())
    supporting = [url for url in row.get("corroborating_urls", []) if url in allowed]
    if (not source or identity not in EXACT_NEUTRAL_EVENTS.get(primary, set())
            or not any(secure_url(url).hostname != source.hostname for url in supporting)
            or row.get("neutral") is not True):
        return
    g = games.get(row.get("id"))
    keys = ("id", "date", "away", "home")
    if (not g or any(not row.get(k) or row[k] != g.get(k) for k in keys)
            or g.get("status") != "scheduled" or g.get("conference_game") is True
            or g.get("away_score") is not None or g.get("home_score") is not None):
        return
    if any(other is not g and other.get("date") == g["date"]
           and {other.get("away"), other.get("home")} == {g["away"], g["home"]}
           for other in games.values()):
        outcomes["held_conflicts"] += 1
        return
    value = f"{row['arena']} · {row['city']}"
    old_site = place(g.get("venue"))
    if old_site and old_site != value:
        outcomes["held_conflicts"] += 1
        return

    if not old_site:
        outcomes["venues_confirmed"] += 1
        g.update(venue=value, venue_city=row["city"], venue_source_url=primary,
                 venue_method="Official tournament fixture and venue",
                 venue_facility_source_url=supporting[0],
                 tournament=row["tournament"])

    participants = _participant_neutral_urls(gender, row, g)
    if g.get("neutral") is not True:
        if participants:
            outcomes["site_roles_corrected"] += 1
            g.update(neutral=True,
                     site_designation="Neutral site confirmed by both official school schedules",
                     neutral_source_url=participants[0], neutral_source_urls=participants)
        else:
            # The court is known; this is not enough to change home advantage.
            outcomes["site_roles_held"] += 1


# The participants agree on neutral and Tampa, but neither names the court.
TAMPA_NEUTRAL_PROOF = (
    "https://eckerdtritons.com/sports/mens-basketball/schedule/2026-27?grid=true",
    "https://gonorthwood.com/sports/mens-basketball/schedule/2026-27?grid=true",
)


def _apply_tampa_classic_site(gender, games, outcomes):
    if gender != "men":
        return
    g = games.get("6676206")
    if (not g or (str(g.get("id")), str(g.get("ncaa_id") or g.get("id")), g.get("date"),
                  g.get("away"), g.get("home"), g.get("start_time")) !=
            ("6676206", "6676206", "2026-12-19", "eckerd", "northwood", "6:30 PM ET")
            or g.get("status") not in {"scheduled", "live", "final"}
            or g.get("conference_game") is True or g.get("exhibition") or g.get("result_disputed")):
        return
    if any(other is not g and other.get("date") == g["date"]
           and {other.get("away"), other.get("home")} == {g["away"], g["home"]}
           for other in games.values()):
        outcomes["held_conflicts"] += 1
        return
    city = place(g.get("venue_city"))
    if city and not re.fullmatch(r"Tampa, (?:FL|Fla\.)", city, re.I):
        outcomes["held_conflicts"] += 1
        return
    outcomes["site_roles_corrected"] += int(g.get("neutral") is not True)
    g.update(neutral=True, venue_city="Tampa, FL", tournament="Tampa Classic",
             site_designation="Neutral site confirmed by both official school schedules",
             neutral_source_url=TAMPA_NEUTRAL_PROOF[0], neutral_source_urls=list(TAMPA_NEUTRAL_PROOF),
             reviewed_neutral_site_id="6676206")


def patch_tournament_sites(gender, games, evidence):
    outcomes = Counter()
    if evidence.get("season") != "2026-27":
        return {}
    _apply_tampa_classic_site(gender, games, outcomes)
    for row in evidence.get(gender, []):
        if row.get("proof_type") == "exact_neutral_event":
            _apply_exact_neutral_proof(gender, games, row, outcomes)
            continue
        source = secure_url(row.get("source_url"))
        valid_sources = [u for u in map(secure_url, row.get("corroborating_urls", [])) if u]
        if (not source or source.hostname not in ORGANIZERS
                or not any(v.hostname != source.hostname for v in valid_sources)
                or type(row.get("neutral")) is not bool or not place(row.get("arena"))
                or not place(row.get("city")) or not row.get("tournament")):
            continue
        g = games.get(row["id"])
        if (not g or g.get("status") != "scheduled" or g.get("conference_game") is True
                or g.get("date") not in {row.get("old_date"), row["date"]}
                or (g.get("away"), g.get("home")) != (row["away"], row["home"])
                or g.get("away_score") is not None or g.get("home_score") is not None):
            continue
        if any(other is not g and other.get("date") == row["date"]
               and {other.get("away"), other.get("home")} == {g["away"], g["home"]}
               for other in games.values()):
            outcomes["held_conflicts"] += 1
            continue
        city = row["city"]
        value = f"{row['arena']} · {city}"
        old_site = place(g.get("venue"))
        if old_site and old_site != value and old_site not in row.get("accepted_older_site", []):
            outcomes["held_conflicts"] += 1
            continue
        if g["date"] != row["date"]:
            if not (date(2026,12,1) <= date.fromisoformat(row["date"]) <= date(2027,1,1)
                    and re.fullmatch(r"[1-9][0-9]?:[0-5][0-9] [AP]M ET", row.get("start_time",""))
                    and len({v.hostname for v in valid_sources if v.hostname != source.hostname})>=2):
                outcomes["held_conflicts"] += 1
                continue
            g.update(date=row["date"], start_time=row["start_time"],
                     tipoff_source_url=row["corroborating_urls"][0])
            outcomes["dates_corrected"] += 1
        if g.get("neutral") != row["neutral"]:
            if row["neutral"] is False and len({v.hostname for v in valid_sources})<2:
                outcomes["held_conflicts"] += 1
                continue
            outcomes["site_roles_corrected"] += 1
        if g.get("venue") != value:
            outcomes["venues_confirmed"] += 1
        # These verified sites change venue and home advantage, not the score,
        # source game identity, or conference membership.
        g.update(venue=value, venue_city=city, venue_source_url=row["source_url"],
                 venue_method="Official tournament fixture and venue",
                 venue_facility_source_url=row["corroborating_urls"][0],
                 neutral=row["neutral"], tournament=row["tournament"],
                 site_designation=("Neutral site confirmed by tournament organizer"
                                   if row["neutral"] else "Host school home; both teams confirm"),
                 **({"neutral_source_url":row["source_url"]} if row["neutral"] else {}))
        if not row["neutral"]:
            g.pop("neutral_source_url", None)
            g.pop("neutral_source_urls", None)
        if row.get("start_time") and not g.get("start_time"):
            g["start_time"]=row["start_time"]
    return dict(outcomes)
