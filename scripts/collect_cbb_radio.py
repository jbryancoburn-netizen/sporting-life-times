"""Collect game-specific radio links posted by official Division I athletics schedules."""
import argparse
import concurrent.futures
import datetime as dt
import json
import re
from pathlib import Path
from urllib.parse import urljoin, urlsplit, urlunsplit
from urllib.request import Request, urlopen

from lxml import html

DATA = Path(__file__).resolve().parents[1] / 'data'
SEASON = '2026-27'
DATE = re.compile(r'\b(Oct|Nov|Dec|Jan|Feb|Mar|Apr)[a-z]*\.?\s+(\d{1,2})\b', re.I)
MONTHS = {name: i for i, name in enumerate(('jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'), 1)}


def read(name):
    return json.loads((DATA / name).read_text())


def schedule_candidates(raw, gender):
    url = urlsplit(raw)
    root = "/sports/" + ("womens" if gender == "women" else "mens") + "-basketball/schedule"
    normalized = raw if raw.startswith("https://") and "schedule" in url.path and (
        (gender == "men" and re.search(r"/(?:mens-basketball|mbball|mbkb)/", url.path)) or
        (gender == "women" and re.search(r"/(?:womens-basketball|wbball|wbkb)/", url.path))) else ""
    direct = lambda path, query="": urlunsplit(("https", url.netloc, path, query, ""))
    # Full season schedule before /text (which often omits media controls).
    return list(dict.fromkeys(filter(None, [
        direct(root + "/" + SEASON), normalized if "/text" not in url.path else "",
        direct(root), direct(root + "/2026-2027"),
        normalized,
    ])))


def calendar_sources():
    men = {str(t['espn_id']): t['url'] for t in read('mbb-official-school-schedule-sources.json')['teams']
           if t.get('url', '').startswith('https://') and t.get('espn_id')}
    women = {}
    for path in sorted(DATA.glob('ncaaw-official-school-verification-batch-*.json')):
        for row in json.loads(path.read_text())['rows']:
            if row.get('source_url', '').startswith('https://'):
                women.setdefault(str(row['team_id']), row['source_url'])
    registry = read('ncaaw-2026-27-teams.json')
    rows = registry.get('teams', []) if isinstance(registry, dict) else registry
    women_ids = {str(t.get('team_id') or t.get('espn_id') or t.get('id')) for t in rows}
    for ident, url in men.items():
        if ident in women_ids:
            women.setdefault(ident, url)
    return [(gender, ident, schedule_candidates(url, gender))
            for gender, entries in [('men', men), ('women', women)] for ident, url in entries.items()]


def visible(node):
    return ' '.join(node.text_content().split())


def game_date(value):
    match = DATE.search(value)
    if not match:
        return ''
    month = MONTHS[match[1].lower()[:3]]
    return dt.date(2026 if month >= 10 else 2027, month, int(match[2])).isoformat()


def class_is(name):
    return 'contains(concat(" ",normalize-space(@class)," ")," ' + name + ' ")'


def sound_url(raw, base):
    if not raw:
        return ""
    href = urljoin(base, raw)
    u = urlsplit(href)
    # Same-site legacy http is frequently a harmless redirect to the signed
    # public https route. Never convert an unverified third-party http target.
    if u.scheme == "http" and u.hostname == urlsplit(base).hostname and not u.username and not u.password:
        href = urlunsplit(("https", u.netloc, u.path, u.query, u.fragment))
        u = urlsplit(href)
    if u.scheme != "https" or not u.hostname or u.username or u.password:
        return ""
    if re.search(r"(?:^|\.)espn\.com$", u.hostname) and u.path.startswith("/watch"):
        return ""
    if re.search(r"(?:^|\.)(?:youtube\.com|youtu\.be|flosports\.tv|flocollege\.com)$",u.hostname):
        return ""
    return href if href != base else ""


def parse(document, url):
    classes = ("s-game-card", "sidearm-schedule-game", "schedule-item-block", "schedule-event-item")
    cards = document.xpath("//*[" + " or ".join(map(class_is, classes)) + "]")
    findings = {}
    ambiguous = set()
    for card in cards:
        dates = card.xpath('.//*[contains(@data-test-id,"header-game-date") or contains(@class,"sidearm-schedule-game-opponent-date") or contains(@class,"schedule-event-date__day") or contains(@class,"schedule-event-date__label")]')
        opponents = card.xpath('.//*[contains(@data-test-id,"header-team-opponent-link") or contains(@class,"sidearm-schedule-game-opponent-name") or contains(@class,"schedule-item-team__opponent") or contains(@class,"schedule-event-item-default__opponent-name")]')
        if not dates or not opponents:
            continue
        day = game_date(visible(dates[0]))
        opponent = visible(opponents[0])
        status = ' '.join(visible(n) for n in card.xpath('.//*[contains(@class,"game-status") or contains(@class,"game-result") or contains(@class,"event-status")]')[:4])
        if not day or not opponent or re.fullmatch(
            r"(?:TBA|TBD|To Be (?:Announced|Determined)|BYE|Opening Round|First (?:Round|Four)|Second Round|Third Round|"
            r"Quarter[- ]?finals?|Semi[- ]?finals?|(?:National )?(?:Championship|Finals?)|Sweet (?:16|Sixteen)|Elite Eight|Final Four)",
            opponent, re.I
        ) or re.search(r'cancel(?:ed|led)|postponed|exhibition|\(exh\.?\)', status+' '+opponent,re.I):
            continue
        radio, players = [], []
        # Named labels come from a dedicated radio field. Control links are
        # independently identified as audio before accepting their href.
        for a in card.xpath('.//a[@href]'):
            label = visible(a)
            accessible = a.get("aria-label","") + " " + a.get("title","")
            marked = "button-icon-audio" in a.get("class","") or re.match(r"^\s*(?:listen|audio)(?:\b|\s)",accessible,re.I)
            if not marked and not re.fullmatch(r'listen(?: live)?|live audio|radio',label,re.I):
                continue
            if re.search(r'watch|live stats',accessible,re.I):
                continue
            if target := sound_url(a.get("href"),url):
                if target not in players:
                    players.append(target)
        for node in card.xpath('.//*[contains(@class,"coverage-radio-content") or contains(@class,"header__tv-and-radio")]'):
            label = visible(node)
            named = re.search(r'\bRadio\s*:\s*(.+?)(?:\bTV\s*:|$)',label,re.I)
            if named:
                label = named[1].strip()
            elif "coverage-radio-content" not in node.get("class",""):
                continue
            label = re.sub(r"(?:\s+(?:Listen(?: Live)?|Live Stats|Watch)(?:\s+|$))+$", "", label, flags=re.I).strip()
            if not label or len(label)>110 or re.fullmatch(r'listen(?: live)?|audio|radio|tbd|n/a|none',label,re.I):
                continue
            if not any(v[0].casefold()==label.casefold() for v in radio):
                radio.append([label, players[0] if len(players)==1 else ""])
        if not radio:
            radio=[["Official game audio", href] for href in players]
        if radio:
            key=(day,opponent)
            prior=findings.setdefault(day,{}).get(opponent)
            if prior is not None and prior!=radio:
                ambiguous.add(key)
            findings[day][opponent]=radio
    for day,opponent in ambiguous:
        del findings[day][opponent]
        if not findings[day]:
            del findings[day]
    return findings, bool(cards)


def season_source(document, url, gender):
    # A generic redirect is accepted only if the public schedule title proves
    # both edition and season; a dated URL alone does not prove a successful parse.
    title=' '.join(document.xpath('//title/text()'))
    return bool(re.search(r"\b2026\s*[–—-]\s*(?:2027|27)\b",title) and
        re.search(r"\b"+gender+r"(?:['’]s|s)?\s+basketball\b",title,re.I) and
        "schedule" in url.lower())


def collect(job):
    gender, ident, candidates = job
    empty = None
    for url in candidates:
        try:
            request = Request(url, headers={"User-Agent":"Sporting Life and Times radio calendar / public listings"})
            with urlopen(request, timeout=9) as response:
                target = response.url
                if urlsplit(target).hostname.removeprefix("www.") != urlsplit(url).hostname.removeprefix("www."):
                    continue
                document = html.fromstring(response.read(7_000_000))
            if not season_source(document,target,gender):
                continue
            games, parsed = parse(document,target)
            if parsed and games:
                return gender, ident, {"source":target,"games":games}
            if parsed and empty is None:
                empty = {"source":target,"games":{}}
        except (OSError, ValueError, TypeError, IndexError):
            continue
    return gender, ident, empty


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--gap-first",action="store_true",help="Only check teams with no official calendar audio")
    parser.add_argument("--only",choices=("men","women"),help="Bound the source scan to one edition")
    parser.add_argument("--workers",type=int,default=10,choices=range(1,25),help="Concurrent first-party calendar requests")
    parser.add_argument("--out",type=Path,default=DATA)
    args=parser.parse_args()
    all_jobs=calendar_sources()
    prior={g:read(f"cbb-radio-calendar-{g}.json")["teams"] for g in ("men","women")}
    jobs=[j for j in all_jobs if (args.only is None or j[0]==args.only) and
          (not args.gap_first or not prior[j[0]].get(j[1],{}).get("games"))]
    result={g:dict(prior[g]) for g in prior}
    # A transport failure or a layout we do not recognize must not wipe previously sourced links.
    # Successful complete-season parses replace the record, allowing changed links to update.
    with concurrent.futures.ThreadPoolExecutor(max_workers=args.workers) as pool:
        for gender, ident, team in pool.map(collect, jobs):
            if team and (team["games"] or not result[gender].get(ident,{}).get("games")):
                result[gender][ident] = team
    args.out.mkdir(parents=True,exist_ok=True)
    for gender, teams in result.items():
        if args.only is not None and gender!=args.only:
            continue
        payload = {"season": SEASON, "attempted": sum(job[0] == gender for job in all_jobs),
                   "teams": dict(sorted(teams.items(),key=lambda row:int(row[0])))}
        output=args.out/f"cbb-radio-calendar-{gender}.json"
        tmp=output.with_suffix(".tmp")
        tmp.write_text(json.dumps(payload,separators=(",", ":"))+"\n")
        tmp.replace(output)
        print(gender, payload["attempted"],len(teams),sum(bool(t["games"]) for t in teams.values()),
              sum(sum(len(v) for v in t["games"].values()) for t in teams.values()),flush=True)


if __name__ == "__main__":
    main()
