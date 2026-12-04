#!/usr/bin/env python3
"""Collect public 247Sports school headlines and link to their original articles."""
import argparse
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from itertools import chain
from email.utils import parsedate_to_datetime
import json
from pathlib import Path
import re
from urllib.error import HTTPError
from urllib.parse import parse_qs, urlencode, urlsplit
from urllib.request import Request, urlopen
from xml.etree import ElementTree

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


INDEX_BASKETBALL = re.compile(r"\bbasketball\b|\b[wm]bb\b", re.I)
INDEX_WOMEN = re.compile(r"\b(?:womens|ncaaw)\b", re.I)
INDEX_OTHER_SPORT = re.compile(
    r"\bfootball\b|\bNFL\b|\bquarterback\b|\boffensive lineman\b|"
    r"\bdefensive lineman\b|\bwide receiver\b|\brunning back\b", re.I
)


def indexed_headlines(payload, schools, now, expected_school=None):
    stories = {}
    for item in ElementTree.fromstring(payload).findall("./channel/item"):
        title = " ".join((item.findtext("title") or "").split())
        link = urlsplit(item.findtext("link") or "")
        if link.hostname == "www.bing.com" and link.path == "/news/apiclick.aspx":
            link = urlsplit(parse_qs(link.query).get("url", [""])[0])
        path = ARTICLE.fullmatch(link.path)
        if link.scheme != "https" or link.netloc not in ("247sports.com", "www.247sports.com") or not path:
            continue
        slug = path.group(1).lower()
        article_id = re.search(r"-(\d+)/$", link.path)
        if slug not in schools or (expected_school and slug != expected_school) or not article_id or not title:
            continue
        try:
            published = parsedate_to_datetime(item.findtext("pubDate") or "")
        except (ValueError, TypeError, OverflowError):
            continue
        if not published.tzinfo or not now - timedelta(days=5) <= published <= now + timedelta(minutes=5):
            continue
        identifying_text = title + " " + link.path.replace("-", " ")
        evidence = identifying_text + " " + (item.findtext("description") or "")
        if not INDEX_BASKETBALL.search(identifying_text) or INDEX_OTHER_SPORT.search(evidence):
            continue
        key = int(article_id.group(1))
        stories[key] = {
            "id": key, "school": schools[slug], "slug": slug,
            "verified_school_origin": True, "title": title,
            "url": "https://247sports.com" + link.path,
            "published_at": published.isoformat(),
            "gender": "women" if WOMEN.search(evidence) or INDEX_WOMEN.search(evidence) else "men",
            "collection_source": "bing_news",
        }
    return stories


def refresh_from_index(schools, rotation, now, checked, articles):
    def collect(slug):
        scope = "/college/" + slug if slug else "/college"
        query = urlencode({"q": f"site:247sports.com{scope} basketball",
                           "format": "rss", "qft": 'interval="7"'})
        try:
            request = Request("https://www.bing.com/news/search?" + query,
                              headers={"User-Agent": "Sporting Life & Times news collector"})
            with urlopen(request, timeout=10) as response:
                return indexed_headlines(response.read(2_000_000), schools, now, slug)
        except (OSError, ElementTree.ParseError, ValueError) as error:
            print(f"247Sports index unavailable for {slug or 'national'}: {error}")
            return {}

    targets = rotation[:24]
    indexed = {}
    with ThreadPoolExecutor(max_workers=5) as pool:
        for batch in pool.map(collect, [None, *targets]):
            indexed.update(batch)
    if not indexed:
        print("No verified 247Sports article links from the news index. Kept the saved wire.")
        return False

    for slug in targets:
        checked.setdefault(slug, {})["index_attempt_at"] = now.isoformat()
    for slug in {story["slug"] for story in indexed.values()}:
        checked.setdefault(slug, {}).update(at=now.isoformat(), available=True,
                                            last_success_at=now.isoformat(), source="bing_news")
    for key, story in indexed.items():
        if key not in articles or articles[key].get("collection_source") == "bing_news":
            articles[key] = story
    print(f"247Sports news index: {len(indexed)} eligible direct article links.")
    return True


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--schools", type=int, default=90)
    parser.add_argument("--indexed-fallback", action="store_true")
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
    blocked = False
    failures = Counter()
    with ThreadPoolExecutor(max_workers=10) as pool:
        targets = [None, *rotation[:max(0, args.schools)]]
        probes = list(pool.map(collect, targets[:4]))
        if len(probes) >= 2 and all(reason in BLOCKED_RESPONSES for _, _, reason in probes):
            print(f"247Sports restricted automated access on all {len(probes)} probes.")
            blocked = True
        results = () if blocked else chain(probes, pool.map(collect, targets[4:]))
        for slug, stories, failure in results:
            if slug:
                previous = checked.get(slug, {})
                checked[slug] = {
                    "index_attempt_at": previous.get("index_attempt_at", ""),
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
        fallback_rotation = sorted(schools, key=lambda slug: (
            checked.get(slug, {}).get("index_attempt_at", ""), slug))
        # Keep the national query and major school desks in every fallback run.
        index_targets = list(dict.fromkeys([slug for slug in priority if slug in schools] + fallback_rotation))
        if not args.indexed_fallback or not refresh_from_index(schools, index_targets, now, checked, articles):
            print("No usable 247Sports school collection. Retained the last verified wire.")
            return 3 if blocked else 1
    ordered = sorted(articles.values(), key=lambda item: item["published_at"], reverse=True)
    OUTPUT.write_text(json.dumps({"updated_at": now.isoformat(), "checked": checked,
                                  "articles": ordered}, ensure_ascii=False, indent=2) + "\n")
    print(f"247Sports wire: {len(ordered)} headlines from {len({a['slug'] for a in ordered})} schools")


if __name__ == "__main__":
    raise SystemExit(main())
