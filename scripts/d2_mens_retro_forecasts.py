"""Publish DII men's pre-tip forecasts without fabricating archived picks."""
import datetime as dt
import math
import re
from collections import defaultdict
from zoneinfo import ZoneInfo

try:
    from scripts.d2_elo_chronology import tipoff_minute
except ModuleNotFoundError:
    from d2_elo_chronology import tipoff_minute

ET = ZoneInfo("America/New_York")
MIN_MARGIN_GAMES = 100
VERSION = "d2-men-retro-v1"


def tipoff(game):
    minute = tipoff_minute(game.get("start_time"))
    if minute >= 1440:
        return None
    try:
        day = dt.date.fromisoformat(game["date"])
    except (TypeError, ValueError, KeyError):
        return None
    hh, mm = divmod(minute, 60)
    first = dt.datetime.combine(day, dt.time(hh, mm), ET)
    # Reject skipped or ambiguous DST hours rather than freeze against a guess.
    if first.utcoffset() != first.replace(fold=1).utcoffset():
        return None
    return first.astimezone(dt.timezone.utc)


def clear_game(game):
    return (game.get("elo_eligible") is True and not game.get("exhibition")
            and not re.search(r"cancel|postpon|suspend|delay|disput|conflict|review",
                              " ".join(str(game.get(k, "")) for k in ("status", "status_detail")), re.I)
            and game.get("away") != game.get("home") and type(game.get("neutral")) is bool)


def identity(game):
    start = tipoff(game)
    return {"away": game["away"], "home": game["home"], "neutral": game["neutral"],
            "tipoff": start.isoformat()} if start and clear_game(game) else None


def win_probability(edge):
    return 1 / (1 + 10 ** (-edge / 400))


def slope(n, xx, xy):
    # Independent point-margin fit. An odds fit alone does not calibrate a spread.
    return xy / xx if n >= MIN_MARGIN_GAMES and xx > 0 and xy > 0 else None


def publish(games, teams, prior, now, k, home_edge):
    """Replay verified earlier-day results, then attach/carry genuine forecast snapshots.

    Scheduled forecasts can evolve until tipoff. Existing picks are matched by
    canonical/alias ID *and* tipoff, participants, and neutral/home designation.
    """
    today = now.astimezone(ET).date().isoformat()
    ratings = {key: 1500.0 for key, team in teams.items() if not team.get("not_eligible_for_dii_elo")}

    def eligible(g):
        return clear_game(g) and g.get("away") in ratings and g.get("home") in ratings

    def edge(g, rating):
        return rating[g["home"]] - rating[g["away"]] + (0 if g["neutral"] else home_edge)

    by_day = defaultdict(list)
    for g in games.values():
        if (g.get("date", "9999") < today and g.get("status") == "final"
                and g.get("verified") is True and eligible(g)
                and type(g.get("home_score")) is int and type(g.get("away_score")) is int
                and g["home_score"] != g["away_score"]):
            by_day[g["date"]].append(g)

    n = xx = xy = 0
    errors = baseline = evaluated = 0
    for _, finals in sorted(by_day.items()):
        coef = slope(n, xx, xy)
        changes = defaultdict(float)
        for g in finals:
            x = edge(g, ratings)
            y = g["home_score"] - g["away_score"]
            if coef is not None:
                errors += abs(y - x * coef)
                baseline += abs(y)
                evaluated += 1
            n += 1
            xx += x * x
            xy += x * y
            delta = k * (float(y > 0) - win_probability(x))
            changes[g["home"]] += delta
            changes[g["away"]] -= delta
        for key, change in changes.items():
            ratings[key] += change
    coef = slope(n, xx, xy)
    # Publish a margin only if it improves on an even-game baseline in
    # walk-forward checks. Odds remain available if the margin fails the gate.
    if evaluated < MIN_MARGIN_GAMES or errors >= baseline:
        coef = None

    previous = {}
    prior_site_receipt = {}
    for old in prior.get("games", []):
        saved = old.get("retro_mens_pick")
        if str(old.get("id")) == "6676206":
            archived = old.get("retro_mens_prior_site_pick") or saved
            if isinstance(archived, dict):
                prior_site_receipt["6676206"] = archived
        if isinstance(saved, dict) and saved.get("model") == VERSION:
            for key in [old["id"], *old.get("game_id_aliases", [])]:
                previous[str(key)] = saved

    for g in games.values():
        g.pop("retro_mens_pick", None)
        match = identity(g) if eligible(g) else None
        if not match:
            continue
        start = dt.datetime.fromisoformat(match["tipoff"])
        if str(g.get("id")) == "6676206" and g.get("reviewed_neutral_site_id") == "6676206":
            archived = prior_site_receipt.get("6676206")
            try:
                captured = dt.datetime.fromisoformat(archived["captured_at"]) if archived else None
                if (captured and captured.utcoffset() is not None and captured <= now and captured < start
                        and (archived.get("away"), archived.get("home"), archived.get("neutral"),
                             archived.get("tipoff"), archived.get("model")) ==
                        (g["away"], g["home"], False, match["tipoff"], VERSION)):
                    # Preserve the exact receipt but never display it as a
                    # neutral-site pick or generate a replacement for it.
                    g["retro_mens_prior_site_pick"] = archived
                    continue
            except (ValueError, KeyError, TypeError):
                pass
        saved = previous.get(str(g["id"]))
        if not saved:
            saved = next((previous[str(i)] for i in g.get("game_id_aliases", []) if str(i) in previous), None)
        try:
            captured = dt.datetime.fromisoformat(saved["captured_at"]) if saved else None
            same_fixture = captured is not None and captured.utcoffset() is not None and captured <= now and all(
                saved.get(key) == match[key] for key in ("away", "home", "neutral"))
            valid = same_fixture and captured < start and saved.get("tipoff") == match["tipoff"]
            previous_clock = g.get("tipoff_corrected_from")
            previous_start = tipoff({**g, "start_time": previous_clock}) if previous_clock else None
            # The official same-game correction above does not make an old
            # receipt a new prediction. Preserve its original metadata only
            # when the capture can be proven to predate BOTH possible tips.
            clock_corrected = (same_fixture and previous_start is not None and
                len(set(g.get("tipoff_source_urls") or [])) >= 2 and
                captured < min(previous_start, start) and saved.get("tipoff") == previous_start.isoformat())
        except (ValueError, KeyError, TypeError):
            valid = clock_corrected = False

        if clock_corrected:
            g["retro_mens_pick"] = saved
            continue

        if g.get("status") in ("live", "final") or now >= start:
            if valid and g.get("status") in ("scheduled", "live", "final"):
                g["retro_mens_pick"] = saved
            continue

        source_confirmed = bool(g.get("source_url")) and (
            g.get("fixture_verified") is True or g.get("verified") is True
            or re.fullmatch(r"https://www\.ncaa\.com/game/\d+", str(g.get("source_url", ""))) is not None
        )
        if g.get("status") != "scheduled" or not source_confirmed:
            continue
        x = edge(g, ratings)
        pick = {**match, "model": VERSION, "home_win_pct": round(100 * win_probability(x), 1),
                "home_margin": (math.copysign(math.floor(abs(x * coef) * 2 + .5) / 2, x)
                                if coef is not None else None)}
        # Keep feeds byte-stable when a refresh does not change the estimate.
        g["retro_mens_pick"] = (saved if valid and all(saved.get(key) == val for key, val in pick.items())
                               else {**pick, "captured_at": now.isoformat()})

    return {"version": VERSION, "rating_cutoff_et": today, "margin_fit_games": n,
            "margin_walk_forward_games": evaluated,
            "margin_points_per_elo": round(coef, 8) if coef is not None else None,
            "margin_mae": round(errors / evaluated, 2) if evaluated else None,
            "even_margin_mae": round(baseline / evaluated, 2) if evaluated else None}
