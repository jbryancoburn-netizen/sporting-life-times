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
AGE_LIMIT = timedelta(days=5)
PRIORITY = ("indiana", "duke", "kansas", "kentucky", "north-carolina", "purdue",
            "michigan-state", "michigan", "florida", "south-carolina", "iowa",
            "lsu", "ucla", "notre-dame", "north-carolina-state", "tennessee")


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
            "collection_source": "publisher",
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
            "collection_source": "bing_news", "verification": "publisher_url_in_public_index",
        }
    return stories


def index_targets(rotation, priorities, checked, now):
    """Cover both editions nationally and rotate distinct school searches.

    A successful empty RSS response still moves a school back in the queue;
    otherwise the same low-yield programs monopolize every scheduled refresh.
    """
    priority = [slug for slug in priorities if slug in rotation and
                not checked.get(slug, {}).get("index_attempt_at", "").startswith(now.date().isoformat())][:8]
    chosen = list(dict.fromkeys(priority + list(rotation)))[:24]
    return [(None, "basketball"), (None, '"women\'s basketball"'), (None, '"men\'s basketball"'),
            *((slug, "basketball") for slug in chosen)]


def refresh_from_index(schools, rotation, now, checked, articles, priorities=PRIORITY):
    def collect(target):
        slug, term = target
        scope = "/college/" + slug if slug else "/college"
        query = urlencode({"q": f"site:247sports.com{scope} {term}",
                           "format": "rss", "qft": 'interval="7"'})
        try:
            request = Request("https://www.bing.com/news/search?" + query,
                              headers={"User-Agent": "Sporting Life & Times public news index"})
            with urlopen(request, timeout=10) as response:
                payload = response.read(2_000_001)
            if len(payload) > 2_000_000 or ElementTree.fromstring(payload).find("channel") is None:
                raise ValueError("expected bounded public RSS feed")
            return slug, indexed_headlines(payload, schools, now, slug), None
        except (OSError, ElementTree.ParseError, ValueError) as error:
            print(f"247Sports index unavailable for {slug or term}: {error}")
            return slug, {}, type(error).__name__

    targets = index_targets(rotation, priorities, checked, now)
    indexed = {}
    successful_queries, failed_queries = 0, 0
    with ThreadPoolExecutor(max_workers=5) as pool:
        for slug, hits, error in pool.map(collect, targets):
            if slug:
                saved = checked.setdefault(slug, {})
                saved.update(index_attempt_at=now.isoformat(),
                             index_status="unavailable" if error else "no_match" if not hits else "matched")
                if not error:
                    saved["index_checked_at"] = now.isoformat()
            if error:
                failed_queries += 1
                continue
            successful_queries += 1
            indexed.update(hits)

    for slug in {story["slug"] for story in indexed.values()}:
        saved = checked.setdefault(slug, {})
        # A national index can find a team headline without querying that team's
        # desk, so do not conflate listing discovery and school-specific checks.
        saved["last_index_success_at"] = now.isoformat()
        saved["index_status"] = "matched"
    for key, story in indexed.items():
        # Preserve authoritative gender, timestamp, and VIP metadata when known.
        if key not in articles:
            articles[key] = story
        # Do not silently rewrite a saved article's timestamp when the index
        # re-crawls it, or call rediscovery a newly published story.
    print(f"247Sports public news index: {len(indexed)} eligible links across {successful_queries} successful queries.")
    return {"checked_at": now.isoformat(), "matched_articles": len(indexed),
            "successful_queries": successful_queries, "failed_queries": failed_queries,
            "last_match_at": now.isoformat() if indexed else None}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--schools", type=int, default=90)
    parser.add_argument("--indexed-fallback", action="store_true")
    args = parser.parse_args()
    now = datetime.now(timezone.utc)
    prior = json.loads(OUTPUT.read_text()) if OUTPUT.exists() else {}
    schools = dict(json.loads(DIRECTORY.read_text()))
    checked = {slug:dict(value) for slug,value in prior.get("checked",{}).items() if slug in schools and isinstance(value,dict)}
    for value in checked.values():
        if value.pop("source", None) == "bing_news":
            value["last_index_success_at"] = value.pop("last_success_at", None) or value.pop("at", None)
            value.pop("at", None)
            value.pop("available", None)
    # Start with a national feed, then rotate through the publisher's school sites.
    # Prefer the earliest unchecked sites, including sites with sparse coverage.
    rotation = sorted(schools, key=lambda slug: (checked.get(slug, {}).get("at", ""), slug))
    priority = PRIORITY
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

    articles = {}
    for item in prior.get("articles", []):
        try:
            when = datetime.fromisoformat(item["published_at"].replace("Z","+00:00"))
            if item.get("verified_school_origin") and item["slug"] in schools and now-AGE_LIMIT <= when <= now+timedelta(minutes=5):
                articles[int(item["id"])] = item
        except (KeyError, TypeError, ValueError):
            continue
    saved_ids = set(articles)
    successful_schools, direct_matches = 0, 0
    blocked = False
    failures = Counter()
    with ThreadPoolExecutor(max_workers=10) as pool:
        targets = [None, *rotation[:min(100,max(0,args.schools))]]
        probes = list(pool.map(collect, targets[:4]))
        if (any(reason == "HTTP 429" for _, _, reason in probes) or
                (len(probes) >= 2 and all(reason in BLOCKED_RESPONSES for _, _, reason in probes))):
            print("247Sports direct access blocked or rate limited; no more publisher requests in this run.")
            blocked = True
        results = probes if blocked else chain(probes, pool.map(collect, targets[4:]))
        for slug, stories, failure in results:
            if slug:
                saved = checked.setdefault(slug, {})
                if not saved.get("last_success_at") and saved.get("available"):
                    saved["last_success_at"] = saved.get("at")
                saved.update(at=now.isoformat(), available=stories is not None, direct_failure=failure)
                if stories is not None:
                    saved["last_success_at"] = now.isoformat()
            if stories is None:
                failures[failure] += 1
                continue
            successful_schools += bool(slug)
            direct_matches += len(stories)
            articles.update((story["id"], story) for story in stories)
    if failures:
        print(f"247Sports incomplete checks: {dict(failures)}")
    direct_ok = bool(successful_schools and articles)
    index = None
    if args.indexed_fallback and (not direct_ok or failures):
        fallback_rotation = sorted(schools, key=lambda slug: (
            checked.get(slug, {}).get("index_attempt_at", ""), slug))
        index = refresh_from_index(schools, fallback_rotation, now, checked, articles)
    if not direct_ok and not (index and index["matched_articles"]):
        print("No usable 247Sports school collection. Retained the last verified wire without changing its freshness.")
        return 3 if blocked else 1
    ordered = sorted(articles.values(), key=lambda item: (item["published_at"],item["id"]), reverse=True)
    meta_prior = prior.get("sources", {})
    prior_direct = meta_prior.get("publisher", {}).get("last_success_at")
    if not prior_direct:
        prior_direct = max((v.get("last_success_at") or "" for v in checked.values()),default="") or None
    if index and not index["last_match_at"]:
        index["last_match_at"] = meta_prior.get("public_index", {}).get("last_match_at")
    clock = now.isoformat()
    sources = {
        "publisher": {"checked_at": clock, "last_success_at": clock if successful_schools else prior_direct,
                      "status": "blocked" if blocked else "partial" if successful_schools and failures else
                                "reachable" if successful_schools else "unavailable",
                      "successful_schools": successful_schools, "matched_articles": direct_matches},
        "public_index": index or meta_prior.get("public_index"),
    }
    added = len(set(articles)-saved_ids)
    result = {"updated_at": clock, "checked": checked, "articles": ordered, "sources": sources,
              "articles_changed_at": clock if added else prior.get("articles_changed_at"),
              "new_articles": added,
              "newest_article_at": {gender: next((a["published_at"] for a in ordered if a.get("gender")==gender),None)
                                    for gender in ("men","women")}}
    tmp = OUTPUT.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n")
    tmp.replace(OUTPUT)
    print(f"247Sports wire: {len(ordered)} headlines from {len({a['slug'] for a in ordered})} schools; {added} new original links.")


if __name__ == "__main__":
    raise SystemExit(main())
