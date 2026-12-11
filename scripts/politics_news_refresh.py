#!/usr/bin/env python3
"""Fetch links and headlines from publisher feeds; do not republish article text."""
from __future__ import annotations

import datetime as dt
import email.utils
import json
import os
import pathlib
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor

ROOT = pathlib.Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "politics-news.json"
REVIEWED = ROOT / "data" / "politics-news-reviewed-links.json"
REVIEWED_HOSTS = {
    "AP News": ("apnews.com",),
    "Reuters": ("reuters.com",),
    "The Washington Post": ("washingtonpost.com",),
}
UTC = dt.timezone.utc
NOW = lambda: dt.datetime.now(UTC)
USER_AGENT = "Political-Life-and-Times/1.0 (+https://jbryancoburn-netizen.github.io/sporting-life-times/politics.html; headline link syndication)"
FEEDS = (
    ("PBS News", "https://www.pbs.org/newshour/feeds/rss/politics", ("pbs.org",)),
    ("NPR", "https://feeds.npr.org/1014/rss.xml", ("npr.org",)),
    ("Axios", "https://api.axios.com/feed/", ("axios.com",)),
    ("ProPublica", "https://www.propublica.org/feeds/propublica/main", ("propublica.org",)),
    ("POLITICO", "https://rss.politico.com/politics-news.xml", ("politico.com",)),
    ("BBC News", "https://feeds.bbci.co.uk/news/world/us_and_canada/rss.xml", ("bbc.com", "bbc.co.uk")),
)
POLITICAL = re.compile(
    r"\b(election|congress|senat(?:e|or|ors)|house\s+of\s+representatives|"
    r"white house|president|trump|democrat|republican|legislation|lawmaker|"
    r"politic|political|vote|voter|ballot|governor|supreme court|"
    r"judg(?:e|es)|federal court|immigration|administration|"
    r"cabinet|campaign|tariff|justice department|department of justice|"
    r"scotus|capitol|midterm|polling|policy)\b", re.I
)
FEED_ATOM = "{http://www.w3.org/2005/Atom}"
def as_utc(value: str) -> dt.datetime | None:
    if not value:
        return None
    try:
        parsed = email.utils.parsedate_to_datetime(value)
        if parsed:
            return parsed.replace(tzinfo=parsed.tzinfo or UTC).astimezone(UTC)
    except (TypeError, ValueError, IndexError):
        pass
    try:
        parsed = dt.datetime.fromisoformat(value.replace("Z", "+00:00"))
        return parsed.replace(tzinfo=parsed.tzinfo or UTC).astimezone(UTC)
    except ValueError:
        return None

def node_text(node: ET.Element, *paths: str) -> str:
    for path in paths:
        item = node.find(path)
        if item is not None and item.text and item.text.strip():
            return " ".join(item.text.split())
    return ""

def actual_link(node: ET.Element, is_atom: bool) -> str:
    if is_atom:
        for item in node.findall(FEED_ATOM + "link"):
            if item.get("rel", "alternate") == "alternate" and item.get("href"):
                return item.get("href", "")
    return node_text(node, "link")

def allowed_article_link(raw: str, hosts: tuple[str, ...]) -> str | None:
    try:
        url = urllib.parse.urlsplit(raw.strip())
        hostname = (url.hostname or "").lower()
        if url.scheme != "https" or not hostname or url.username or url.password:
            return None
        if not any(hostname == h or hostname.endswith("." + h) for h in hosts):
            return None
        # Remove fragments and campaign tracking parameters without altering canonical paths.
        clean = urllib.parse.urlunsplit(("https", url.netloc, url.path, url.query, ""))
        return clean
    except ValueError:
        return None

def parse_feed(body: bytes, source: str, hosts: tuple[str, ...], now: dt.datetime) -> list[dict]:
    root = ET.fromstring(body)
    entries = root.findall("./channel/item")
    is_atom = False
    if not entries:
        entries = root.findall(FEED_ATOM + "entry")
        is_atom = True
    if not entries:
        raise ValueError("No RSS items or Atom entries")
    output = []
    for entry in entries[:150]:
        title = node_text(entry, "title", FEED_ATOM + "title")[:240].strip()
        link = allowed_article_link(actual_link(entry, is_atom), hosts)
        published = as_utc(node_text(entry, "pubDate", "date", FEED_ATOM + "published", FEED_ATOM + "updated"))
        if not title or not link or published is None:
            continue
        # Reject calendar/archive placeholders without suppressing legitimate short headlines.
        if re.fullmatch(r"(January|February|March|April|May|June|July|August|September|October|November|December)\s+20\d{2}", title, re.I):
            continue
        age = (now - published).total_seconds()
        if age < -5400 or age > 72 * 3600:
            continue
        # Publisher politics feeds are already curated; general feeds must match topic.
        if source in ("Axios", "ProPublica", "BBC News") and not POLITICAL.search(title):
            continue
        output.append({
            "title": title, "url": link, "source": source,
            "published_at": published.isoformat(timespec="seconds")
        })
    return output

def fetch_one(source: str, url: str, hosts: tuple[str, ...], now: dt.datetime) -> list[dict]:
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "Accept": "application/rss+xml, application/atom+xml, application/xml, text/xml, */*"})
    with urllib.request.urlopen(req, timeout=12) as res:
        if res.status != 200:
            raise RuntimeError("HTTP " + str(res.status))
        body = res.read(2_000_001)
        if len(body) > 2_000_000:
            raise ValueError("Feed exceeds allowed size")
    return parse_feed(body, source, hosts, now)

def build(fetcher=fetch_one, now: dt.datetime | None = None) -> dict:
    now = now or NOW()
    articles = []
    status = {}
    def provider(feed):
        source, url, hosts = feed
        try:
            found = fetcher(source, url, hosts, now)
            return source, found, {"status": "ok" if found else "no_recent_matching_stories", "count": len(found)}
        except Exception as error:
            return source, [], {"status": "error", "detail": str(error)[:115], "count": 0}
    with ThreadPoolExecutor(max_workers=len(FEEDS)) as pool:
        for source, found, report in pool.map(provider, FEEDS):
            articles.extend(found)
            status[source] = report
    # Avoid duplicate syndications, retain original publisher dates.
    dedup = {}
    for article in sorted(articles, key=lambda item: item["published_at"], reverse=True):
        key = article["url"].lower().rstrip("/")
        dedup.setdefault(key, article)
    articles = sorted(dedup.values(), key=lambda item: item["published_at"], reverse=True)[:90]
    successful = sum(item["status"] != "error" for item in status.values())
    return {
        "updated_at": now.isoformat(timespec="seconds"),
        "status": "ok" if successful >= 2 and len(articles) >= 4 else "insufficient_sources",
        "source_count": successful, "article_count": len(articles),
        "sources": status, "articles": articles,
        "editorial_policy": "Headline, publication date, publisher and direct link only. Article bodies and publisher images not republished.",
        "category": "U.S. politics"
    }

def retain_on_outage(data: dict, previous: dict) -> dict:
    """Keep recently verified headlines when their publisher feed times out."""
    checked = as_utc(data["updated_at"])
    if data.get("status") != "ok" or not checked:
        return data
    hosts_by_feed = {source: hosts for source, _, hosts in FEEDS}
    merged = {item["url"].lower().rstrip("/"): item for item in data["articles"]}
    for item in previous.get("articles", []):
        source = item.get("source", "")
        health = data["sources"].get(source, {})
        title = item.get("title")
        url = allowed_article_link(item.get("url", ""), hosts_by_feed.get(source, ()))
        published = as_utc(item.get("published_at", ""))
        if health.get("status") != "error" or not title or not url or not published:
            continue
        if not 0 <= (checked - published).total_seconds() <= 72 * 3600:
            continue
        merged.setdefault(url.lower().rstrip("/"), {
            "title": title[:240], "url": url, "source": source,
            "published_at": published.isoformat(timespec="seconds"), "retained": True
        })
    data["articles"] = sorted(merged.values(), key=lambda a: a["published_at"], reverse=True)[:90]
    data["article_count"] = len(data["articles"])
    return data


def merge_reviewed_links(data: dict, reviewed: dict, now: dt.datetime) -> dict:
    """Supplement the wire with time-bounded, directly verified publisher links."""
    checked = as_utc(reviewed.get("checked_at", ""))
    if not checked or not 0 <= (now - checked).total_seconds() <= 72 * 3600:
        return data
    articles = {item["url"].lower().rstrip("/"): item for item in data["articles"]}
    accepted = 0
    for item in reviewed.get("articles", []):
        source = item.get("source", "")
        title = item.get("title", "").strip()
        url = allowed_article_link(item.get("url", ""), REVIEWED_HOSTS.get(source, ()))
        published = as_utc(item.get("published_at", ""))
        if not url or not title or not published or published > checked:
            continue
        if not 0 <= (now - published).total_seconds() <= 72 * 3600:
            continue
        articles.setdefault(url.lower().rstrip("/"), {
            "title": title[:240], "url": url, "source": source,
            "published_at": published.isoformat(timespec="seconds"), "reviewed": True,
        })
        accepted += 1
    if not accepted:
        return data
    rows = sorted(articles.values(), key=lambda item: item["published_at"], reverse=True)[:90]
    return dict(data, articles=rows, article_count=len(rows), reviewed_at=checked.isoformat(timespec="seconds"))


def main() -> int:
    data = build()
    print("Politics news providers:", json.dumps(data["sources"], sort_keys=True))
    if data["status"] != "ok":
        print("Not publishing insufficient source coverage; retaining last good edition.", file=sys.stderr)
        return 1
    try:
        data = retain_on_outage(data, json.loads(OUTPUT.read_text(encoding="utf-8")))
    except (OSError, ValueError, TypeError):
        pass
    if REVIEWED.exists():
        data = merge_reviewed_links(data, json.loads(REVIEWED.read_text(encoding="utf-8")), NOW())
    OUTPUT.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print("Published", data["article_count"], "links from", data["source_count"], "reachable feeds.")
    return 0

if __name__ == "__main__":
    sys.exit(main())
