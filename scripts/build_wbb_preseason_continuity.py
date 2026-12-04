#!/usr/bin/env python3
"""Build an experimental preseason scenario from women’s prior minutes and current rosters."""
import argparse
import csv
from html import unescape
from gzip import decompress
import json
import re
import unicodedata
from collections import Counter, defaultdict
from pathlib import Path

PRIOR_SOURCE = "https://github.com/sportsdataverse/sportsdataverse-data/releases/download/espn_womens_college_basketball_player_boxscores/player_box_2026.csv"


def player_key(name):
    normalized = unicodedata.normalize("NFKD", name.casefold())
    return re.sub(r"[^a-z0-9]", "", normalized)


def build(csv_path, rosters, current, prior, supplement, notre_dame):
    if rosters["gender"] != "women" or rosters["season"] != "2026-27" or current["gender"] != "women":
        raise ValueError("Expected 2026–27 women’s inputs")
    teams = {str(row["team_id"]): row for row in current["rankings"]}
    if len(teams) != 363:
        raise ValueError("Expected 363 unique women’s team IDs")

    minutes = defaultdict(Counter)
    names = defaultdict(lambda: defaultdict(set))
    seen = set()
    with csv_path.open(encoding="utf-8-sig", newline="") as source:
        for row in csv.DictReader(source):
            team, athlete, game = row["team_id"], row["athlete_id"], row["game_id"]
            if team not in teams or row["season"] != "2026" or row["season_type"] not in ("2", "3"):
                continue
            if not (team and athlete and game) or (team, athlete, game) in seen:
                continue
            try:
                played = float(row["minutes"])
            except ValueError:
                continue
            if not 0 < played <= 70:
                continue
            seen.add((team, athlete, game))
            minutes[team][athlete] += played
            names[team][player_key(row["athlete_display_name"])].add(athlete)

    output = []
    for team_id, team in teams.items():
        source_team = supplement.get(team_id) or rosters["teams"].get(team_id, {})
        if team_id == "87" and notre_dame:
            source_team = notre_dame
        roster = source_team.get("players", [])
        counts = Counter(player_key(p["name"]) for p in roster)
        returning = set()
        for key, count in counts.items():
            candidates = names[team_id].get(key, ())
            if key and count == 1 and len(candidates) == 1:
                returning.update(candidates)
        total = sum(minutes[team_id].values())
        back = sum(minutes[team_id][player] for player in returning)
        prior_elo = prior["ratings"].get(team_id)
        # A partial or missing snapshot stays visibly ungraded.
        available = len(roster) >= 7 and total >= 4000 and prior_elo is not None
        share = back / total if available else None
        output.append({
            "id": team_id, "team": team["team"], "conference": team["conference"],
            "prior_elo": round(prior_elo, 1) if prior_elo is not None else None,
            "continuity_elo": round(1500 + (prior_elo - 1500) * share, 1) if share is not None else None,
            "returning_share": round(share, 4) if share is not None else None,
            "matched_returners": len(returning), "roster_count": len(roster),
            "prior_minutes": round(total), "returning_minutes": round(back),
            "roster_source": source_team.get("source_url"),
        })
    return {"season": "2026-27", "gender": "women", "status": "experimental_retrospective",
            "source_boxscores": PRIOR_SOURCE, "source_rosters": rosters["source_url"],
            "roster_blob": rosters["origin_blob_sha"], "prior_games": prior["games"],
            "teams_with_projection": sum(row["continuity_elo"] is not None for row in output),
            "teams": sorted(output, key=lambda row: row["team"])}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("boxscores", type=Path)
    parser.add_argument("rosters", type=Path)
    parser.add_argument("current_team_registry", type=Path)
    parser.add_argument("prior_ratings", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--official-supplement", type=Path)
    parser.add_argument("--notre-dame-html", type=Path)
    args = parser.parse_args()
    inputs = [json.loads(path.read_text()) for path in (
        args.rosters, args.current_team_registry, args.prior_ratings)]
    supplement = json.loads(args.official_supplement.read_text()) if args.official_supplement else {}
    if supplement and (supplement["gender"] != "women" or supplement["season"] != "2026-27"):
        raise ValueError("Expected a 2026–27 women’s roster supplement")
    notre_dame = None
    if args.notre_dame_html:
        payload = args.notre_dame_html.read_bytes()
        html = (decompress(payload) if payload.startswith(b"\x1f\x8b") else payload).decode()
        if "2026-27 Roster" not in html and "season/2026-27" not in html:
            raise ValueError("Notre Dame roster season is unconfirmed")
        names = re.findall(r'class="table__roster-name"><span>([^<]+)</span>', html)
        if len(set(names)) < 7:
            raise ValueError("Notre Dame roster data is incomplete")
        notre_dame = {"source_url": "https://fightingirish.com/sports/wbball/roster",
                      "players": [{"name": unescape(name)} for name in sorted(set(names))]}
    result = build(args.boxscores, *inputs, supplement.get("teams", {}), notre_dame)
    args.output.write_text(json.dumps(result, ensure_ascii=False, separators=(",", ":")) + "\n")
    print(result["teams_with_projection"], "women's teams with roster continuity projections")


if __name__ == "__main__":
    main()
