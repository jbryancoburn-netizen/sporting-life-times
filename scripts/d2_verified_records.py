"""Keep a record of verified results separate from the DII-only Elo pool."""
from collections import Counter

try:
    from scripts.d2_cross_division_games import canonical_outside_school_id
except ModuleNotFoundError:
    from d2_cross_division_games import canonical_outside_school_id

LACKAWANNA = "lackawanna-college"


def record_results(teams, games, outside=()):
    """Count verified regular results, never exhibitions, duplicate games or ties.

    A DII-v-DII result and a verified Lackawanna–DII regular-season result
    both count in overall W–L. Only DII-v-DII results enter RETRO. Other guest
    results need an explicit overall designation backed by official evidence.
    """
    wins, losses, counted = Counter(), Counter(), set()
    for g in games:
        away, home = g.get("away"), g.get("home")
        a, h = teams.get(away), teams.get(home)
        if (not a or not h or away == home or g.get("status") != "final"
                or g.get("verified") is not True or g.get("exhibition")):
            continue
        sa, sh = g.get("away_score"), g.get("home_score")
        if type(sa) is not int or type(sh) is not int or min(sa, sh) < 0 or sa == sh:
            continue
        both_dii = (g.get("elo_eligible") is True and not a.get("not_eligible_for_dii_elo")
                    and not h.get("not_eligible_for_dii_elo"))
        psac_guest = (LACKAWANNA in (away, home)
                      and g.get("nonmember_opponent") is True and g.get("conference_game") is False
                      and (h if away == LACKAWANNA else a).get("d2_confirmed") is True
                      and not (h if away == LACKAWANNA else a).get("not_eligible_for_dii_elo"))
        if not (both_dii or psac_guest):
            continue
        key = (g.get("date"), frozenset((home, away)))
        if key in counted:
            continue
        counted.add(key)
        winner, loser = (home, away) if sh > sa else (away, home)
        wins[winner] += 1
        losses[loser] += 1
    for g in outside:
        a,h=g.get("away"),g.get("home")
        sa,sh=g.get("away_score"),g.get("home_score")
        if g.get("canonical_provisional_opponent") is not None:
            eligible_id = canonical_outside_school_id(g, teams)
            if eligible_id is None:
                continue
        elif (a in teams) != (h in teams):
            eligible_id = a if a in teams else h
        else:
            continue
        if (g.get("counts_overall") is not True
                or g.get("elo_eligible") is not False or g.get("conference_game") is not False
                or g.get("verified") is not True or g.get("status")!="final" or g.get("exhibition")
                or type(sa) is not int or type(sh) is not int or min(sa,sh)<0 or sa==sh):
            continue
        key=(g.get("date"),frozenset((a,h)))
        if key in counted:
            continue
        counted.add(key)
        winner,loser=(a,h) if sa>sh else (h,a)
        if winner == eligible_id:
            wins[winner]+=1
        if loser == eligible_id:
            losses[loser]+=1
    return wins, losses


def publish_overall_records(teams, games, outside=()):
    wins, losses = record_results(teams, games, outside)
    for ident, row in teams.items():
        row.update(overall_w=wins[ident], overall_l=losses[ident])
