from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import parse_qs, urlparse
import unittest

ROOT = Path(__file__).resolve().parents[1]

class Links(HTMLParser):
    def __init__(self, filename):
        super().__init__(convert_charrefs=True)
        self.links = []
        self.feed((ROOT / filename).read_text())

    def handle_starttag(self, tag, attrs):
        href = dict(attrs).get("href")
        if tag == "a" and href:
            self.links.append(urlparse(href))

    def has(self, path, **parameters):
        return any(link.path == path and
                   all(parse_qs(link.query).get(key) == [value]
                       for key, value in parameters.items())
                   for link in self.links)

class NavigationTest(unittest.TestCase):
    def test_politics_front_links_current_and_incoming(self):
        nav = Links("politics.html")
        for chamber in ("house", "senate"):
            self.assertTrue(nav.has("politics-members.html", chamber=chamber, congress="120"))
        self.assertTrue(nav.has("politics-members.html", chamber="senate"))
        self.assertTrue(nav.has("politics-house.html"))

    def test_house_desk_links_incoming_and_preserves_district_search(self):
        nav = Links("politics-house.html")
        self.assertTrue(nav.has("politics-members.html", chamber="house", congress="120"))
        self.assertIn('id="house-filters"', (ROOT / "politics-house.html").read_text())

if __name__ == "__main__":
    unittest.main()
