#!/usr/bin/env python3
"""Collect public 247Sports school headlines and link to their original articles."""
import argparse
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from itertools import chain
import json
from pathlib import Path
import re
from urllib.error import HTTPError
from urllib.parse import urlsplit
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
DIRECTORY = ROOT / "data/cbb-247sports-team-sites.json"
OUTPUT = ROOT / "data/cbb-247sports-headlines.json"
ARTICLE = re.compile(r"/college/([a-z0-9-]+)/(?:article|longformarticle)/[^/]+/", re.I)
WOMEN = re.compile(r"\bwomen(?:['’]s)?\b|\bWBB\b|\bNCAA W(?:BK|B)\b", re.I)
OTHER_SPORT = re.compile(r"\bfootball\b|\bNFL\b|\bquarterback\b", re.I)


BLOCKED_RESPONSES = {"publisher browser challenge", "HTTP 403", "HTTP 429"}


def is_client_challenge(html):
    """A successful HTTP status is not proof the publisher served news."""
    return bool(re.search(r"<title>\s*Client Challenge\s*</title>", html, re.I))



def headlines(html, schools, now, expected_school=None):
    decoder = json.JSONDecoder()
    stories = {}
    site = re.search(r'"siteData":\{"key":(\d+),"siteType":3,', html)
    if expected_school and not site:
        return None
    for match in re.finditer(r'\{"key":\d+,"author":', html):
        try:
            item, _ = decoder.raw_decode(html, match.start())
            url = urlsplit(item.get("urlSlug") or "")
            attribution = urlsplit(item.get("attributionUrl") or "")
            published = datetime.fromisoformat(item["postTime"].replace("Z", "+00:00"))
            if not now - timedelta(days=5) <= published <= now + timedelta(minutes=5):
                continue
        except (ValueError, TypeError, KeyError):
            continue
        path = ARTICLE.fullmatch(url.path)
        if (url.scheme != "https" or url.netloc not in ("247sports.com", "www.247sports.com")
                or not path or item.get("isExternal") or item.get("sport") != "Basketball"):
            continue
        slug = path.group(1).lower()
        # The site rewrites syndicated article paths under the current school.
        # Match the originating desk as well as the displayed article path.
        if (attribution.scheme != "https" or attribution.netloc not in ("247sports.com", "www.247sports.com")
                or attribution.path.rstrip("/").lower() != f"/college/{slug}"
                or (expected_school and item.get("siteKey") != int(site.group(1)))):
            continue
        title = " ".join((item.get("title") or "").split())
        if slug not in schools or (expected_school and slug != expected_school) or not title or OTHER_SPORT.search(title):
            continue
        evidence = " ".join([title, item.get("label") or "", item.get("summary") or ""])
        edition = "women" if WOMEN.search(evidence) else "men" if item.get("label") == "NCAA BK" else None
        if not edition:
            continue
        stories[item["key"]] = {
            "id": item["key"], "school": schools[slug], "slug": slug,
            "verified_school_origin": True, "title": title, "url": "https://247sports.com" + url.path,
            "published_at": published.isoformat(), "gender": edition, "vip": item.get("vip") is True,
        }
    return list(stories.values())


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--schools", type=int, default=90)
    args = parser.parse_args()
    now = datetime.now(timezone.utc)
    prior = json.loads(OUTPUT.read_text()) if OUTPUT.exists() else {}
    checked = prior.get("checked", {})
    schools = dict(json.loads(DIRECTORY.read_text()))
    # Start with a national feed, then rotate through the publisher's school sites.
    # Prefer the earliest unchecked sites, including sites with sparse coverage.
    rotation = sorted(schools, key=lambda slug: (checked.get(slug, {}).get("at", ""), slug))
    priority = ["indiana", "duke", "uconn", "kansas", "kentucky", "north-carolina",
                "purdue", "michigan-state", "michigan", "florida", "south-carolina", "iowa",
                "lsu", "ucla"]
    rotation = list(dict.fromkeys([slug for slug in priority if slug in schools] + rotation))

    def collect(slug):
        base = f"/college/{slug}" if slug else ""
        paths = [f"{base}/news/?sport=basketball"]
        if slug:
            paths.extend([f"{base}/news/?sport=Basketball", f"{base}/"])
        failures = []
        for index, path in enumerate(paths):
            try:
                request = Request("https://247sports.com" + path, headers={
                    "User-Agent": "Mozilla/5.0", "Accept": "text/html",
                })
                with urlopen(request, timeout=8) as response:
                    html = response.read(3_000_000).decode("utf-8", errors="replace")
                if is_client_challenge(html):
                    return slug, None, "publisher browser challenge"
                if '"postTime"' in html and '"urlSlug"' in html:
                    stories = headlines(html, schools, now, slug)
                    if stories is not None and (not index or stories):
                        return slug, stories, None
                failures.append("missing school news")
            except HTTPError as error:
                reason = f"HTTP {error.code}"
                if reason in BLOCKED_RESPONSES:
                    return slug, None, reason
                failures.append(reason)
            except OSError as error:
                failures.append(type(error).__name__)
        return slug, None, " / ".join(failures)

    articles = {item["id"]: item for item in prior.get("articles", [])
                if item.get("verified_school_origin") and item["slug"] in schools
                and now - datetime.fromisoformat(item["published_at"]) <= timedelta(days=5)}
    successful_schools = 0
    failures = Counter()
    with ThreadPoolExecutor(max_workers=10) as pool:
        targets = [None, *rotation[:max(0, args.schools)]]
        probes = list(pool.map(collect, targets[:4]))
        if len(probes) >= 2 and all(reason in BLOCKED_RESPONSES for _, _, reason in probes):
            print(f"247Sports restricted automated access on all {len(probes)} probes; "
                  "skipped the rest of this run and kept the last verified wire.")
            return 3
        for slug, stories, failure in chain(probes, pool.map(collect, targets[4:])):
            if slug:
                previous = checked.get(slug, {})
                checked[slug] = {
                    "at": now.isoformat(), "available": stories is not None,
                    "last_success_at": now.isoformat() if stories is not None
                    else previous.get("last_success_at") or (previous.get("at") if previous.get("available") else None),
                }
            if stories is None:
                failures[failure] += 1
                continue
            successful_schools += bool(slug)
            articles.update((story["id"], story) for story in stories)
    if failures:
        print(f"247Sports incomplete checks: {dict(failures)}")
    if not successful_schools or not articles:
        print("No usable 247Sports school collection. Retained the last verified wire.")
        return 1
    ordered = sorted(articles.values(), key=lambda item: item["published_at"], reverse=True)
    OUTPUT.write_text(json.dumps({"updated_at": now.isoformat(), "checked": checked,
                                  "articles": ordered}, ensure_ascii=False, indent=2) + "\n")
    print(f"247Sports wire: {len(ordered)} headlines from {len({a['slug'] for a in ordered})} schools")


if __name__ == "__main__":
    raise SystemExit(main())
