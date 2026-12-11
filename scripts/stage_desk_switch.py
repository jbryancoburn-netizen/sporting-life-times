"""Stage always-visible links between the newspaper's reader desks."""
from html import escape
from pathlib import Path
import re

LINKS = (
    ("Sports", "sports.html"),
    ("Politics", "politics.html"),
    ("Congress", "politics-members.html"),
    ("Supreme Court", "politics-supreme-court.html"),
)
QUICK_LINKS = (
    ("Daily Ledger", "ncaam-slate.html"),
    ("Conferences", "ncaam-conference.html"),
    ("NCAA NET", "ncaam-rankings.html?poll=net"),
    ("Forecast Ledger", "retro-forecast-ledger.html"),
    ("Conference projections", "cbb-conference-championship.html"),
    ("Bracket Watch", "ncaam-tournament.html"),
    ("NBA Scores", "nba-game-center.html"),
    ("Bills & Laws", "politics-legislation.html"),
)
CSS = "slt-desk-switch.css"
STYLESHEET = f'<link rel="stylesheet" href="{CSS}?v=20261211-shared-quick">'
MARKER = 'data-slt-desk-switch'
# These are controlled HTML templates. Change only the boundaries, not the
# internals: serializing the document could alter inline HTML/JS or styles.
BODY = re.compile(r"<body\b[^>]*>", re.I)
SKIP = re.compile(r'\s*<a\b[^>]*\bclass\s*=\s*["\'][^"\']*\bskip(?:[-_][\w-]+)?\b[^"\']*["\'][^>]*>.*?</a>',re.I|re.S)
CBB_ASSET = re.compile(r'(\b(?:src|href)\s*=\s*(["\'])(?:cbb-edition-navigation\.js|cbb-edition\.css))(?:\?[^"\']*)?(\2)',re.I)
HEAD = re.compile(r"</head\s*>", re.I)
REDIRECT = re.compile(r'''<meta\b[^>]*\bhttp-equiv\s*=\s*["']?refresh\b''', re.I)

def add_switch(contents: str, page: str) -> str:
    if REDIRECT.search(contents) or MARKER in contents:
        return contents
    # Refresh the separate CBB masthead and its pill stylesheet when
    # staging the placement change. Existing non-CBB assets are unmodified.
    contents = CBB_ASSET.sub(r"\g<1>?v=desk-switch-quick-20261211\g<3>", contents)
    head = HEAD.search(contents)
    body = BODY.search(contents, head.end()) if head else None
    if not body:
        raise ValueError(f"{page}: unable to locate normal HTML header and body")
    skip = SKIP.match(contents, body.end())
    insert = skip.end() if skip else body.end()
    def menu(links, label, primary):
        class_name = "slt-desk-switch__row"
        if not primary:
            class_name += " slt-desk-switch__row--quick"
        rendered = []
        for text, href in links:
            current = ' aria-current="page"' if href == page else ""
            rendered.append(f'<a href="{escape(href, quote=True)}"{current}>{escape(text)}</a>')
        caption = '' if primary else '<span class="slt-desk-switch__caption" aria-hidden="true">Quick links</span>'
        return (f'<div role="navigation" aria-label="{label}" class="{class_name}">'
                f'{caption}{"".join(rendered)}</div>')

    bar = (f'\n<div {MARKER}><div class="slt-desk-switch__inner">'
           f'{menu(LINKS, "Newspaper desks", True)}{menu(QUICK_LINKS, "Quick links", False)}</div></div>\n')
    return contents[:head.start()] + STYLESHEET + "\n" + contents[head.start():insert] + bar + contents[insert:]

def stage_desk_switch(directory: Path) -> int:
    for name in (CSS, *(url.split("?", 1)[0] for _, url in (*LINKS, *QUICK_LINKS))):
        if not (directory / name).is_file():
            raise ValueError(f"Desk switch destination or stylesheet missing: {name}")
    count = 0
    for path in sorted(directory.glob("*.html")):
        if path.name in {"404.html", "release-check.html"}:
            continue
        source = path.read_text(encoding="utf-8")
        staged = add_switch(source, path.name)
        if staged == source:
            continue
        path.write_text(staged, encoding="utf-8")
        count += 1
    return count
