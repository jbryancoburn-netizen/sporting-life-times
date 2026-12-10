"""Shared curated original-publisher RSS and exact House identity helpers."""
from __future__ import annotations

import datetime as dt
from email.utils import parsedate_to_datetime
import html
import re
import unicodedata
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit
import xml.etree.ElementTree as ET

ROLE = r"(?:U\.?S\.?\s+)?(?:rep(?:resentative)?\.?|congress(?:man|woman|member))"
HOUSE_WORD = re.compile(r"(?<!\w)(?:congress(?:ional)?|u\.?s\.?\s*house|house\s+(?:committee|democrat|republican)|federal|capitol hill|lawmakers?|rep\.|representative)(?!\w)", re.I)
LOW_SIGNAL = re.compile(r"\b(?:latest polls|polling averages|betting odds|election odds|trading alert|stock trades?|stock purchases?|congressional trades?)\b", re.I)
ISO_DATE_LEAD = re.compile(r"^(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?\s+\d{1,2},\s+20\d\d:\s*", re.I)
SOURCE_BLOCK = {"quiver quantitative", "newsbreak: local news & alerts", "yahoo", "yahoo news", "aol.com", "substack", "news from the states"}
# First-party feeds checked as XML and current December 10, 2026. Keep limited
# scope labels; "local" or "state" describes the outlet, not the article topic.
# feed URL, outlet, scope, state restriction, formats accepted as interviews.
FEEDS = (
    ("https://feeds.npr.org/1014/rss.xml", "NPR", "national", None, "radio"),
    ("https://www.pbs.org/newshour/feeds/rss/politics", "PBS News Hour", "national", None, None),
    ("https://www.cbsnews.com/latest/rss/politics", "CBS News", "national", None, None),
    ("https://abcnews.com/abcnews/politicsheadlines", "ABC News", "national", None, None),
    ("https://www.theguardian.com/us-news/us-politics/rss", "The Guardian", "national", None, None),
    ("https://www.iowapublicradio.org/podcast/river-to-river/rss.xml", "Iowa Public Radio", "state", "IA", "radio"),
    ("https://iowacapitaldispatch.com/feed/", "Iowa Capital Dispatch", "state", "IA", None),
    ("https://www.wpr.org/topic/politics/feed", "Wisconsin Public Radio", "state", "WI", "radio"),
    ("https://wisconsinexaminer.com/feed/", "Wisconsin Examiner", "state", "WI", None),
    ("https://minnesotareformer.com/feed/", "Minnesota Reformer", "state", "MN", None),
    ("https://michiganadvance.com/feed/", "Michigan Advance", "state", "MI", None),
    ("https://ohiocapitaljournal.com/feed/", "Ohio Capital Journal", "state", "OH", None),
    ("https://www.houstonpublicmedia.org/feed/", "Houston Public Media", "local", "TX", "radio"),
    ("https://www.cpr.org/feed/", "Colorado Public Radio", "state", "CO", "radio"),
    ("https://www.wbur.org/rss", "WBUR", "local", "MA", "radio"),
    ("https://floridaphoenix.com/feed/", "Florida Phoenix", "state", "FL", None),
    ("https://www.wusf.org/podcast/florida-matters/rss.xml", "WUSF", "local", "FL", "radio"),
    ("https://penncapital-star.com/feed/", "Pennsylvania Capital-Star", "state", "PA", None),
    ("https://ncnewsline.com/feed/", "NC Newsline", "state", "NC", None),
    ("https://www.minnpost.com/feed/", "MinnPost", "state", "MN", None),
    ("https://calmatters.org/feed/", "CalMatters", "state", "CA", None),
    ("https://alaskabeacon.com/feed/", "Alaska Beacon", "state", "AK", None),
    ("https://azmirror.com/feed/", "Arizona Mirror", "state", "AZ", None),
    ("https://virginiamercury.com/feed/", "Virginia Mercury", "state", "VA", None),
    ("https://marylandmatters.org/feed/", "Maryland Matters", "state", "MD", None),
    ("https://georgiarecorder.com/feed/", "Georgia Recorder", "state", "GA", None),
    ("https://capitolnewsillinois.com/feed/", "Capitol News Illinois", "state", "IL", None),
    ("https://washingtonstatestandard.com/feed/", "Washington State Standard", "state", "WA", None),
    ("https://indianacapitalchronicle.com/feed/", "Indiana Capital Chronicle", "state", "IN", None),
)

HOST_EQUIVALENT = {
    "feeds.npr.org": {"npr.org"},
}

def scalar(value: str | None) -> str:
    return " ".join(html.unescape(re.sub(r"<[^>]{1,2000}>", " ", value or "")).split())

def textkey(value: str) -> str:
    s = unicodedata.normalize("NFKD", value.casefold())
    return re.sub(r"[^a-z0-9]+", " ", s.encode("ascii", "ignore").decode()).strip()

def canonical_original_url(raw: str, feed: str) -> str | None:
    """Accept only publisher-owned originals; exclude off-domain feed pointers."""
    try:
        u = urlsplit(raw)
        src = urlsplit(feed)
        host = (u.hostname or "").removeprefix("www.")
        authority = (src.hostname or "").removeprefix("www.")
        if u.scheme != "https" or u.username or u.password or u.port not in {None, 443} or not host or not u.path or u.path == "/":
            return None
        if host != authority and host not in HOST_EQUIVALENT.get(authority, set()):
            return None
        # Preserve identifying query parameters but not publisher analytics.
        q = urlencode([(k, v) for k, v in parse_qsl(u.query, keep_blank_values=True) if not k.lower().startswith("utm_") and k.lower() not in {"ftag", "output", "rss"}])
        return urlunsplit((u.scheme, u.netloc, u.path, q, ""))
    except (ValueError, TypeError):
        return None

def feed_items(raw: bytes, feed: str) -> list[dict]:
    xml = ET.fromstring(raw)
    channel = xml.find("channel")
    if channel is None:
        raise ValueError("RSS channel missing")
    found = []
    for node in channel.findall("item")[:100]:
        url = canonical_original_url(scalar(node.findtext("link")), feed)
        title = scalar(node.findtext("title"))
        try:
            day = parsedate_to_datetime(node.findtext("pubDate"))
            if day.tzinfo is None:
                continue
        except (TypeError, ValueError, OverflowError):
            continue
        if not url or not 12 <= len(title) <= 260 or LOW_SIGNAL.search(title):
            continue
        metadata = scalar(node.findtext("description"))[:2200]
        source = node.find("source")
        attribution = scalar(source.text if source is not None else "")
        found.append({"title":title,"url":url,"published_at":day.astimezone(dt.timezone.utc),"metadata":metadata,
                      "attribution":attribution,"has_audio":any((x.attrib.get("type") or "").startswith("audio/") for x in node.findall("enclosure"))})
    return found

def member_aliases(member: dict) -> set[str]:
    display = textkey(member.get("name", ""))
    last = textkey(member.get("last", ""))
    display = re.sub(r"\s+(?:jr|sr|ii|iii|iv|v)$", "", display)
    if not display or not last or " " not in display:
        return set()
    nickname=re.search(r'["“]([^"”]+)["”]',member.get("name",""))
    choices={display, display.split()[0]+" "+last}
    if nickname and textkey(nickname[1]):
        choices.add(textkey(nickname[1])+" "+last)
    return {name for name in choices if len(name) >= 7}

def identity_index(districts: dict) -> tuple[dict, dict]:
    collected: dict[str,list] = {}
    surnames: dict[str,list] = {}
    for did,row in districts.items():
        member=row.get("member") or {}
        if not member.get("bioguide"):
            continue
        for alias in member_aliases(member):
            collected.setdefault(alias,[]).append((did,member))
        last=textkey(member.get("last",""))
        if len(last)>=4:
            surnames.setdefault(last,[]).append((did,member))
    return ({k:v[0] for k,v in collected.items() if len(v)==1}, surnames)

def exact_title_members(title: str, index: dict, state: str | None = None) -> dict:
    # A play/game containing the same name as a representative is not news.
    if not HOUSE_WORD.search(title):
        return {}
    # Titles that explicitly identify a non-House role are not assigned by
    # name alone (state legislature, former/arguably unrelated national posts).
    if re.search(r"\b(?:state\s+(?:rep\.?|representative|senator)|senator\s|sen\.\s)",title,re.I) and not re.search(r"\b(?:U\.?S\.?\s+(?:rep|house)|congress)",title,re.I):
        return {}
    title_key = " "+textkey(title)+" "
    # Do not tag articles describing a prior officeholder. Such articles can
    # still appear via explicit district language.
    if re.search(r"\bformer\s+"+ROLE+r"\b",title,re.I):
        return {}
    return {did:person for alias,(did,person) in index.items() if (not state or did[:2]==state) and " "+alias+" " in title_key}

def source_scope(name: str) -> str:
    key=textkey(name)
    known = {textkey(x[1]):x[2] for x in FEEDS}
    known.update({"associated press":"national","ap news":"national","c span":"national","reuters":"national","politico":"national",
                  "cnn":"national","nbc news":"national","washington post":"national","the new york times":"national",
                  "usa today":"national","axios":"national","wispolitics":"state","texas tribune":"state"})
    return known.get(key, "unclassified")
