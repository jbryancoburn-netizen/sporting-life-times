#!/usr/bin/env python3
"""Keep the reader's headline feed current when the standalone job is delayed."""
from datetime import datetime, timedelta, timezone
import argparse
import json
from pathlib import Path
from urllib.request import Request, urlopen

import politics_news_refresh as news
PUBLIC = "https://jbryancoburn-netizen.github.io/sporting-life-times/politics-news.json"
HOSTS = {source: hosts for source, _, hosts in news.FEEDS} | news.REVIEWED_HOSTS
MAX_BYTES = 250_000


def timestamp(value):
    return news.as_utc(value) if isinstance(value, str) else None


def dates(data, now):
    """Validate a candidate feed and return latest original story, check time."""
    if not isinstance(data, dict) or data.get("status") != "ok":
        return None
    checked = timestamp(data.get("updated_at"))
    rows = data.get("articles")
    if (not checked or checked > now + timedelta(minutes=5) or not isinstance(rows, list)
            or not 4 <= len(rows) <= 90 or data.get("article_count") != len(rows)
            or not isinstance(data.get("source_count"), int) or data["source_count"] < 2
            or not isinstance(data.get("sources"), dict)):
        return None
    seen = set()
    newest = None
    for row in rows:
        if not isinstance(row, dict):
            return None
        raw_url, label = row.get("url"), row.get("source")
        if not isinstance(raw_url, str) or not isinstance(label, str):
            return None
        url = news.allowed_article_link(raw_url, HOSTS.get(label, ()))
        published = timestamp(row.get("published_at"))
        if (not url or not published or published > now + timedelta(minutes=5)
                or not isinstance(row.get("title"), str) or not row["title"].strip()):
            return None
        key = url.rstrip("/").lower()
        if key in seen:
            return None
        seen.add(key)
        newest = max(newest, published) if newest else published
    return newest, checked


def read_json(path):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None


def public_edition(now):
    req = Request(f"{PUBLIC}?staging-check={int(now.timestamp())}", headers={
        "User-Agent": news.USER_AGENT, "Accept": "application/json", "Cache-Control": "no-cache",
    })
    try:
        with urlopen(req, timeout=8) as response:
            raw = response.read(MAX_BYTES + 1)
            return json.loads(raw) if len(raw) <= MAX_BYTES else None
    except (OSError, ValueError):
        return None


def choose(current, previous, now, collect, reviewed, max_minutes):
    candidates = [(d, dates(d, now)) for d in (current, previous)]
    valid = [(d, times) for d, times in candidates if times is not None]
    base, times = max(valid, key=lambda x: x[1]) if valid else (None, None)
    if times and now - times[1] < timedelta(minutes=max_minutes):
        return base, "already checked within the hourly window"
    fresh = collect()
    fresh_times = dates(fresh, now)
    if fresh_times and base:
        fresh = news.retain_on_outage(fresh, base)
    if fresh_times and isinstance(reviewed, dict):
        fresh = news.merge_reviewed_links(fresh, reviewed, now)
    fresh_times = dates(fresh, now) if fresh_times else None
    if fresh_times and (not times or fresh_times[0] >= times[0]):
        return fresh, "publisher feeds checked for this Pages edition"
    return base, "no newer valid feed; retained the most recent verified edition"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--max-age-minutes", type=int, default=45, choices=range(1, 61))
    args = parser.parse_args()
    now = datetime.now(timezone.utc)
    current = read_json(news.OUTPUT)
    previous = public_edition(now)
    edition, decision = choose(current, previous, now,
        lambda: news.build(now=now), read_json(news.REVIEWED), args.max_age_minutes)
    if edition is not None and edition != current:
        tmp = news.OUTPUT.with_suffix(".staging.json")
        tmp.write_text(json.dumps(edition, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        tmp.replace(news.OUTPUT)
    if edition:
        print(f"Political headlines: {decision}; feed checked {edition['updated_at']}; "
              f"{len(edition['articles'])} original links.")
    else:
        print("::warning::No valid politics headline snapshot was available; did not replace the newsroom file.")


if __name__ == "__main__":
    main()
