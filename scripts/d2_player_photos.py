"""Collect DII basketball roster and headshot evidence from official athletics pages."""
from __future__ import annotations

import argparse
import concurrent.futures
from collections import Counter, defaultdict
import json
from pathlib import Path
import re
import unicodedata
from urllib.parse import urljoin, urlsplit, urlunsplit
from urllib.request import Request, urlopen

SEASON = "2026-27"
SPORT = {"men": "mens-basketball", "women": "womens-basketball"}
PRESTO = {"men": "mbkb", "women": "wbkb"}
HEADER = {"User-Agent": "Mozilla/5.0 (compatible; SportingLifeTimes/1.0; +https://github.com/jbryancoburn-netizen/sporting-life-times)"}
PUBLIC_ASSET_NETLOCS = {
    "dbukjj6eu5tsf.cloudfront.net", "dxbhsrqyrr690.cloudfront.net",
    "images.sidearmsports.com", "images.sidearmdev.com", "cdn.prestosports.com",
}
PLACEHOLDER = re.compile(r"(?:silhouette|headshot[-_.]?(?:placeholder|default)|default[-_.]?(?:headshot|roster|image|player)|placeholder|no[-_.]?photo|roster[-_.]?empty|spacer)", re.I)


def normalized_name(value):
    return " ".join(unicodedata.normalize("NFKC", value).replace("’", "'").casefold().split())


def clean_text(element):
    return " ".join(element.get_text(" ", strip=True).split()) if element else ""


def web_url(value, base, *, asset=False):
    if not value:
        return None
    url = urljoin(base, value)
    parts, source = urlsplit(url), urlsplit(base)
    if parts.scheme != "https" or parts.username or parts.password or parts.port:
        return None
    if parts.hostname != source.hostname and (not asset or parts.hostname not in PUBLIC_ASSET_NETLOCS):
        return None
    if parts.fragment or any(c.isspace() for c in url):
        return None
    return url


def headshot_url(img, roster_url, name):
    if not img:
        return None
    alt = " ".join(str(img.get("alt", "")).split())
    if alt:
        alt = re.sub(r"\s*[-–—]\s*(?:View (?:Full )?(?:Profile|Bio)|Headshot)$", "", alt, flags=re.I)
        if normalized_name(alt) != normalized_name(name):
            return None
    url = web_url(img.get("data-src") or img.get("src"), roster_url, asset=True)
    if not url:
        return None
    parts = urlsplit(url)
    if PLACEHOLDER.search(parts.path) or not re.search(r"\.(?:jpe?g|png|webp|avif)\Z", parts.path, re.I):
        return None
    return url



def roster_title_ok(title, gender, brands=()):
    if gender not in SPORT:
        return False
    title = normalized_name(title)
    season_pattern = r"(?<!\d)2026\s*[-–—]\s*(?:2027|27)(?!\d)"
    sport_pattern = r"\bmen'?s basketball\b" if gender == "men" else r"\bwomen'?s basketball\b"
    return (bool(re.search(season_pattern, title)) and bool(re.search(sport_pattern, title))
            and bool(re.search(r"\broster\b", title))
            and (not brands or any(normalized_name(b) in title for b in brands)))


def parse_roster(html, roster_url, gender, brands=()):
    """Read school-supplied player card evidence; source match is fail-closed."""
    from bs4 import BeautifulSoup

    soup = BeautifulSoup(html, "html.parser")
    if not roster_title_ok(clean_text(soup.title), gender, brands):
        return []
    found = {}
    duplicate_names = set()
    image_counts = Counter()

    def add(name, profile, photo, fields):
        if not name or len(name) > 120 or not profile:
            return
        record = {"name": name, "roster_url": roster_url, "player_source_url": profile}
        record.update({k: v for k, v in fields.items() if 0 < len(v) <= 42})
        if photo:
            record["photo_url"], record["photo_source_url"] = photo, profile
        key = normalized_name(name)
        if key in found:
            if found[key] != record:
                duplicate_names.add(key)
            return
        if photo:
            image_counts[urlsplit(photo).path] += 1
        found[key] = record

    for player in soup.select(".sidearm-roster-player"):
        name_link = player.select_one(".sidearm-roster-player-name h3 a[href]") or player.select_one(".sidearm-roster-player-name a[href]")
        name = clean_text(name_link)
        profile = web_url(name_link.get("href"), roster_url) if name_link else None
        if not profile or not re.fullmatch(rf"/sports/{SPORT[gender]}/roster/[^/]+/[0-9]+/?", urlsplit(profile).path):
            continue
        photo_anchor = player.select_one(".sidearm-roster-player-image a[href]")
        photo = None
        if photo_anchor and web_url(photo_anchor.get("href"), roster_url) == profile:
            photo = headshot_url(photo_anchor.select_one("img"), roster_url, name)
        fields = {}
        for field, selector in {
            "position": ".sidearm-roster-player-position > .text-bold, .sidearm-roster-player-position-long-short",
            "height": ".sidearm-roster-player-height",
            "class_year": ".sidearm-roster-player-academic-year",
        }.items():
            fields[field] = max((clean_text(n) for n in player.select(selector)), key=len, default="")
        add(name, profile, photo, fields)

    for player in soup.select(".roster-data tbody tr"):
        name_link = player.select_one(".player-name-social-row a[href*='/bios/']")
        name = clean_text(name_link)
        profile = web_url(name_link.get("href"), roster_url) if name_link else None
        prefix = f"/sports/{PRESTO[gender]}/{SEASON}"
        if not profile or not re.fullmatch(re.escape(prefix) + r"/bios/[a-z0-9_.-]+/?", urlsplit(profile).path, re.I):
            continue
        photo = None
        art = player.select_one(".player-image [style*='background-image']")
        if art:
            src = re.search(r"""background-image:\s*url\(\s*['"]([^'"]+)['"]\s*\)""", art.get("style", ""))
            candidate = web_url(src[1], roster_url) if src else None
            if candidate and urlsplit(candidate).path.startswith(prefix + "/photos/") and not PLACEHOLDER.search(candidate):
                photo = candidate
        fields = {}
        for field, field_tag in {"position": "position", "height": "height", "class_year": "year"}.items():
            node = player.select_one(f'[data-field="{field_tag}"]')
            if node:
                for label in node.select(".label"):
                    label.decompose()
                fields[field] = clean_text(node)
        add(name, profile, photo, fields)
    rows = []
    for key, record in sorted(found.items()):
        if key in duplicate_names:
            continue
        if "photo_url" in record and image_counts[urlsplit(record["photo_url"]).path] != 1:
            # Shared placeholders and team imagery never become a face.
            record.pop("photo_url")
            record.pop("photo_source_url")
        rows.append(record)
    return rows


def roster_sources(source_map, school_grids=None):
    """Return candidates from preverified school sources; candidate route isn't proof."""
    if source_map.get("season") != SEASON or school_grids and school_grids.get("season") != SEASON:
        raise ValueError("Roster source season mismatch")
    out = {sex: dict(source_map.get(sex, {})) for sex in SPORT}
    if school_grids:
        for row in school_grids.get("schools", []) + school_grids.get("live_school_sources", []):
            gender, team = row.get("gender"), row.get("owner_id")
            if gender not in SPORT or not team or team in out[gender]:
                continue
            src = urlsplit(row.get("source_url", ""))
            if src.scheme != "https" or not src.hostname or src.username or src.password or src.port:
                continue
            if src.path not in {f"/sports/{SPORT[gender]}/schedule/{SEASON}", f"/sports/{SPORT[gender]}/schedule/2026-2027"}:
                continue
            roster_url = urlunsplit(src._replace(path=src.path.replace("/schedule/", "/roster/"), query="", fragment=""))
            out[gender][team] = {"url": roster_url, "discovered_from": row["source_url"]}
    return out


def fresh_roster(evidence, gender):
    url = evidence["url"]
    expected = urlsplit(url)
    if expected.scheme != "https" or not expected.hostname or expected.username or expected.password or expected.port:
        return []
    if expected.path not in {f"/sports/{SPORT[gender]}/roster/{SEASON}", f"/sports/{SPORT[gender]}/roster/2026-2027",
                             f"/sports/{PRESTO[gender]}/{SEASON}/roster"}:
        return []
    with urlopen(Request(url, headers=HEADER), timeout=8) as response:
        final = urlsplit(response.geturl())
        if final.hostname != expected.hostname or final.path.rstrip("/") != expected.path:
            return []
        html = response.read(2_000_000).decode("utf-8", errors="replace")
    return parse_roster(html, url, gender, tuple(evidence.get("brands", ())))


def verify_headshots(rows, *, timeout=7, workers=6):
    """Check addressable image bytes, not only a listing that points at a 404."""
    def verify(row):
        if "photo_url" not in row:
            return row
        url = row["photo_url"]
        try:
            req = Request(url, headers={**HEADER, "Range": "bytes=0-63"})
            with urlopen(req, timeout=timeout) as response:
                signature = response.read(32)
                mime = response.headers.get_content_type()
                raster = (signature.startswith((b"\xff\xd8\xff", b"\x89PNG\r\n\x1a\n"))
                          or signature.startswith(b"RIFF") and signature[8:12] == b"WEBP"
                          or signature[4:12] in (b"ftypavif", b"ftypavis"))
                host = urlsplit(response.geturl()).hostname
                valid = (host == urlsplit(url).hostname or host in PUBLIC_ASSET_NETLOCS) and mime.startswith("image/") and raster
                if valid:
                    return row
        except OSError:
            pass
        return {k: v for k, v in row.items() if k not in {"photo_url", "photo_source_url"}}

    with concurrent.futures.ThreadPoolExecutor(max_workers=workers) as pool:
        return list(pool.map(verify, rows))


def load_rosters(source_map, school_grids=None, *, fetch=fresh_roster, workers=6):
    """Collect confirmed player rows with stable gender/program IDs."""
    candidates = roster_sources(source_map, school_grids)
    groups = defaultdict(list)
    for gender in SPORT:
        for team, evidence in candidates[gender].items():
            groups[urlsplit(evidence["url"]).hostname].append((gender, team, evidence))

    def get_group(group):
        out = []
        for gender, team, evidence in group:
            try:
                rows = fetch(evidence, gender)
            except (ValueError, OSError):
                rows = []
            out.append((gender, team, rows))
        return out

    data = {"season": SEASON, "men": {}, "women": {}}
    with concurrent.futures.ThreadPoolExecutor(max_workers=workers) as pool:
        for rows in pool.map(get_group, groups.values()):
            for gender, team, players in rows:
                if players:
                    data[gender][team] = players
    return data


def retain_unavailable(fresh, existing, candidates):
    """Keep still-approved same-season teams only when not reacquired."""
    if fresh.get("season") != SEASON or existing.get("season") != SEASON:
        return fresh
    out = dict(fresh)
    for gender in SPORT:
        old_teams = existing.get(gender, {})
        if not isinstance(old_teams, dict):
            old_teams = {}
        old = {team: rows for team, rows in old_teams.items()
               if team in candidates[gender] and isinstance(rows, list) and rows}
        out[gender] = {**old, **fresh.get(gender, {})}
    return out


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--map", type=Path, required=True)
    p.add_argument("--grids", type=Path)
    p.add_argument("--output", type=Path, required=True)
    p.add_argument("--verify-images", action="store_true")
    p.add_argument("--retain-unavailable", action="store_true", help="Keep previously verified current-season rosters during upstream downtime")
    args = p.parse_args()
    mapping = json.loads(args.map.read_text())
    grids = json.loads(args.grids.read_text()) if args.grids else None
    result = load_rosters(mapping, grids)
    if args.verify_images:
        for gender in SPORT:
            for team in result[gender]:
                result[gender][team] = verify_headshots(result[gender][team])
    if args.retain_unavailable and args.output.exists():
        result = retain_unavailable(result, json.loads(args.output.read_text()), roster_sources(mapping, grids))
    args.output.write_text(json.dumps(result, ensure_ascii=False, sort_keys=True, separators=(",", ":"))+"\n")
    for gender in SPORT:
        rows = [r for team in result[gender].values() for r in team]
        print(gender, len(result[gender]), "teams,", len(rows), "players,", sum("photo_url" in row for row in rows), "headshots")


if __name__ == "__main__":
    main()
