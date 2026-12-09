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


def patch_tournament_sites(gender, games, evidence):
    outcomes = Counter()
    if evidence.get("season") != "2026-27":
        return {}
    for row in evidence.get(gender, []):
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
