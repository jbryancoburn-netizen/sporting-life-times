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
CSS = "slt-desk-switch.css"
STYLESHEET = f'<link rel="stylesheet" href="{CSS}?v=20261211">'
MARKER = 'data-slt-desk-switch'
# These are controlled HTML templates. Change only the boundaries, not the
# internals: serializing the document could alter inline HTML/JS or styles.
BODY = re.compile(r"<body\b[^>]*>", re.I)
SKIP = re.compile(r'\s*<a\b[^>]*\bclass\s*=\s*["\'][^"\']*\bskip(?:[-_][\w-]+)?\b[^"\']*["\'][^>]*>.*?</a>',re.I|re.S)
CBB_NAV = re.compile(r'(\bsrc\s*=\s*(["\'])cbb-edition-navigation\.js)(?:\?[^"\']*)?(\2)',re.I)
HEAD = re.compile(r"</head\s*>", re.I)
REDIRECT = re.compile(r'''<meta\b[^>]*\bhttp-equiv\s*=\s*["']?refresh\b''', re.I)

def add_switch(contents: str, page: str) -> str:
    if REDIRECT.search(contents) or MARKER in contents:
        return contents
    # The separate CBB header is rendered at runtime, so bust its cache when
    # staging the placement change. Existing non-CBB assets are unmodified.
    contents = CBB_NAV.sub(r"\g<1>?v=desk-switch-20261211\g<3>", contents)
    head = HEAD.search(contents)
    body = BODY.search(contents, head.end()) if head else None
    if not body:
        raise ValueError(f"{page}: unable to locate normal HTML header and body")
    skip = SKIP.match(contents, body.end())
    insert = skip.end() if skip else body.end()
    anchors = []
    for label, href in LINKS:
        current = ' aria-current="page"' if href == page else ""
        anchors.append(f'<a href="{href}"{current}>{escape(label)}</a>')
    links = "".join(anchors)
    bar = (f'\n<div role="navigation" aria-label="Newspaper desks" {MARKER}>'
           f'<div class="slt-desk-switch__inner">{links}</div></div>\n')
    return contents[:head.start()] + STYLESHEET + "\n" + contents[head.start():insert] + bar + contents[insert:]

def stage_desk_switch(directory: Path) -> int:
    for name in (CSS, *(url for _, url in LINKS)):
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
