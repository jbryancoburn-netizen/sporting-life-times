"""Reconcile verified Division II schedule evidence before replaying ratings."""
from collections import Counter
import re


# These importers only attach reciprocal conference calendars after finding
# explicit conference markers. Other school-calendar URLs can cover nonleague games.
MARKED_CALENDARS = {
    "sunshinestateconference.com": {"sunshine state", "sunshine state conference"},
    "rmacsports.org": {"rmac", "rocky mountain athletic conference"},
    "northernsun.org": {"nsic", "northern sun intercollegiate conference"},
    "greatamericanconference.com": {"gac", "great american conference"},
    "northeast10.org": {"ne-10", "northeast 10 conference"},
    "thesiac.com": {"siac", "southern intercol. ath. conf."},
    "glvcsports.com": {"glvc", "great lakes valley conference"},
    "thepacwest.com": {"pacwest", "pacific west conference"},
    "lonestarconference.org": {"lsc", "lone star conference"},
    "greatmidwestsports.com": {"g-mac", "great midwest athletic conference"},
}
CALENDAR = re.compile(r"https://([^/]+)/schedule\.aspx\?schedule=\d+")


def recover_conference_flags(games, teams):
    counts = Counter()
    for game in games.values():
        if (game.get("conference_game") is not None or not game.get("elo_eligible")
                or game.get("neutral") or game.get("exhibition") or game.get("tournament")):
            continue
        away = teams.get(game.get("away"), {})
        home = teams.get(game.get("home"), {})
        league = str(home.get("conference") or "").strip().lower()
        if not league or league != str(away.get("conference") or "").strip().lower():
            continue
        sources = set(game.get("official_schedule_sources") or [])
        hosts = Counter(match.group(1) for source in sources
                        if isinstance(source, str) and (match := CALENDAR.fullmatch(source)))
        if any(count >= 2 and league in MARKED_CALENDARS.get(host, ())
               for host, count in hosts.items()):
            game["conference_game"] = True
            counts[home["conference"]] += 1
    return dict(counts)


def reconcile_verified_gaps(games, evidence):
    counts = Counter()
    for row in evidence.get("aliases", []):
        stale = games.get(row["stale_id"])
        final = games.get(row["final_id"])
        if not final or final.get("status") != "final" or final.get("verified") is not True:
            continue
        if (final.get("away"), final.get("home")) != (row["away"], row["home"]):
            continue
        if final.get("date") not in (row["final_date"], row["official_date"]):
            continue
        if stale:
            if (stale.get("status") != "scheduled" or stale.get("date") != row["stale_date"]
                    or {stale.get("away"), stale.get("home")} != {row["away"], row["home"]}):
                continue
        if any(g not in (stale, final) and g.get("date") == row["official_date"]
               and {g.get("away"), g.get("home")} == {row["away"], row["home"]}
               for g in games.values()):
            continue
        if stale:
            games.pop(row["stale_id"])
            counts["stale_duplicates_removed"] += 1
        tournament = row.get("tournament")
        if tournament:
            final.update(neutral=True, conference_game=False, tournament=tournament["name"],
                         tournament_organizer_id=tournament["id"],
                         tournament_organizer_source=tournament["source"],
                         venue=tournament["venue"])
        if final.get("date") != row["official_date"]:
            final["date"] = row["official_date"]
            final["official_game_date_source_url"] = row["source"]
            counts["final_dates_corrected"] += 1
    for row in evidence.get("updates", []):
        game = games.get(row["id"])
        if not game or game.get("status") != "scheduled":
            continue
        if (game.get("date"), game.get("away"), game.get("home")) != (
                row["date"], row["away"], row["home"]):
            continue
        replacement = row.get("replacement")
        if replacement:
            successor = games.get(replacement)
            replacement_pair = (row.get("replacement_away", row["away"]),
                                row.get("replacement_home", row["home"]))
            if (not successor or successor.get("date") != row["replacement_date"]
                    or (successor.get("away"), successor.get("home")) != replacement_pair):
                continue
            if replacement_pair != (row["away"], row["home"]) and (
                    successor.get("status") != "final" or successor.get("verified") is not True):
                continue
            games.pop(row["id"])
            counts["superseded_fixtures_removed"] += 1
            continue
        game.update(status=row["status"], verified=True, source_url=row["source"],
                    source="verified official university schedule")
        if row["status"] == "final":
            game.update(away_score=row["away_score"], home_score=row["home_score"])
        counts[row["status"]] += 1
    return dict(counts)
