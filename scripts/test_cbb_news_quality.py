#!/usr/bin/env python3
"""Regression tests for the two Hardwood Chronicle news editions."""
import unittest
from datetime import datetime, timedelta, timezone
from xml.sax.saxutils import escape

from refresh_cbb_national_news import (
    classify, choose, duplicate, link_type, parse_feed, score
)
from verify_cbb_news import verify


class Sports247IndexTests(unittest.TestCase):
    def test_index_requires_current_basketball_and_matching_publisher_school(self):
        from email.utils import format_datetime
        from urllib.parse import urlencode
        from refresh_cbb_247sports import indexed_headlines

        now = datetime.now(timezone.utc)
        def item(url, title, date=now, description=""):
            link = "https://www.bing.com/news/apiclick.aspx?" + urlencode({"url": url})
            return (f"<item><title>{escape(title)}</title><link>{escape(link)}</link>"
                    f"<pubDate>{format_datetime(date)}</pubDate>"
                    f"<description>{escape(description)}</description></item>")

        base = "https://247sports.com/college/indiana/article/"
        items = [
            item(base + "hoosiers-womens-basketball-recap-123/", "Hoosiers win"),
            item(base + "new-contract-124/", "Assistant coach retained", description="Basketball starts Friday"),
            item(base + "football-signing-day-basketball-125/", "Hoosiers sign quarterback"),
            item(base + "basketball-126/", "Old basketball story", now - timedelta(days=7)),
            item("https://247sports.com/college/duke/article/basketball-127/", "Duke basketball"),
            item("https://example.com/college/indiana/article/basketball-128/", "Indiana basketball"),
        ]
        rss = "<rss><channel>" + "".join(items) + "</channel></rss>"
        stories = indexed_headlines(rss, {"indiana": "Indiana", "duke": "Duke"}, now, "indiana")
        self.assertEqual(list(stories), [123])
        self.assertEqual(stories[123]["gender"], "women")
        self.assertEqual(stories[123]["url"], base + "hoosiers-womens-basketball-recap-123/")


class Sports247OutageTests(unittest.TestCase):
    def run_collector(self, responses):
        import json
        from pathlib import Path
        from tempfile import TemporaryDirectory
        from unittest.mock import MagicMock, patch
        import refresh_cbb_247sports as collector

        with TemporaryDirectory() as tmp:
            directory = Path(tmp) / "directory.json"
            wire = Path(tmp) / "wire.json"
            directory.write_text(json.dumps({slug: slug for slug in
                                             ["indiana", "duke", "kansas", "kentucky", "purdue"]}))
            original = b'{"updated_at":"2026-11-30T10:00:00+00:00","articles":[]}'
            wire.write_bytes(original)

            def response(request, timeout):
                out = MagicMock()
                out.__enter__.return_value.read.return_value = responses(request.full_url)
                return out

            with patch.object(collector, "DIRECTORY", directory), patch.object(collector, "OUTPUT", wire), \
                    patch.object(collector, "urlopen", side_effect=response) as fetch, patch("sys.argv", ["collector"]):
                status = collector.main()
                return status, fetch.call_count, wire.read_bytes() == original

    def test_challenge_stops_after_probes_and_keeps_original_wire(self):
        self.assertEqual(self.run_collector(lambda _: b"<title>Client Challenge</title>"), (3, 4, True))

    def test_national_only_response_does_not_mark_school_wire_fresh(self):
        self.assertEqual(self.run_collector(lambda url: b'<title>Client Challenge</title>' if '/college/' in url
                                            else b'"postTime":"bad","urlSlug":""'), (1, 6, True))

    def test_working_school_can_refresh_during_partial_outage(self):
        import json
        school = json.dumps({"key": 17, "author": "Reporter",
                              "urlSlug": "https://247sports.com/college/indiana/article/hoosiers-recap-123/",
                              "attributionUrl": "https://247sports.com/college/indiana/",
                              "postTime": datetime.now(timezone.utc).isoformat(),
                              "sport": "Basketball", "siteKey": 277, "label": "NCAA BK",
                              "title": "Indiana basketball recap"}, separators=(",", ":"))
        page = ('"siteData":{"key":277,"siteType":3,"name":"Indiana"} ' + school).encode()
        self.assertEqual(self.run_collector(lambda url: page if '/college/indiana/' in url
                                            else b'<title>Client Challenge</title>'), (None, 6, False))

    def test_index_fallback_never_claims_direct_success_and_preserves_urls(self):
        import json
        from pathlib import Path
        from tempfile import TemporaryDirectory
        from unittest.mock import MagicMock, patch
        from email.utils import format_datetime
        import refresh_cbb_247sports as collector

        now = datetime.now(timezone.utc)
        rss = (f'<rss><channel><item><title>Indiana women’s basketball</title>'
               f'<link>https://247sports.com/college/indiana/article/indiana-womens-basketball-123/</link>'
               f'<pubDate>{format_datetime(now)}</pubDate></item></channel></rss>').encode()
        def respond(request, timeout):
            out = MagicMock()
            if "247sports.com/" in request.full_url.split("?")[0]:
                body = b"<title>Client Challenge</title>"
            elif "%2Fcollege%2Fduke" in request.full_url:
                body = b"<rss><channel/></rss>"
            else:
                body = rss
            out.__enter__.return_value.read.return_value = body
            return out
        with TemporaryDirectory() as td:
            directory = Path(td) / "directory.json"
            wire = Path(td) / "wire.json"
            directory.write_text(json.dumps({"indiana":"Indiana","duke":"Duke","kansas":"Kansas"}))
            wire.write_text(json.dumps({"updated_at":"2026-12-02T14:00:00+00:00","articles":[],
                "checked":{"duke":{"at":"2026-12-02T14:00:00+00:00","available":True}}}))
            with patch.object(collector,"DIRECTORY",directory), patch.object(collector,"OUTPUT",wire), \
                 patch.object(collector,"urlopen",side_effect=respond) as get, \
                 patch("sys.argv",["collector","--indexed-fallback"]):
                self.assertIsNone(collector.main())
                initial = json.loads(wire.read_bytes())
                first_article = initial["articles"][0]
                self.assertIsNone(collector.main())
                second = json.loads(wire.read_bytes())
            self.assertEqual(initial["sources"]["publisher"]["status"], "blocked")
            self.assertEqual(initial["sources"]["publisher"]["successful_schools"], 0)
            self.assertEqual(initial["checked"]["duke"]["last_success_at"], "2026-12-02T14:00:00+00:00")
            self.assertFalse(initial["checked"]["duke"]["available"])
            self.assertEqual(initial["checked"]["duke"]["index_status"],"no_match")
            self.assertEqual(initial["new_articles"],1)
            self.assertEqual(second["new_articles"],0)
            self.assertEqual(second["articles"][0]["published_at"],first_article["published_at"])
            self.assertEqual(second["articles"][0]["url"],"https://247sports.com/college/indiana/article/indiana-womens-basketball-123/")
            self.assertIn("women",initial["newest_article_at"])
            self.assertTrue(any("women%27s+basketball" in args.args[0].full_url for args in get.call_args_list))

    def test_priority_does_not_starve_other_school_checks(self):
        import refresh_cbb_247sports as collector
        now = datetime.now(timezone.utc)
        queue = [f"other{i:02}" for i in range(30)]+["indiana","duke"]
        checked = {"indiana":{"index_attempt_at":now.isoformat()}}
        targets = collector.index_targets(queue,["indiana","duke"],checked,now)
        self.assertIn(("duke","basketball"),targets)
        self.assertNotIn(("indiana","basketball"),targets)
        self.assertIn((None,'"women\'s basketball"'),targets)
        self.assertEqual(len(targets),27)

    def test_legitimate_article_mentions_do_not_trigger_block_detection(self):
        from refresh_cbb_247sports import is_client_challenge
        self.assertFalse(is_client_challenge("<title>Indiana hoops</title><p>Client Challenge</p>"))



class HardwoodChronicleNewsTests(unittest.TestCase):
    def setUp(self):
        self.now = datetime.now(timezone.utc)

    def article(self, title, gender, *, source="CBS Sports", url="https://publisher.example/story",
                hours=2, evidence="explicit_title", origin="publisher RSS"):
        return {
            "title": title, "gender": gender, "source": source, "url": url,
            "published_at": (self.now - timedelta(hours=hours)).isoformat(),
            "gender_evidence": evidence, "origin": origin, "link_type": link_type(url)
        }

    def xml(self, title, url, source="CBS Sports"):
        from email.utils import format_datetime
        return (
            "<rss><channel><item><title>" + escape(title) + "</title>"
            "<link>" + escape(url) + "</link><source>" + escape(source) + "</source>"
            "<pubDate>" + format_datetime(self.now) + "</pubDate></item></channel></rss>"
        ).encode()

    def test_football_never_becomes_mens_basketball(self):
        title = "Colorado ends No. 14 Houston's CFP hopes with Friday night upset"
        self.assertIsNone(classify(title))
        self.assertIsNone(classify(title, trusted_feed_gender="men"))
        self.assertEqual(parse_feed(self.xml(title, "https://news.google.com/rss/articles/1"),
                                    source_name="Google News", discovered=True, now=self.now), [])

    def test_kentucky_mens_story_not_mislabeled_women(self):
        self.assertIsNone(classify("Kentucky hits last-second three to avoid upset, Mark Pope reacts"))
        self.assertEqual(choose([self.article(
            "Kentucky hits last-second three to avoid upset, Mark Pope reacts", "women",
            evidence="explicit_title", origin="national RSS"
        )], gender="women", now=self.now), [])

    def test_explicit_womens_and_mens_basketball_are_separate(self):
        self.assertEqual(classify("Tennessee women's basketball holds off Tennessee State"), "women")
        self.assertEqual(classify("UConn men's basketball downs Ohio State"), "men")
        self.assertIsNone(classify("Stanford women basketball and St. Mary's men basketball both win"))

    def test_ambiguous_search_query_gender_does_not_authorize_story(self):
        rss = self.xml("Kentucky survives Northern Arizona", "https://news.google.com/rss/articles/xyz")
        self.assertEqual(parse_feed(rss, source_name="Google News",
                                    discovered=True, now=self.now), [])
        direct = parse_feed(rss.replace(b"news.google.com/rss/articles/xyz", b"publisher.example/kentucky-basketball-report"),
                            source_name="ESPN Women's College Basketball",
                            trusted_gender="women", now=self.now)
        self.assertEqual(direct[0]["gender"], "women")
        self.assertEqual(direct[0]["gender_evidence"], "verified_basketball_feed")

    def test_general_sports_story_is_rejected_even_in_specialist_feeds(self):
        headline = "FAA ground stop triggers widespread travel chaos as teams scramble ahead of games"
        item = self.xml(headline, "https://example.org/sports/aviation-travel")
        for gender in ("men", "women"):
            self.assertEqual(parse_feed(item, source_name="The Athletic",
                                        trusted_gender=gender, now=self.now), [])
        self.assertEqual(choose([self.article(headline, "women",
                     evidence="verified_basketball_feed")],
                     gender="women", now=self.now), [])

    def test_direct_publisher_url_and_google_news_provenance(self):
        google = parse_feed(self.xml("UConn men's basketball tops Ohio State",
                    "https://news.google.com/rss/articles/abc"),
                    source_name="Google News", discovered=True, now=self.now)
        publisher = parse_feed(self.xml("UConn men's basketball tops Ohio State",
                    "https://example.org/story"), source_name="CBS Sports", now=self.now)
        self.assertEqual(google[0]["link_type"], "aggregator")
        self.assertEqual(publisher[0]["link_type"], "publisher")
        selected = choose(google + publisher, gender="men", now=self.now)
        self.assertEqual(len(selected), 1)
        self.assertEqual(selected[0]["link_type"], "publisher")

    def test_incorrect_gender_labels_rejected_even_in_old_feed(self):
        wrong = self.article("Texas women's basketball wins again", "men")
        self.assertEqual(choose([wrong], gender="men", now=self.now), [])
        wrong2 = self.article("Maryland men's basketball falls to Virginia", "women")
        self.assertEqual(choose([wrong2], gender="women", now=self.now), [])

    def test_routine_newer_school_story_does_not_outrank_upset(self):
        routine = self.article("Men's basketball continues home stand", "men", hours=1)
        upset = self.article("Men's basketball upsets No. 4 ranked team", "men", hours=6)
        self.assertGreater(score(upset, now=self.now), score(routine, now=self.now))

    def test_two_day_old_major_story_cannot_displace_todays_reporting(self):
        old = self.article("Women's basketball historic ranked upset", "women",
                           hours=53, url="https://old.example/sports/one")
        fresh = self.article("Women's basketball defeats ranked opponent", "women",
                             hours=5, url="https://fresh.example/sports/two")
        self.assertGreater(score(fresh, now=self.now), score(old, now=self.now))
        self.assertEqual(choose([old, fresh], gender="women", now=self.now)[0]["title"],
                         fresh["title"])

    def test_new_reports_win_over_old_high_scoring_wire(self):
        old = self.article("Men's basketball historic upset win", "men",
                           hours=33, url="https://old.example/sports/one")
        recent = self.article("Men's basketball leads conference race", "men",
                              hours=3, url="https://fresh.example/sports/two")
        ranked = choose([old, recent], gender="men", now=self.now)
        self.assertEqual(ranked[0]["title"], recent["title"])
        self.assertLessEqual((self.now - datetime.fromisoformat(ranked[0]["published_at"])).total_seconds()/3600, 18)

    def test_old_articles_removed_and_near_duplicates_deduped(self):
        first = self.article("UConn men's basketball defeats Ohio State 84 to 68", "men",
                             url="https://example.org/one")
        second = self.article("UConn men's basketball defeats Ohio State 84 to 68", "men",
                              url="https://other.example/two")
        expired = self.article("Duke men's basketball wins again", "men", hours=90)
        self.assertTrue(duplicate(first, second))
        self.assertEqual(len(choose([first, second, expired], gender="men", now=self.now)), 1)

    def test_verify_rejects_edition_contamination(self):
        stories = [
            self.article("UConn men's basketball beats Ohio State", "men", url="https://one.example/a"),
            self.article("Duke men's basketball wins big", "men", url="https://one.example/b"),
            self.article("Virginia men's basketball upsets rival", "men", url="https://one.example/c"),
            self.article("Tennessee women's basketball wins", "women", url="https://two.example/a"),
            self.article("Texas women's basketball tops opponent", "women", url="https://two.example/b"),
            self.article("UConn women's basketball defeats challenger", "women", url="https://two.example/c")
        ]
        data = {"updated_at": self.now.isoformat(), "articles": stories}
        self.assertIn("3 men's and 3 women's", verify(data, 30))
        data["articles"][3]["title"] = "Tennessee football ends season"
        with self.assertRaisesRegex(ValueError, "Misclassified"):
            verify(data, 30)


if __name__ == "__main__":
    unittest.main()
