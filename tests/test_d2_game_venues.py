import json
import unittest
from datetime import date
from unittest.mock import patch

from scripts.d2_game_venues import GAME_URL, apply_venues, collect, enrich, parse_venue


class GameVenuesTest(unittest.TestCase):
    def setUp(self):
        self.e = {
            "@type": "SportsEvent",
            "identifier": "6660703",
            "startDate": "2026-12-05T16:30:00-05:00",
            "description": "Emporia St. vs Pittsburg St. NCAA DII Basketball Men game",
            "awayTeam": {"alternateName": "emporia-st"},
            "homeTeam": {"alternateName": "pittsburg-st"},
            "location": {"@type": "Place", "name": "John Lance Arena",
                         "address": {"addressLocality": "Pittsburg", "addressRegion": "KS"}},
        }
        self.game = {"id": "official-fixture", "ncaa_id": "6660703", "date": "2026-12-05",
                     "away": "emporia", "home": "pittsburg", "venue": "", "neutral": True,
                     "away_score": 60, "home_score": 58, "status": "final"}
        self.teams = {"emporia": {"slug": "emporia-st"}, "pittsburg": {"slug": "pittsburg-st"}}

    def html(self, *entries):
        return "".join('<script type="application/ld+json">' + json.dumps(x) + '</script>'
                       for x in (entries or (self.e,)))

    def parse(self, html, gender="men"):
        return parse_venue(html, "6660703", "2026-12-05", gender, "emporia-st", "pittsburg-st")

    def test_identity_and_place(self):
        self.assertEqual(self.parse(self.html()), "John Lance Arena · Pittsburg, KS")
        self.assertEqual(self.parse(self.html(), "women"), "")
        for field, value in (
            ("identifier", "6660704"), ("startDate", "2026-12-06T14:00:00-05:00"),
            ("homeTeam", {"alternateName": "wrong-team"}),
            ("eventStatus", "EventPostponed"),
            ("description", "NCAA DI Basketball Men game"),
        ):
            self.assertEqual(self.parse(self.html(dict(self.e, **{field: value}))), "")
        alternate = dict(self.e["location"], name="Alternate Gym")
        self.assertEqual(self.parse(self.html(self.e, dict(self.e, location=alternate))), "")
        self.assertEqual(self.parse(self.html(dict(self.e, location=dict(alternate, name="TBA")))), "")

    def test_only_updates_exact_unambiguous_venue_fields(self):
        entries = collect("men", [self.game], self.teams, lambda ident: self.html())
        before = self.game.copy()
        self.assertEqual(apply_venues([self.game], entries), 1)
        self.assertEqual(self.game["venue_source_url"], GAME_URL + "6660703")
        self.assertEqual({k: self.game[k] for k in before if k != "venue"},
                         {k: before[k] for k in before if k != "venue"})
        existing = dict(before, venue="Organizer confirmed venue")
        self.assertEqual(apply_venues([existing], entries, refresh=True), 0)
        self.assertEqual(apply_venues([before, before.copy()], entries), 0)
        self.assertEqual(apply_venues([dict(before, date="2026-12-04")], entries), 0)

    def test_rapid_uses_seed_without_fetch(self):
        with patch("scripts.d2_game_venues.collect") as fetch:
            result = enrich("men", [self.game], self.teams, date(2026, 12, 5), {
                "6660703": ["2026-12-05", "emporia", "pittsburg", "John Lance Arena · Pittsburg, KS"]})
            self.assertEqual(result["seed_applied"], 1)
            fetch.assert_not_called()


if __name__ == "__main__":
    unittest.main()
