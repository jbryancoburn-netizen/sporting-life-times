"""Correct reviewed exact DII site-role reversals without replacing source records."""
from collections import Counter
from datetime import datetime
import re
from urllib.parse import urlsplit

try:
    from .d2_mens_retro_forecasts import VERSION, tipoff
except ImportError:
    from d2_mens_retro_forecasts import VERSION, tipoff

SEASON = "2026-27"
TAG = "d2-two-school-site-orientation-v1"
FINAL_ID = "6664847"
UPCOMING_ID = "d2schoolgrid-2026-men-winston-salem-state-2027-01-21-virginia-union"
SITES = {"virginia-union":"vuusports.com","winston-salem-state":"wssurams.com"}
FINAL_BOX_URLS = {
    "https://vuusports.com/sports/mens-basketball/stats/2026-27/winston-salem-state-university/boxscore/5339",
    "https://wssurams.com/boxscore.aspx?id=5319&path=mbball",
}
CLAYTON_FINAL_ID = 'd2schoolgrid-2026-men-anderson-2026-11-19-clayton-state'
CLAYTON_REVIEW = {'date': '2026-11-19',
 'status': 'final',
 'ncaa_id': '6676251',
 'away': 'anderson',
 'home': 'clayton-state',
 'points': {'anderson': 81, 'clayton-state': 82},
 'start_time': '7:00 PM ET',
 'accepted_prior_start_times': ['6:00 PM ET'],
 'venue': 'The Loch and Mason Barfield Court · Morrow, GA',
 'venue_city': 'Morrow, GA',
 'accepted_prior_venues': ['Abney Athletic Center · Anderson, SC',
                           'The Loch · Morrow, GA',
                           'The Loch, Morrow, GA'],
 'away_source_url': 'https://autrojans.com/sports/mens-basketball/schedule/2026-27?grid=true',
 'home_source_url': 'https://claytonstatesports.com/sports/mens-basketball/stats/2026-27/anderson-university-sc-/boxscore/7715',
 'home_schedule_url': 'https://claytonstatesports.com/sports/mens-basketball/schedule/2026-27?grid=true',
 'away_label': 'Anderson (SC)',
 'home_label': 'Clayton St.'}
CALENDAR_PATH = "/sports/mens-basketball/schedule/2026-27?grid=true"
REPLAY_FIELDS = ("pregame_elo_away", "pregame_elo_home", "pred_home_pct", "elo_change_away",
                 "elo_change_home", "forecast_model_status")


def verified_evidence(id_, row):
    if id_ == CLAYTON_FINAL_ID:
        return row == CLAYTON_REVIEW
    if (id_ not in (FINAL_ID, UPCOMING_ID) or not isinstance(row, dict)
            or {row.get("away"), row.get("home")} != set(SITES)
            or (row["home"],row["away"],row.get("date"),row.get("status"),row.get("start_time"))
            != (("winston-salem-state", "virginia-union", "2026-11-21", "final", "4:00 PM ET")
                if id_ == FINAL_ID else ("virginia-union", "winston-salem-state", "2027-01-21", "scheduled", "7:30 PM ET"))):
        return False
    for side in ("away","home"):
        url = row.get(f"{side}_source_url","")
        try:
            parsed = urlsplit(url)
        except (ValueError,TypeError):
            return False
        if (not isinstance(url,str) or any(x.isspace() for x in url) or parsed.scheme!="https"
                or parsed.netloc != SITES[row[side]] or parsed.fragment):
            return False
        if id_ == FINAL_ID:
            if url not in FINAL_BOX_URLS:
                return False
        elif url != "https://" + SITES[row[side]] + CALENDAR_PATH:
            return False
    target = (("CE Gaines Center · Winston-Salem, NC", "Winston-Salem, NC") if id_ == FINAL_ID else
              ("Barco-Stevens Hall · Richmond, VA", "Richmond, VA"))
    return (row.get("venue"),row.get("venue_city")) == target and (id_ == UPCOMING_ID or
        (row.get("ncaa_id") == FINAL_ID and row.get("points") == {"virginia-union":65,"winston-salem-state":36}
         and (row.get("away_label"),row.get("home_label")) == ("Virginia Union","Winston-Salem")))


def ids(game):
    return {str(x) for x in [game.get("id"),game.get("ncaa_id"),*(game.get("game_id_aliases") or [])] if x}


def reviewed_pick(saved, now, game):
    """Classify old picks without ever overwriting a real frozen or invalid receipt."""
    if not saved:
        return "none"
    try:
        start = datetime.fromisoformat(saved["tipoff"])
        captured = datetime.fromisoformat(saved["captured_at"])
        if (saved.get("model") != VERSION or start.tzinfo is None or captured.tzinfo is None
                or saved.get("neutral") is not False
                or {saved["away"],saved["home"]} != {game["away"],game["home"]} or not captured <= now
                or not captured < start or start != tipoff(game)):
            return "unrecognized"
    except (ValueError,TypeError,AttributeError,KeyError):
        return "unrecognized"
    if (saved["away"],saved["home"]) == (game["away"],game["home"]):
        return "compatible"
    return "frozen_conflict" if start <= now else "rolling_conflict"


def apply_orientation(gender, games, prior_games, evidence, now):
    """Mutate only existing exact rows, before chronological Elo or forecast replay."""
    counter = Counter()
    if gender!="men" or not isinstance(evidence,dict) or (
            evidence.get("season"),evidence.get("edition"))!=(SEASON,"men"):
        return {}
    assert now.tzinfo is not None, "DII orientation needs an aware forecast cutoff"
    rows = evidence.get("fixtures",{})
    for id_, proof in rows.items():
        if not verified_evidence(id_,proof):
            counter["invalid_review"] += 1
            continue
        reviewed_pair = {proof["away"], proof["home"]}
        game = games.get(id_)
        if not game:
            counter["missing_identity"] += 1
            continue
        if (
            game.get("id") != id_ or game.get("date") != proof["date"] or
            {game.get("away"),game.get("home")} != reviewed_pair or
            any(other is not game and (ids(game)&ids(other) or (
                other.get("date")==proof["date"] and {other.get("away"),other.get("home")}==reviewed_pair))
                for other in games.values())
        ):
            counter["identity_conflict"] += 1
            continue
        seen = game.get("site_orientation_correction")
        correct = (game["away"],game["home"])==(proof["away"],proof["home"])
        if (correct and isinstance(seen,dict) and seen.get("method")==TAG and
                (game.get("venue"),game.get("venue_city")) == (proof["venue"],proof["venue_city"]) and
                game.get("neutral") is False and game.get("start_time")==proof["start_time"]):
            counter["already_correct"] += 1
            continue
        if (game.get("status") != proof["status"] or game.get("verified") is not True or
                game.get("elo_eligible") is not True or game.get("neutral") is not False or game.get("exhibition") or
                re.search(r"cancel|postpon|suspend|delay|conflict|disput|review",str(game.get("status_detail","")),re.I) or
                game.get("start_time") not in (proof["start_time"],*proof.get("accepted_prior_start_times",[]))):
            counter["status_or_tip_conflict"] += 1
            continue
        current_site = game.get("venue","")
        if current_site and current_site not in (proof["venue"],*proof["accepted_prior_venues"]):
            counter["unknown_prior_venue"] += 1
            continue
        raw_scores = (game.get("away_score"),game.get("home_score"))
        if proof["status"] == "final":
            if (str(game.get("ncaa_id")) != proof["ncaa_id"] or not all(type(v) is int for v in raw_scores) or
                    dict(zip((game["away"],game["home"]),raw_scores)) != proof["points"]):
                counter["score_or_ncaa_conflict"] += 1
                continue
        elif raw_scores != (None,None) or not tipoff(game) or now >= tipoff(game):
            counter["already_at_tip_or_unexpected_score"] += 1
            continue
        intended = {**game,"away":proof["away"],"home":proof["home"],"start_time":proof["start_time"]}
        prior = [p.get("retro_mens_pick") for p in prior_games if ids(p)&ids(game)]
        all_receipts = [game.get("retro_mens_pick"),*prior]
        receipt_states = {reviewed_pick(s,now,intended) for s in all_receipts}
        if receipt_states & {"unrecognized","frozen_conflict"}:
            counter["protected_pick_identity"] += 1
            continue
        links = [proof["home_source_url"],proof["away_source_url"]]
        if proof.get("home_schedule_url"):
            links.append(proof["home_schedule_url"])
        changed_tip = game.get("start_time") != proof["start_time"]
        original = {k:game[k] for k in (
            "away","home","away_score","home_score","venue","venue_city","venue_source_url",
            "venue_method","venue_source_role","site_designation","start_time") if k in game}
        if not isinstance(seen,dict) or seen.get("method")!=TAG:
            game["site_orientation_correction"] = {"method":TAG,"prior_site_as_reported":original,
                "sources":links,"official_away_label":proof.get("away_label"),"official_home_label":proof.get("home_label")}
        game["away"],game["home"] = proof["away"],proof["home"]
        game["away_score"],game["home_score"] = (proof["points"][game["away"]],proof["points"][game["home"]]) if proof["status"]=="final" else (None,None)
        game["start_time"] = proof["start_time"]
        if current_site != proof["venue"] or not game.get("venue_source_url"):
            game.update(venue=proof["venue"],venue_city=proof["venue_city"],venue_source_url=links[0],
                        venue_method="Exact home arena verified by both schools",venue_source_role="home")
        else:
            game["venue_city"] = proof["venue_city"]
        # Keep original result sources, conference flags and canonical IDs; only an explicitly
        # corroborated corrected clock may change the chronological replay order for that night.
        if not correct or changed_tip:
            for field in REPLAY_FIELDS:
                game.pop(field,None)
            if reviewed_pick(game.get("retro_mens_pick"),now,intended) == "rolling_conflict":
                game.pop("retro_mens_pick",None)
            counter["corrected_orientation"] += 1
        else:
            counter["verified_orientation"] += 1
    return dict(counter)


def reviewed_final_game(game):
    marker = game.get("site_orientation_correction") or {}
    if game.get("id") == CLAYTON_FINAL_ID:
        p = CLAYTON_REVIEW
        return (
            game.get("date")==p["date"] and str(game.get("ncaa_id"))==p["ncaa_id"]
            and game.get("status")=="final" and game.get("verified") is True and game.get("neutral") is False
            and (game.get("away"),game.get("home"),game.get("away_score"),game.get("home_score"))==
                (p["away"],p["home"],p["points"][p["away"]],p["points"][p["home"]])
            and isinstance(marker,dict) and marker.get("method")==TAG
            and set(marker.get("sources") or [])=={p["home_source_url"],p["away_source_url"],p["home_schedule_url"]}
        )
    return (
        game.get("id")==FINAL_ID and game.get("date")=="2026-11-21" and game.get("status")=="final"
        and game.get("verified") is True and game.get("neutral") is False
        and (game.get("away"),game.get("home"),game.get("away_score"),game.get("home_score"))==
            ("virginia-union","winston-salem-state",65,36)
        and isinstance(marker,dict) and marker.get("method")==TAG and set(marker.get("sources") or []) == FINAL_BOX_URLS
    )


def reorient_archived_box(game, box):
    """Keep a verified archived box attached to the same participant after the side correction."""
    approved_urls = {CLAYTON_REVIEW["home_source_url"]} if game.get("id")==CLAYTON_FINAL_ID else FINAL_BOX_URLS
    if (not reviewed_final_game(game) or not isinstance(box,dict) or
            box.get("id") != game["id"] or box.get("date") != game["date"] or
            (box.get("away"),box.get("home"),box.get("away_score"),box.get("home_score")) !=
                (game["home"],game["away"],game["home_score"],game["away_score"])
            or box.get("source_type") != "school" or box.get("official_url") not in approved_urls):
        return box
    # The caller's archive validator rechecks exact team scores and stat identities.
    result = dict(box)
    for k in ("", "_score","_stats","_players"):
        a,h = "away"+k,"home"+k
        result[a],result[h] = box.get(h),box.get(a)
    return result


def reviewed_school_box_source(game, source):
    """Use the same official box URL with team labels bound to corrected sides."""
    if game.get("id")==CLAYTON_FINAL_ID:
        p=CLAYTON_REVIEW
        if (reviewed_final_game(game) and isinstance(source,dict) and source.get("url")==p["home_source_url"]
                and (source.get("away_name"),source.get("home_name"))==(p["home_label"],p["away_label"])):
            return {**source,"away_name":p["away_label"],"home_name":p["home_label"]}
        return source
    if (not reviewed_final_game(game) or not isinstance(source,dict) or
            source.get("url") not in FINAL_BOX_URLS or
            (source.get("away_name"),source.get("home_name")) != ("Winston-Salem","Virginia Union")):
        return source
    return {**source,"away_name":"Virginia Union","home_name":"Winston-Salem"}
