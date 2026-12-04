#!/usr/bin/env python3
"""Copy ONLY verified 2026-27 D-I finals into the two independent team calendars.

Never use a schedule to create a RETRO result. Preserve school-provided fixtures,
venues, broadcast details, tipoffs, and non-D-I results. Re-running is idempotent.
"""
import argparse
import json
from collections import defaultdict
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"


def read(path):
    return json.loads(path.read_text(encoding="utf-8"))


def write_if_changed(path, obj, check=False):
    contents = json.dumps(obj, ensure_ascii=False, indent=2) + "\n"
    if path.read_text(encoding="utf-8") == contents:
        return False
    if not check:
        path.write_text(contents, encoding="utf-8")
    return True


def verified_team_name(team):
    """Use a verified crosswalk label even when ESPN's display name is absent.

    The crosswalk includes source-backed full team names for schools without
    an ESPN label. Do not fabricate or silently publish an unnamed opponent.
    """
    for field in ("espn_name", "full_team_name", "name"):
        value = team.get(field)
        if isinstance(value, str) and value.strip():
            return value.strip()
    raise ValueError("Verified MBB team has no display name: " + str(team.get("id")))


def score_valid(game):
    a, h = game.get("away_score"), game.get("home_score")
    return (isinstance(a, int) and not isinstance(a, bool) and
            isinstance(h, int) and not isinstance(h, bool) and
            a > 0 and h > 0 and a != h)


def day_delta(a, b):
    try:
        return abs((date.fromisoformat(str(a)[:10]) -
                    date.fromisoformat(str(b)[:10])).days)
    except ValueError:
        return 999



# Source-verified school box IDs, not fuzzy opponent names. Each record is
# scoped to the school, date and ESPN matchup so unrelated games stay untouched.
# https://nsuspartans.com/sports/mens-basketball/stats/2026-27
MEN_SCHOOL_FINALS = {
    ("2450", "401925898"): ("2026-11-29", "7982", "264", "Univ. of Washington", 59, 68),
    ("2450", "401917553"): ("2026-12-01", "7983", "2547", "Univ. of Seattle", 38, 89),
}


def reconcile_school_final(events, final, team_id, opponent_id):
    event_id = str(final["id"]).removeprefix("espn:")
    evidence = MEN_SCHOOL_FINALS.get((team_id, event_id))
    if not evidence:
        return False
    day, source_game_id, verified_opponent, label, away_score, home_score = evidence
    if (final.get("date"), opponent_id, final.get("away_score"), final.get("home_score")) != (
            day, verified_opponent, away_score, home_score):
        return False

    def sides(event):
        return (event.get("competitions") or [{}])[0].get("competitors", [])

    school = [event for event in events
              if event.get("official_source") is True and event.get("site_verified") is True
              and event.get("neutralSite") is False and str(event.get("date", ""))[:10] == day
              and str(event.get("source_game_id")) == source_game_id
              and event.get("school_source_url", "").startswith("https://nsuspartans.com/")]
    if len(school) != 1:
        return False
    event = school[0]
    school_sides = sides(event)
    home = [x for x in school_sides if x.get("homeAway") == "home"]
    away = [x for x in school_sides if x.get("homeAway") == "away"]
    if (len(school_sides) != 2 or len(home) != 1 or len(away) != 1
            or str(away[0]["team"].get("id")) != team_id
            or home[0]["team"].get("displayName") != label
            or str(home[0]["team"].get("id") or "") not in ("", opponent_id)):
        return False
    other = [e for e in events if e is not event and
             str(e.get("id", "")).removeprefix("espn:") == event_id]
    if len(other) > 1:
        return False
    if other:
        duplicate = other[0]
        expected_scores = {team_id: str(away_score), opponent_id: str(home_score)}
        if (duplicate.get("date_time_placeholder") is not True
                or duplicate.get("retro_verified_final") != final["id"]
                or str(duplicate.get("date", ""))[:10] != day
                or len(sides(duplicate)) != 2
                or {str(x["team"].get("id")): str(x.get("score"))
                    for x in sides(duplicate)} != expected_scores):
            return False
        events.remove(duplicate)
    if str(event.get("id")) == event_id and str(home[0]["team"].get("id")) == opponent_id:
        return bool(other)
    event.setdefault("school_schedule_event_id", event["id"])
    event["id"] = event_id
    home[0]["team"]["id"] = opponent_id
    if not home[0]["team"].get("logo"):
        home[0]["team"]["logo"] = f"https://a.espncdn.com/i/teamlogos/ncaa/500/{opponent_id}.png"
    return True

def men(check=False):
    ratings = read(DATA / "ncaam-2026-27-retro-primary.json")
    cross = read(DATA / "ncaam-2026-27-espn-team-crosswalk.json")
    if ratings.get("season") != "2026-27" or ratings.get("starting_elo") != 1500 or len(ratings.get("rankings", [])) != 365:
        raise ValueError("Refusing incomplete men's RETRO snapshot")
    pairs = {str(x["id"]): x for x in cross["teams"] if x.get("espn_id")}
    by_team = defaultdict(list)
    for final in ratings.get("events", []):
        if not score_valid(final) or not str(final.get("id", "")).startswith("espn:"):
            continue
        away, home = pairs.get(str(final.get("away_id"))), pairs.get(str(final.get("home_id")))
        if not away or not home or day_delta(final.get("date"), "2026-11-01") > 180:
            continue
        for team, opponent in ((away, home), (home, away)):
            by_team[str(team["espn_id"])].append((final, team, opponent))
    changed_files = appended = updated = conflicts = 0
    for team_id, fixtures in by_team.items():
        path = DATA / "mbb-schedules-2026-27" / (team_id + ".json")
        if not path.exists():
            raise ValueError("Missing men's calendar for ESPN team " + team_id)
        doc = read(path)
        if doc.get("season") != "2026-27" or str(doc.get("espn_team_id")) != team_id:
            raise ValueError("Men's schedule identity mismatch " + team_id)
        events = doc.get("events")
        if not isinstance(events, list):
            raise ValueError("Men's schedule is not an event list " + team_id)
        dirty = False
        for final, team, opponent in fixtures:
            event_id = str(final["id"]).removeprefix("espn:")
            other_id = str(opponent["espn_id"])
            dirty |= reconcile_school_final(events, final, team_id, other_id)
            matches = []
            for event in events:
                sides = (event.get("competitions") or [{}])[0].get("competitors", [])
                ids = {str(side.get("team", {}).get("id")) for side in sides}
                if ids != {team_id, other_id}:
                    continue
                if str(event.get("id", "")).removeprefix("espn:") == event_id or day_delta(event.get("date"), final.get("date")) <= 1:
                    matches.append(event)
            if len(matches) > 1:
                conflicts += 1
                continue
            if matches:
                event = matches[0]
                sides = event["competitions"][0]["competitors"]
                for side in sides:
                    want = int(final["home_score"] if str(side["team"]["id"]) == str(pairs[str(final["home_id"])]["espn_id"]) else final["away_score"])
                    old = side.get("score")
                    if event.get("status", {}).get("type", {}).get("completed") and old is not None and str(old).isdigit() and int(old) != want:
                        # Only an independently certified source result for the
                        # same exact ESPN event may correct a stale final on
                        # BOTH team schedules. Other disputes still fail closed.
                        if not (final.get("score_certified") is True and
                                (str(event.get("id", "")).removeprefix("espn:") == event_id or
                                 str(event.get("retro_verified_final", "")) == str(final["id"]))):
                            raise ValueError("Conflicting already final school score for " + event_id)
                    if old != want:
                        side["score"] = want
                        dirty = True
                if event.get("status", {}).get("type", {}).get("completed") is not True:
                    event["status"] = {"type": {"state": "post", "completed": True}}
                    dirty = True
                if not event.get("retro_verified_final"):
                    event["retro_verified_final"] = final["id"]
                    dirty = True
                updated += 1
            else:
                home = pairs[str(final["home_id"])]
                away = pairs[str(final["away_id"])]
                # Noon ET is a DATE-ONLY storage sentinel, NEVER a published tipoff.
                event = {
                    "id": event_id, "date": final["date"] + "T12:00:00-05:00",
                    "date_time_placeholder": True,
                    "name": verified_team_name(away) + " at " + verified_team_name(home),
                    "neutralSite": bool(final.get("neutral")),
                    "site_verified": bool(final.get("site_verified")),
                    "retro_verified_final": final["id"],
                    "status": {"type": {"state": "post", "completed": True}},
                    "competitions": [{"competitors": [
                        {"homeAway": "home", "team": {"id": str(home["espn_id"]), "displayName": verified_team_name(home)}, "score": final["home_score"]},
                        {"homeAway": "away", "team": {"id": str(away["espn_id"]), "displayName": verified_team_name(away)}, "score": final["away_score"]},
                    ]}],
                }
                events.append(event)
                appended += 1
                dirty = True
        if dirty:
            events.sort(key=lambda x: str(x.get("date", "")))
            if write_if_changed(path, doc, check):
                changed_files += 1
    return {"men_files": changed_files, "men_added": appended,
            "men_matched": updated, "men_ambiguous": conflicts}


def women(check=False):
    ratings = read(DATA / "ncaaw-2026-27-retro-primary.json")
    finals = read(DATA / "ncaaw-2026-27-verified-games.json")
    teams = read(DATA / "ncaaw-2026-27-teams.json")
    path = DATA / "ncaaw-schedules-2026-27.json"
    doc = read(path)
    if (ratings.get("gender") != "women" or ratings.get("starting_elo") != 1500 or
        len(ratings.get("rankings", [])) != 363 or doc.get("gender") != "women" or
        finals.get("season") != "2026-27"):
        raise ValueError("Refusing incomplete women-only final or schedule sources")
    names = {str(t["team_id"]): t["team"] for t in teams["teams"]}
    changed = added = updated = 0
    conflicts = []
    from apply_wbb_official_replacements import apply
    changed += apply(doc, finals, names, DATA)
    for g in finals.get("games", []):
        if g.get("status") != "final" or not score_valid(g):
            continue
        home, away = str(g.get("home_id")), str(g.get("away_id"))
        if home not in names or away not in names or home == away:
            continue  # Keep D-I-only RETRO separate from non-D-I games.
        for team_id, opponent_id, site in ((home, away, "home"), (away, home, "away")):
            schedule = doc.get("teams", {}).get(team_id)
            if schedule is None:
                raise ValueError("Missing women team calendar " + team_id)
            games = schedule["games"]
            found = [e for e in games if str(e.get("id")) == str(g["id"])]
            if len(found) > 1:
                conflicts.append({"game_id": str(g["id"]), "team_id": team_id, "reason": "duplicate schedule game ID"})
                continue
            if found:
                event = found[0]
                same = str(event.get("home_id")) == home and str(event.get("away_id")) == away
                flipped = (str(event.get("home_id")) == away and
                           str(event.get("away_id")) == home and
                           g.get("status") == "final")
                if (not (same or flipped) or
                    str(event.get("opponent_id")) != opponent_id or
                    day_delta(event.get("date"), g.get("date")) > 2):
                    conflicts.append({"game_id": str(g["id"]), "team_id": team_id, "reason": "different teams or date",
                                      "published_opponent": event.get("opponent_id"), "verified_opponent": opponent_id})
                    continue
                # A neutral-site school's home/away listing may be reversed
                # relative to the scoreboard. Scores follow team identities.
                oriented_home = g["away_score"] if flipped else g["home_score"]
                oriented_away = g["home_score"] if flipped else g["away_score"]
                if event.get("completed") and (event.get("home_score") not in (None, oriented_home) or
                                             event.get("away_score") not in (None, oriented_away)):
                    conflicts.append({"game_id": str(g["id"]), "team_id": team_id, "reason": "two incompatible final scores"})
                    continue
                for k, val in (("completed", True), ("home_score", oriented_home),
                               ("away_score", oriented_away)):
                    if event.get(k) != val:
                        event[k] = val
                        changed += 1
                if flipped and event.get("site") != "neutral" and event.get("result_site_conflict") is not True:
                    event["result_site_conflict"] = True
                    changed += 1
                updated += 1
            else:
                games.append({
                    "id": str(g["id"]), "date": g["date"],
                    "opponent_id": opponent_id, "opponent": names[opponent_id],
                    "home_id": home, "away_id": away,
                    "site": "neutral" if g.get("neutral") else site,
                    "venue": g.get("venue"), "broadcast": g.get("broadcast"),
                    "completed": True, "home_score": g["home_score"],
                    "away_score": g["away_score"],
                    "source": "verified women's final ledger",
                })
                added += 1
                changed += 1
    if changed:
        for team in doc["teams"].values():
            team["games"].sort(key=lambda x: str(x.get("date", "")))
        write_if_changed(path, doc, check)
    audit = {"season": "2026-27", "gender": "women", "verified_final_games": len(finals.get("games", [])),
             "changed_fields_or_games": changed, "quarantined_schedule_conflicts": conflicts}
    audit_path = DATA / "wbb-final-calendar-reconciliation-audit.json"
    contents = json.dumps(audit, ensure_ascii=False, indent=2) + "\n"
    if not check and (not audit_path.exists() or audit_path.read_text(encoding="utf-8") != contents):
        audit_path.write_text(contents, encoding="utf-8")
    if conflicts:
        print("WBB schedule conflicts quarantined:", len(conflicts), conflicts[:10])
    return {"women_modified_fields_or_added": changed, "women_added": added, "women_matched": updated,
            "women_conflicts_quarantined": len(conflicts)}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--gender", choices=["men", "women", "both"], default="both")
    parser.add_argument("--check", action="store_true", help="Report changes without writing files")
    args = parser.parse_args()
    result = {}
    if args.gender in ("men", "both"):
        result.update(men(args.check))
    if args.gender in ("women", "both"):
        result.update(women(args.check))
    print(json.dumps(result, sort_keys=True))


if __name__ == "__main__":
    main()
