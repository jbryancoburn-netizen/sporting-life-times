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


def reviewed_ncaa_rollover(contest, existing, away, home, evidence):
    """Use a reviewed local date only for one bound NCAA contest and school pair."""
    if not existing or contest.get("source_provider") != "NCAA official GraphQL":
        return contest
    ident = contest.get("id")
    row = evidence.get(ident)
    if (not row or existing.get("id") != ident or existing.get("ncaa_id") != ident
            or (away, home) != (row["away"], row["home"])
            or (existing.get("away"), existing.get("home")) != (away, home)
            or contest.get("date") != row["ncaa_date"]
            or existing.get("date") != row["local_date"]
            or contest.get("status") != "final"
            or [contest.get("away_score"), contest.get("home_score")] != row["official_score"]):
        return contest
    return {**contest, "date": row["local_date"],
            "reviewed_rollover_source_urls": row["evidence"]}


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
            if row.get("keep_ncaa_alias") and final.get("ncaa_id") == stale.get("ncaa_id") == row["stale_id"]:
                final["game_id_aliases"] = list(dict.fromkeys([
                    *(final.get("game_id_aliases") or []), row["stale_id"]]))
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
            if "replacement_final_scores" in row and (
                    successor.get("status") != "final" or successor.get("verified") is not True
                    or [successor.get("away_score"), successor.get("home_score")]
                        != row["replacement_final_scores"]):
                continue
            if row.get("keep_ncaa_alias") and successor.get("ncaa_id") == game.get("ncaa_id") == row["id"]:
                successor["game_id_aliases"] = list(dict.fromkeys([
                    *(successor.get("game_id_aliases") or []), row["id"]]))
            if row.get("calendar_alias") and replacement_pair == (row["away"], row["home"]):
                successor["game_id_aliases"] = list(dict.fromkeys([
                    *(successor.get("game_id_aliases") or []), row["id"]]))
                sources = row.get("confirm_league_sources", [])
                if len(set(sources)) >= 2 and successor.get("conference_game") is None and not successor.get("neutral"):
                    successor["conference_game"] = True
                    successor["conference_game_sources"] = sources
            games.pop(row["id"])
            counts["superseded_fixtures_removed"] += 1
            continue
        game.update(status=row["status"], verified=True, source_url=row["source"],
                    source="verified official university schedule")
        if row["status"] == "final":
            game.update(away_score=row["away_score"], home_score=row["home_score"])
        counts[row["status"]] += 1
    for row in evidence.get("wrong_day_schedules", []):
        stale = games.get(row["id"])
        if (not stale or stale.get("status") != "scheduled" or stale.get("date") != row["stale_date"]
                or any(stale.get(k) != row[k] for k in ("away", "home"))
                or len(set(row.get("evidence", []))) < 2):
            continue
        matches = [g for g in games.values() if g.get("date") == row["official_date"]
                   and all(g.get(k) == row[k] for k in ("away", "home"))
                   and g.get("ncaa_id") in (None, row["id"])]
        if len(matches) != 1:
            continue
        current = matches[0]
        current["ncaa_id"] = row["id"]
        current["game_id_aliases"] = list(dict.fromkeys([
            *(current.get("game_id_aliases") or []), row["id"]]))
        games.pop(row["id"])
        counts["wrong_day_schedules_removed"] += 1
    for row in evidence.get("unsupported_schedule_rows", []):
        game = games.get(row["id"])
        if (not game or game.get("status") not in ("scheduled", "unverified")
                or game.get("verified") is True
                or any(game.get(side+"_score") is not None for side in ("away", "home"))
                or any(game.get(k) != row[k] for k in ("date", "away", "home"))
                or len(set(row.get("evidence", []))) < 2):
            continue
        del games[row["id"]]
        counts["unsupported_schedule_rows_quarantined"] += 1
    for row in evidence.get("false_membership_finals", []):
        from urllib.parse import urlsplit
        game=games.get(row["id"])
        sources=row.get("evidence", [])
        hosts={urlsplit(u).hostname for u in sources
               if isinstance(u,str) and u.startswith("https://") and urlsplit(u).hostname}
        # A separate official team proved the NCAA source mislabeled the opponent.
        # Only remove this exact verified final; no unsupported outside result is created.
        if (not game or game.get("status") != "final" or game.get("verified") is not True
                or str(game.get("ncaa_id") or "") != row["id"] or len(hosts)<2
                or not row.get("actual_home") or row["actual_home"] == game["home"]
                or any(game.get(k) != row[k] for k in ("date", "away", "home", "home_score", "away_score"))):
            continue
        del games[row["id"]]
        counts["false_membership_finals_removed"] += 1
    for row in evidence.get("phantom_finals", []):
        wrong, correct = games.get(row["id"]), games.get(row["canonical_id"])
        result_fields=("away","home","away_score","home_score")
        if (not wrong or not correct or wrong.get("date")!=row["date"]
                or correct.get("date")!=row["date"] or wrong.get("status")!="final"
                or correct.get("status")!="final" or correct.get("verified") is not True
                or any(wrong[k]!=row[k] or correct[k]!=row["canonical_"+k] for k in result_fields)
                or len(set(row.get("evidence", []))) < 2):
            continue
        del games[row["id"]]
        counts["phantom_finals_removed"] += 1
    for row in evidence.get("officially_deleted_finals", []):
        from urllib.parse import urlsplit
        ident = row.get("id")
        game = games.get(ident)
        school_sources = row.get("school_schedule_urls", [])
        source_hosts = {u.hostname for raw in school_sources if isinstance(raw, str)
                        and (u := urlsplit(raw)).scheme == "https" and u.hostname
                        and "/sports/mens-basketball/schedule/2026-27" in u.path}
        # The scoreboard itself deleted the ID, and both actual teams independently
        # omit this contest. Keep the evidence in the review registry, not in Elo.
        if (not game or not re.fullmatch(r"[0-9]+", ident or "") or
                game.get("status") != "final" or game.get("verified") is not True or
                str(game.get("ncaa_id")) != ident or
                game.get("source_url") != f"https://www.ncaa.com/game/{ident}" or
                row.get("deleted_contest_source_url") != f"https://ncaa-api.henrygd.me/game/{ident}" or
                row.get("official_game_state") != "D" or row.get("official_status_code") != "deleted" or
                len(source_hosts) < 2 or
                any(row.get(k) != game.get(k) for k in ("date","away","home","away_score","home_score"))):
            continue
        del games[ident]
        counts["officially_deleted_finals_quarantined"] += 1
    # Reviewed NCAA schedule rows with reversed hosting. Keep the
    # original contest key and never apply a schedule-only correction to finals.
    reviewed = {
        "6665352": (
            "2027-01-07", "st-edward-s", "eastern-new-mexico",
            "Recreation and Athletics Center", "Austin, TX",
            "https://gohilltoppers.com/sports/mens-basketball/schedule/2026-27?grid=true",
            "https://goeasternathletics.com/sports/mens-basketball/schedule/2026-27?grid=true",
            "https://lonestarconference.org/schedule.aspx?schedule=4712",
        ),
        "6665912": (
            "2027-01-07", "cal-state-stanislaus", "cal-state-san-bernardino",
            "Ed & Bertha Fitzpatrick Arena", "Turlock, CA",
            "https://warriorathletics.com/sports/mens-basketball/schedule/2026-27?grid=true",
            "https://csusbathletics.com/sports/mens-basketball/schedule/2026-27?grid=true",
            "https://goccaa.org/schedule.aspx?schedule=5209",
        ),
        "6658966": (
            "2027-01-06", "west-virginia-state-university", "davis-elkins-college",
            "Walker Convocation Center", "Institute, WV",
            "https://wvsuyellowjackets.com/sports/womens-basketball/schedule",
            "https://senatornation.com/sports/womens-basketball/schedule/2026-27?grid=true",
            "https://mountaineast.org/schedule.aspx?schedule=3725",
        ),
    }
    for ident in evidence.get("reviewed_official_home_swap_ids", []):
        proof = reviewed.get(ident)
        game = games.get(ident)
        if not proof or not game:
            continue
        day, wrong_away, wrong_home, arena, city, host, visitor, league = proof
        if (game.get("id") != ident or game.get("ncaa_id") != ident
                or game.get("source_url") != f"https://www.ncaa.com/game/{ident}"
                or game.get("status") != "scheduled" or game.get("neutral")
                or game.get("away_score") is not None or game.get("home_score") is not None
                or (game.get("date"), game.get("away"), game.get("home"))
                    != (day, wrong_away, wrong_home)
                or game.get("venue")
                or sum(g.get("date") == day and
                       {g.get("away"), g.get("home")} == {wrong_away, wrong_home}
                       for g in games.values()) != 1):
            continue
        game.update(away=wrong_home, home=wrong_away, conference_game=True,
                    conference_game_sources=[host, visitor, league],
                    venue=f"{arena} · {city}", venue_city=city,
                    venue_source_url=host, venue_corroboration_url=visitor,
                    venue_method="Named court and host confirmed by official schedules",
                    venue_source_role="home",
                    site_designation="Host verified by both official team or conference schedules",
                    site_designation_source_urls=[host, visitor, league])
        counts["reviewed_official_home_swaps_applied"] += 1
    for row in evidence.get("reviewed_home_swaps", []):
        from urllib.parse import urlsplit
        ident = row.get("id")
        game = games.get(ident)
        schedule = [u for u in row.get("conference_schedule_urls", []) if isinstance(u,str)]
        notice = row.get("school_notice_url") or ""
        expected = ("date", "away", "home", "away_score", "home_score", "status")
        if (not game or not re.fullmatch(r"[0-9]+",ident or "") or game.get("conference_game") is not True
                or game.get("neutral") or game.get("source_url") != f"https://www.ncaa.com/game/{ident}"
                or not notice.startswith("https://pbasailfish.com/news/2026/11/16/")
                or len(set(schedule))!=2 or not all((m:=CALENDAR.fullmatch(u)) and
                    m.group(1)=="sunshinestateconference.com" for u in schedule)
                or any(row.get(k)!=game.get(k) for k in expected)
                or (game["status"]=="final" and game.get("verified") is not True)
                or (game["status"]=="scheduled" and any(game.get(k) is not None for k in ("away_score","home_score")))
                or game["status"] not in ("final","scheduled")):
            continue
        tip = row.get("new_tipoff")
        if tip and not re.fullmatch(r"[1-9][0-9]?:[0-5][0-9] [AP]M ET",tip):
            continue
        game.update(away=game["home"], home=game["away"], away_score=game.get("home_score"),
                    home_score=game.get("away_score"), venue_city=row["venue_city"],
                    site_designation="Host changed; verified by the school and both official conference calendars",
                    site_designation_source_urls=[notice,*schedule])
        if row.get("venue"):
            game.update(venue=row["venue"],venue_method="Exact site named in official school relocation notice",
                        venue_source_url=notice,venue_source_role="home")
        elif str(game.get("venue") or "").endswith(" · West Palm Beach, FL"):
            # Do not present the old host’s arena after switching to Tampa.
            game.update(venue="",venue_source_url=None,venue_method=None)
        if tip:
            game.update(start_time=tip,tipoff_source_url=schedule[0])
        counts["reviewed_home_swaps_applied"] += 1
    # Correct only the two reviewed NCAA tips, not dates, sides, or results.
    official_tipoffs = {
        "6662134": (
            "2026-12-12", "converse", "lincoln-mo", "12:00 PM ET", "1:00 PM ET",
            "https://glvcsports.com/schedule.aspx?schedule=6691",
            "https://lubluetigers.com/sports/mens-basketball/schedule/2026-27?grid=true",
            "https://govalkyries.com/schedule.aspx?path=mbball&season=2026-2027",
        ),
        "6656556": (
            "2027-01-06", "university-of-south-carolina-aiken", "columbus-state-university",
            "12:00 AM ET", "5:30 PM ET",
            "https://csucougars.com/sports/womens-basketball/schedule/2026-27?grid=true",
            "https://pacersports.com/sports/womens-basketball/schedule/2026-27?grid=true",
        ),
    }
    for ident in evidence.get("reviewed_tipoff_correction_ids", []):
        proof = official_tipoffs.get(ident)
        game = games.get(ident)
        if not proof or not game:
            continue
        day, away, home, old_tip, new_tip, *sources = proof
        if (game.get("id") != ident or game.get("ncaa_id") != ident
                or game.get("source_url") != f"https://www.ncaa.com/game/{ident}"
                or game.get("status") != "scheduled"
                or game.get("away_score") is not None or game.get("home_score") is not None
                or (game.get("date"), game.get("away"), game.get("home"), game.get("start_time"))
                    != (day, away, home, old_tip)
                or sum(g.get("date") == day and {g.get("away"), g.get("home")} == {away, home}
                       for g in games.values()) != 1):
            continue
        game.update(start_time=new_tip, tipoff_source_url=sources[0], tipoff_source_urls=sources)
        counts["reviewed_tipoff_corrections_applied"] += 1
    changed_tipoffs = apply_verified_tipoff_clocks(games, evidence.get("verified_tipoffs", []))
    if changed_tipoffs:
        counts["official_tipoffs"] = changed_tipoffs
    return dict(counts)


def apply_verified_tipoff_clocks(games, evidence):
    """Apply reciprocal schedule clocks without altering final scores or fixture identity."""
    from urllib.parse import urlsplit

    clock = re.compile(r"(?:[1-9]|1[0-2]):[0-5][0-9] [AP]M ET")
    changed = 0
    for row in evidence:
        sources = row.get("evidence", [])
        source_hosts = set()
        for raw in sources:
            if not isinstance(raw, str):
                continue
            url = urlsplit(raw)
            if (url.scheme == "https" and url.hostname and not (url.username or url.password)
                    and re.search(r"/sports/(?:mens|womens)-basketball/schedule/2026-27$", url.path)):
                source_hosts.add(url.hostname.removeprefix("www."))
        ident = row["ncaa_id"]
        previous, corrected = row["old_tipoff"], row["tipoff"]
        if (len(source_hosts) < 2 or not re.fullmatch(r"[1-9][0-9]{6}", ident)
                or not clock.fullmatch(corrected)
                or (previous not in ("", "TBA") and not clock.fullmatch(previous))):
            continue
        candidates = [g for g in games.values() if str(g.get("ncaa_id") or g.get("id")) == ident]
        if len(candidates) != 1:
            continue
        game = candidates[0]
        pair = {row["away"], row["home"]}
        if (game.get("status") not in ("scheduled", "live", "final")
                or (game.get("status") == "final" and game.get("verified") is not True)
                or (game.get("date"), game.get("away"), game.get("home")) != (row["date"], row["away"], row["home"])
                or len(pair) != 2
                or (game.get("start_time") or "") not in (previous, corrected)
                or sum(g.get("date") == row["date"] and {g.get("away"), g.get("home")} == pair
                       for g in games.values()) != 1):
            continue
        if game.get("start_time") != corrected:
            changed += 1
        game.update(start_time=corrected, tipoff_source_url=sources[0], tipoff_source_urls=sources)
        if game.get("status") == "scheduled":
            game["fixture_verified"] = True
        if clock.fullmatch(previous) and previous != corrected:
            # This is a misreported clock, not a rescheduling, and the
            # previous clock is needed to validate existing pre-tip receipts.
            game["tipoff_corrected_from"] = previous
    return changed


def apply_verified_league_labels(games, teams, evidence):
    """Set league flags from specific official marked fixtures, never team names alone."""
    changed = 0
    by_ncaa_id = {}
    for game in games.values():
        ident = str(game.get("ncaa_id") or game.get("id") or "")
        if re.fullmatch(r"[1-9][0-9]{6}", ident):
            by_ncaa_id.setdefault(ident, []).append(game)
    for row in (evidence.get("conference_labels", []) + evidence.get("nonconference_labels", [])):
        game = games.get(row["id"])
        if row.get("ncaa_id"):
            # A final may be published under a school-calendar key or the
            # permanent NCAA key. Never pick arbitrarily when both survive.
            candidates = by_ncaa_id.get(row["ncaa_id"], [])
            if len(candidates) != 1 or (game is not None and game is not candidates[0]):
                continue
            game = candidates[0]
        sources = row.get("evidence", [])
        label = row.get("conference_game", True)
        if (not game or (label is True and game.get("conference_game") is not None)
                or (label is False and game.get("conference_game") is not True)
                or game.get("elo_eligible") is not True or game.get("neutral")
                or game.get("exhibition") or game.get("tournament")
                or game.get("status") not in ("scheduled", "live", "final")
                or any(game.get(k) != row[k] for k in ("date", "away", "home"))
                or not row.get("league") or len(set(sources)) < 2
                or any(not url.startswith("https://") for url in sources)):
            continue
        sides = [teams.get(game[key], {}) for key in ("away", "home")]
        if not all(t.get("conference") == row["league"] and t.get("d2_confirmed") is True
                   and not t.get("not_eligible_for_dii_elo") for t in sides):
            continue
        if "away_score" in row and any(game.get(k) != row[k] for k in ("away_score", "home_score")):
            continue
        game["conference_game"] = label
        game["conference_game_sources"] = sources
        changed += 1
    return changed


def apply_confirmed_schedule_fixtures(games, teams, evidence, today):
    """Add exact future two-school confirmations, or an exact official reschedule."""
    from datetime import date
    added = changed = held = 0
    for row in evidence.get("upcoming", []):
        date_text = row["date"]
        hosts = [teams.get(row[key], {}) for key in ("away", "home")]
        sources = row.get("evidence", [])
        raw_id = row.get("ncaa_id")
        if (not date(2026,11,1) <= date.fromisoformat(date_text) <= date(2027,4,12)
                or date_text < today.isoformat() or not isinstance(raw_id, str)
                or not re.fullmatch(r"[1-9][0-9]{6}", raw_id)
                or row["away"] == row["home"] or len(set(sources)) < 2
                or any(not url.startswith("https://") for url in sources)
                or not all(t.get("d2_confirmed") is True and not t.get("not_eligible_for_dii_elo")
                           for t in hosts)):
            held += 1
            continue
        sides = row["away"], row["home"]
        prior = [g for k,g in games.items() if raw_id in (k,g.get("ncaa_id"))]
        exact = [g for g in games.values() if g.get("date") == date_text
                 and {g.get("away"),g.get("home")} == set(sides)]
        if len(exact) > 1 or len(prior) > 1:
            held += 1
            continue
        game = exact[0] if exact else None
        if prior and (game is None or prior[0] is not game):
            # Only a pinned, exact old date/ID can be moved; no fuzzy date joins.
            old = prior[0]
            if (game is not None or old.get("date") != row.get("old_date")
                    or old.get("status") != "scheduled" or
                    (old.get("away"),old.get("home")) != sides or old.get("neutral")):
                held += 1
                continue
            game = old
            game["date"] = date_text
            changed += 1
        if game is None and row.get("old_date"):
            # A school-importer key need not have acquired the NCAA ID yet.
            olds = [g for g in games.values() if g.get("date") == row["old_date"]
                    and (g.get("away"),g.get("home")) == sides and not g.get("neutral")]
            if len(olds) != 1 or olds[0].get("status") != "scheduled" or olds[0].get("ncaa_id") not in (None, raw_id):
                held += 1
                continue
            game = olds[0]
            game["date"] = date_text
            game["ncaa_id"] = raw_id
            game["game_id_aliases"] = list(dict.fromkeys([*(game.get("game_id_aliases") or []), raw_id]))
            changed += 1
        if game is None:
            game = games[raw_id] = {
                "id":raw_id,"ncaa_id":raw_id,"date":date_text,"away":sides[0],"home":sides[1],
                "status":"scheduled","away_score":None,"home_score":None,"elo_eligible":True,
                "verified":True,"neutral":False,"source":"Reciprocal official DII school schedules",
                "source_url":sources[0]}
            added += 1
        if (game.get("away"),game.get("home")) != sides or game.get("neutral"):
            continue
        game["official_schedule_sources"] = sorted(set((game.get("official_schedule_sources") or []) + sources))
        if row.get("venue") and not game.get("venue"):
            game["venue"] = row["venue"]
            game["venue_source_url"] = sources[-1]
        if row.get("start_time") and (not game.get("start_time") or row.get("old_date")):
            game["start_time"] = row["start_time"]
            game["tipoff_source_url"] = sources[0]
        if row.get("conference_game") is True and game.get("conference_game") is None:
            if hosts[0].get("conference") and hosts[0].get("conference") == hosts[1].get("conference"):
                game["conference_game"] = True
                game["conference_game_sources"] = sources
    return dict(added=added,rescheduled=changed,held=held)


def apply_reviewed_school_fixtures(games, teams, evidence, today):
    """Add independently verified games even without an NCAA game ID.

    League status is explicit and can remain unconfirmed when source markers
    disagree. A neutral fixture requires a separate official host/site source.
    An incorrect existing listing is never aliased to a different opponent.
    """
    from datetime import date
    from urllib.parse import urlsplit

    def independent_hosts(urls):
        if not isinstance(urls, list) or not all(isinstance(u, str) for u in urls):
            return set()
        parsed = [urlsplit(u) for u in urls]
        if any(u.scheme != "https" or not u.hostname or u.username or u.password for u in parsed):
            return set()
        return {u.hostname.removeprefix("www.") for u in parsed}

    counts = {"added": 0, "matched": 0, "unsupported_ncaas_removed": 0, "held": 0}
    for row in evidence.get("school_upcoming", []):
        away, home, day = (row[k] for k in ("away", "home", "date"))
        sources = row.get("evidence", [])
        clock = row.get("start_time")
        league = row.get("league")
        conference = row.get("conference_game", True)
        neutral = row.get("neutral", False)
        neutral_url = row.get("neutral_site_source_url")
        gid = row.get("id", "")
        if (away == home or not isinstance(gid, str)
                or type(neutral) is not bool
                or (conference is not None and type(conference) is not bool)
                or (conference is True and (not league or neutral))
                or (neutral and (len(independent_hosts(sources)) < 3 or neutral_url not in sources))
                or not re.fullmatch(r"d2schoolgrid-2026-(?:men|women)-" +
                    re.escape(f"{away}-{day}-{home}"), gid)
                or not date(2026,11,1) <= date.fromisoformat(day) <= date(2027,4,12)
                or len(independent_hosts(sources)) < 2
                or (clock and not re.fullmatch(r"(?:[1-9]|1[0-2]):[0-5][0-9] [AP]M ET", clock))
                or not all(teams.get(t, {}).get("d2_confirmed") is True
                           and not teams[t].get("not_eligible_for_dii_elo")
                           and (conference is not True or teams[t].get("conference") == league)
                           for t in (away, home))):
            counts["held"] += 1
            continue
        matches = [g for g in games.values() if g.get("date") == day
                   and {g.get("away"), g.get("home")} == {away, home}]
        game = matches[0] if len(matches) == 1 else None
        if (len(matches) > 1 or (gid in games and games[gid] is not game)
                or (game and ((not neutral and (game.get("away"), game.get("home")) != (away, home))
                              or bool(game.get("neutral")) != neutral
                              or game.get("status") not in ("scheduled", "final", "live")
                              or (conference is not None and game.get("conference_game") is not None
                                  and game.get("conference_game") is not conference)))
                or (game is None and day < today.isoformat())):
            counts["held"] += 1
            continue

        rejected = None
        if old := row.get("reject_wrong_opponent"):
            if neutral or conference is not True:
                counts["held"] += 1
                continue
            old_id = old.get("id")
            rematch_id = old.get("true_fixture_id")
            r = games.get(rematch_id, {})
            rejected = games.get(old_id)
            if (not re.fullmatch(r"[1-9][0-9]{6}", old_id or "")
                    or not re.fullmatch(r"[1-9][0-9]{6}", rematch_id or "")
                    or old_id == rematch_id or old.get("rejected_home") in (None, away, home)
                    or len(independent_hosts(sources)) < 3
                    or old.get("true_fixture_date", "") <= day
                    or (r.get("date"), r.get("away"), r.get("home")) != (
                        old.get("true_fixture_date"), away, old.get("rejected_home"))
                    or r.get("ncaa_id") not in (None, rematch_id)
                    or r.get("status") not in ("scheduled", "live", "final")
                    or (rejected is not None and (rejected.get("id") != old_id
                        or rejected.get("ncaa_id") != old_id
                        or rejected.get("source_url") != f"https://www.ncaa.com/game/{old_id}"
                        or rejected.get("date") != day or rejected.get("away") != away
                        or rejected.get("home") != old.get("rejected_home")
                        or rejected.get("status") != "scheduled" or rejected.get("neutral")
                        or any(rejected.get(side+"_score") is not None for side in ("away", "home"))))):
                counts["held"] += 1
                continue
        if game is None:
            game = games[gid] = {
                "id": gid, "date": day, "away": away, "home": home,
                "status": "scheduled", "away_score": None, "home_score": None,
                "elo_eligible": True, "verified": True, "neutral": neutral,
                "source": "Independently verified DII school and conference schedules",
                "source_url": sources[0],
            }
            counts["added"] += 1
        else:
            counts["matched"] += 1
        game["official_schedule_sources"] = sorted(set(game.get("official_schedule_sources") or []).union(sources))
        if neutral:
            game.setdefault("neutral_source_url", neutral_url)
            if row.get("tournament"):
                game.setdefault("tournament", row["tournament"])
        if game.get("conference_game") is None and conference is not None:
            game["conference_game"] = conference
            game["conference_game_sources"] = sources
        if game.get("conference_game") is None and row.get("conference_status_note"):
            game.setdefault("conference_status_note", row["conference_status_note"])
        if not game.get("start_time") and row.get("tipoff_status_note"):
            game.setdefault("tipoff_status_note", row["tipoff_status_note"])
        if clock and not game.get("start_time"):
            game["start_time"] = clock
            game["tipoff_source_url"] = sources[0]
        if (not game.get("venue") and row.get("venue")
                and row.get("venue_source_url") in sources):
            game["venue"] = row["venue"]
            game["venue_source_url"] = row["venue_source_url"]
        if rejected is not None:
            del games[old_id]
            counts["unsupported_ncaas_removed"] += 1
    return counts
