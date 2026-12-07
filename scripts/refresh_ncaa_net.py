"""Refresh the official Division I NET tables for the 2026–27 season."""
import json
import re
import sys
from datetime import date, datetime
from html.parser import HTMLParser
from pathlib import Path
from urllib.request import Request, urlopen

SEASON = "2026-27"


class RankingPage(HTMLParser):
    def __init__(self):
        super().__init__()
        self.text = []
        self.rows = []
        self.row = None
        self.cell = None

    def handle_starttag(self, tag, attrs):
        if tag == "tr":
            self.row = []
        elif tag in ("th", "td") and self.row is not None:
            self.cell = []

    def handle_data(self, data):
        self.text.append(data)
        if self.cell is not None:
            self.cell.append(data)

    def handle_endtag(self, tag):
        if tag in ("th", "td") and self.cell is not None:
            self.row.append(" ".join("".join(self.cell).split()))
            self.cell = None
        elif tag == "tr" and self.row is not None:
            self.rows.append(self.row)
            self.row = None


def snapshot(html, url):
    page = RankingPage()
    page.feed(html)
    heading = re.search(
        r"Through\s+Games\s+([A-Za-z]{3})\.?\s+(\d{1,2})[,]?\s+(\d{4})",
        " ".join(page.text), re.IGNORECASE,
    )
    if not heading:
        raise ValueError("NCAA through-games date is missing")
    as_of = datetime.strptime(" ".join(heading.groups()), "%b %d %Y").date()
    if not date(2026, 11, 1) <= as_of <= date(2027, 4, 30):
        raise ValueError(f"NCAA page has a date outside {SEASON}: {as_of}")

    rankings = [
        {"rank": int(row[0]), "team": row[1], "record": row[2], "conference": row[3]}
        for row in page.rows
        if len(row) >= 8 and row[0].isdigit() and row[1] and row[3]
        and re.fullmatch(r"\d+-\d+", row[2])
    ]
    by_rank = {row["rank"]: row for row in rankings}
    for cells in page.rows:
        if len(cells) < 13 or not cells[0].isdigit():
            continue
        ranks = cells[9:13]
        entry = by_rank.get(int(cells[0]))
        if entry and cells[1] == entry["team"] and all(re.fullmatch(r"\d+-\d+", value) for value in ranks):
            entry["quadrants"] = ranks
    if not 350 <= len(rankings) <= 375 or [
        row["rank"] for row in rankings
    ] != list(range(1, len(rankings) + 1)):
        raise ValueError(f"NCAA table is incomplete or out of order: {len(rankings)} rows")
    return {"season": SEASON, "as_of": as_of.isoformat(),
            "source_url": url, "rankings": rankings}


def refresh(gender):
    url = (
        f"https://www.ncaa.com/rankings/basketball-{gender}/d1/"
        f"ncaa-{gender}s-basketball-net-rankings"
    )
    request = Request(url, headers={"User-Agent": "Mozilla/5.0"})
    with urlopen(request, timeout=25) as response:
        data = snapshot(response.read().decode("utf-8"), url)
    destination = Path(f"data/ncaa-net-{gender}-{SEASON}.json")
    if destination.exists():
        previous = json.loads(destination.read_text(encoding="utf-8"))
        if data["as_of"] < previous["as_of"]:
            raise ValueError(f"NCAA page predates the saved {gender} snapshot")
    destination.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n",
                           encoding="utf-8")


if __name__ == "__main__":
    updated = False
    for edition in ("men", "women"):
        try:
            refresh(edition)
            updated = True
        except (OSError, ValueError) as error:
            print(f"{edition}: {error}", file=sys.stderr)
    sys.exit(0 if updated else 1)
