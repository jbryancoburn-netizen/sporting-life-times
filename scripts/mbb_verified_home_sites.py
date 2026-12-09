#!/usr/bin/env python3
"""Verified, game-specific home-court evidence for published men's forecasts.

Only exact dated matchup + independently sourced home-arena name matches earn
the established home edge. Never infer court location from the nominal host.
RETRO rankings, results and model coefficients are untouched by this module.
"""
from datetime import datetime
import re
from urllib.parse import urlparse


PROVENANCE = "official_fixture_home_arena_match"


def normalized_arena(value):
    return re.sub(r"[^a-z0-9]", "", str(value or "").lower())


# Older school schedules use traditional state abbreviations in arena labels.
STATE_LABELS = {
    "CT": ("Conn.", "Connecticut"),
    "NC": ("N.C.", "North Carolina"),
    "NY": ("N.Y.", "New York"),
    "RI": ("R.I.", "Rhode Island"),
}


def without_location_prefix(value, city, state):
    label = str(value or "").strip()
    prefix, comma, remainder = label.partition(",")
    state = str(state or "").strip().upper()
    if not comma or not city or normalized_arena(prefix) != normalized_arena(city):
        return label
    state = next((code for code, aliases in STATE_LABELS.items()
                  if normalized_arena(state) in {normalized_arena(alias) for alias in aliases}), state)
    if not re.fullmatch(r"[A-Z]{2}", state):
        return label
    for alias in sorted((state, *STATE_LABELS.get(state, ())), key=len, reverse=True):
        match = re.match(r"^\s*" + re.escape(alias) + r"(?:[\s,]+)(?=\S)", remainder, re.I)
        if match:
            return remainder[match.end():]
    return label


def official_url(value):
    if not isinstance(value, str):
        return False
    parsed = urlparse(value)
    return parsed.scheme == "https" and bool(parsed.netloc)


ARCHIVED_PROVENANCE = "verified_pretipoff_venue"


def fixture_identity(row):
    event = str(row.get("id", "")).removeprefix("espn:")
    return event, row.get("date"), str(row.get("away_id", "")), str(row.get("home_id", ""))


def archived_venues(archive):
    evidence = {}
    ambiguous = set()
    for row in archive:
        key = fixture_identity(row)
        if (not key[0].isdigit() or not all(key)
                or row.get("capture_source") != "exact_timed_scoreboard_before_tipoff"
                or row.get("venue_verification") not in ("verified_home", "neutral")
                or not official_url(row.get("venue_source_url"))
                or len(normalized_arena(row.get("venue_arena"))) < 6):
            continue
        try:
            captured = datetime.fromisoformat(row["captured_at_utc"].replace("Z", "+00:00"))
            tip = datetime.fromisoformat(row["tipoff_at_utc"].replace("Z", "+00:00"))
            if captured.tzinfo is None or tip.tzinfo is None or captured >= tip:
                continue
        except (KeyError, TypeError, ValueError, AttributeError):
            continue
        if key in evidence:
            ambiguous.add(key)
        evidence[key] = row
    return {key: row for key, row in evidence.items() if key not in ambiguous}


def retain_archived_site(fixture, prior, key):
    fixture.update(
        venue_verification=("verified_neutral" if prior["venue_verification"] == "neutral"
                            else "verified_home"),
        venue_source_url=prior["venue_source_url"],
        venue_arena=prior["venue_arena"],
        venue_verified_at=prior["captured_at_utc"],
        venue_evidence_method=ARCHIVED_PROVENANCE,
        venue_evidence_key=key,
    )


def apply_verified_home_sites(fixtures, crosswalk, official_sites, registry, archive=(), overrides=None):
    """Enrich forecast fixtures in-place with source-backed home-court status.

    Fail closed if a team, game, arena, date or first-party source is missing.
    Returns a non-publishing diagnostic count for audit logs.
    """
    mapping = {}
    duplicate_ids = set()
    for team in crosswalk.get("teams", []):
        canonical = str(team.get("id", ""))
        espn_id = str(team.get("espn_id", ""))
        if not canonical or not espn_id or espn_id == "None":
            continue
        if canonical in mapping and mapping[canonical] != espn_id:
            duplicate_ids.add(canonical)
        mapping[canonical] = espn_id
    for duplicate_id in duplicate_ids:
        mapping.pop(duplicate_id, None)

    prior_sites = archived_venues(archive)
    sites = official_sites.get("games", {})
    arenas = registry.get("teams", {})
    conflicts = set(official_sites.get("conflict_keys", []))
    counts = {"fixtures": len(fixtures), "verified_home": 0, "unchanged_manual": 0,
              "unknown_or_unverified": 0, "conflicting_site": 0,
              "no_fixture_site": 0, "unverified_arena": 0, "neutral_site": 0,
              "old_evidence_cleared": 0, "archived_site_reused": 0, "verified_neutral": 0, "dated_overrides": 0}

    for fixture in fixtures:
        # Old evidence cannot survive a changed game date or opponent.
        if fixture.get("venue_evidence_method") in (PROVENANCE, ARCHIVED_PROVENANCE):
            for field in ("venue_verification", "venue_source_url", "venue_evidence_method",
                          "venue_evidence_key", "venue_arena", "venue_verified_at"):
                fixture.pop(field, None)
            counts["old_evidence_cleared"] += 1

        if fixture.get("venue_verification") in ("verified_home", "verified_neutral"):
            counts["unchanged_manual"] += 1
            continue

        away = mapping.get(str(fixture.get("away_id", "")))
        home = mapping.get(str(fixture.get("home_id", "")))
        date = str(fixture.get("date", ""))
        if not home or not away or not re.fullmatch(r"20\d{2}-\d{2}-\d{2}", date):
            fixture["venue_verification"] = "unverified"
            counts["unknown_or_unverified"] += 1
            continue

        key = "|".join((date, away, home))
        override = (overrides or {}).get(fixture_identity(fixture)[0])
        if override and (override.get("date"), override.get("away_espn_id"),
                         override.get("home_espn_id")) == (date, away, home):
            if (isinstance(override.get("neutral"), bool) and official_url(override.get("source_url"))
                    and len(normalized_arena(override.get("arena"))) >= 6):
                fixture.update(
                    venue_verification="verified_neutral" if override["neutral"] else "verified_home",
                    venue_source_url=override["source_url"], venue_arena=override["arena"],
                    venue_evidence_method=PROVENANCE, venue_evidence_key=key,
                )
                counts["dated_overrides"] += 1
                continue
        if key in conflicts:
            fixture["venue_verification"] = "unverified"
            counts["conflicting_site"] += 1
            continue
        site = sites.get(key)
        prior = prior_sites.get(fixture_identity(fixture))
        if not isinstance(site, dict) or site.get("verification") != "exact_official_game_site":
            if prior:
                retain_archived_site(fixture, prior, key)
                counts["archived_site_reused"] += 1
            else:
                fixture["venue_verification"] = "unverified"
                counts["no_fixture_site"] += 1
            continue
        if site.get("neutral") is True:
            fixture["venue_verification"] = "unverified"
            if official_url(site.get("source")) and len(normalized_arena(site.get("arena"))) >= 6:
                fixture.update(
                    venue_verification="verified_neutral", venue_source_url=site["source"],
                    venue_arena=site["arena"], venue_evidence_method=PROVENANCE,
                    venue_evidence_key=key,
                )
                counts["verified_neutral"] += 1
            counts["neutral_site"] += 1
            continue
        if site.get("neutral") is not False or not official_url(site.get("source")):
            fixture["venue_verification"] = "unverified"
            counts["unknown_or_unverified"] += 1
            continue
        reference = arenas.get(home, {})
        arena_name = normalized_arena(site.get("arena"))
        # A verified exact fixture can corroborate archived home evidence
        # even when the general home-arena registry has no entry.
        if (not reference.get("home_arena") and prior
                and prior["venue_verification"] == "verified_home"
                and arena_name == normalized_arena(prior["venue_arena"])):
            retain_archived_site(fixture, prior, key)
            counts["archived_site_reused"] += 1
            continue
        home_name = normalized_arena(without_location_prefix(
            reference.get("home_arena"), site.get("city"), site.get("state"),
        ))
        if (len(arena_name) < 6 or arena_name != home_name
                or not official_url(reference.get("home_arena_source"))):
            fixture["venue_verification"] = "unverified"
            counts["unverified_arena"] += 1
            continue

        fixture.update(
            venue_verification="verified_home",
            venue_source_url=site["source"],
            venue_evidence_method=PROVENANCE,
            venue_evidence_key=key,
            venue_arena=site["arena"],
        )
        counts["verified_home"] += 1
    return counts
