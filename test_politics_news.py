"""Offline regression checks: no network or developer access needed."""
import datetime as dt
import unittest
from scripts import politics_news_refresh as news

class PoliticsNewsTests(unittest.TestCase):
    def test_rejects_untrusted_article_link(self):
        self.assertIsNone(news.allowed_article_link("https://phishing.invalid/a", ("npr.org",)))
        self.assertIsNone(news.allowed_article_link("http://www.npr.org/a", ("npr.org",)))
        self.assertIsNone(news.allowed_article_link("https://www.npr.org.evil.test/a", ("npr.org",)))
        self.assertIsNone(news.allowed_article_link("https://user@www.npr.org/a", ("npr.org",)))
        self.assertEqual(news.allowed_article_link("https://www.npr.org/a#ref", ("npr.org",)), "https://www.npr.org/a")
    def test_rss_parsing_and_date_filtering(self):
        now = dt.datetime(2026, 11, 1, 15, tzinfo=dt.timezone.utc)
        body = ("""<rss><channel><item><title>Senate election forecast</title><link>https://www.pbs.org/newshour/politics/test</link><pubDate>Sun, 01 Nov 2026 13:00:00 GMT</pubDate></item><item><title>Ancient story</title><link>https://www.pbs.org/newshour/politics/old</link><pubDate>Mon, 01 Sep 2025 10:00:00 GMT</pubDate></item></channel></rss>""").encode()
        result = news.parse_feed(body, "PBS News", ("pbs.org",), now)
        self.assertEqual(len(result), 1)
        self.assertEqual(result[0]["source"], "PBS News")
    def test_rejects_non_story_calendar_title(self):
        now = dt.datetime(2026, 11, 1, 15, tzinfo=dt.timezone.utc)
        body = b'<rss><channel><item><title>November 2026</title><link>https://www.pbs.org/newshour/politics/calendar</link><pubDate>Sun, 01 Nov 2026 13:00:00 GMT</pubDate></item></channel></rss>'
        self.assertEqual(news.parse_feed(body, "PBS News", ("pbs.org",), now), [])

    def test_atom(self):
        now = dt.datetime(2026, 11, 1, 15, tzinfo=dt.timezone.utc)
        body = b'<feed xmlns="http://www.w3.org/2005/Atom"><entry><title>Congress faces a vote</title><link rel="alternate" href="https://www.axios.com/a"/><published>2026-11-01T13:00:00Z</published></entry></feed>'
        result = news.parse_feed(body, "Axios", ("axios.com",), now)
        self.assertEqual(len(result), 1)
    def test_no_fabricated_data_on_failures(self):
        now = dt.datetime(2026, 11, 1, 15, tzinfo=dt.timezone.utc)
        def fail(*args):
            raise OSError("offline")
        report = news.build(fetcher=fail, now=now)
        self.assertEqual(report["articles"], [])
        self.assertEqual(report["status"], "insufficient_sources")

    def test_retains_only_recent_valid_originals_from_failed_providers(self):
        t = "2026-12-10T12:00:00+00:00"
        original = [{"title":"Verified old edition","url":"https://www.pbs.org/example","source":"PBS News","published_at":"2026-12-10T09:00:00+00:00"},
                    {"title":"Untrusted link","url":"https://example.net/example","source":"PBS News","published_at":"2026-12-10T09:00:00+00:00"},
                    {"title":"Too old","url":"https://www.pbs.org/expired","source":"PBS News","published_at":"2026-12-01T09:00:00+00:00"}]
        report = news.retain_on_outage({"status":"ok","updated_at":t,"sources":{"PBS News":{"status":"error"}},"articles":[]},
                                       {"articles":original})
        self.assertEqual(report["article_count"], 1)
        self.assertTrue(report["articles"][0]["retained"])
        self.assertEqual(report["articles"][0]["published_at"], original[0]["published_at"])

    def test_reviewed_links_keep_publisher_dates_and_do_not_mask_feed_age(self):
        now = dt.datetime(2026, 12, 11, 14, tzinfo=dt.timezone.utc)
        date = "2026-12-11T13:00:00+00:00"
        row = {"title": "Publisher headline", "source": "Reuters",
               "url": "https://www.reuters.com/verified/", "published_at": date}
        report = {"updated_at": "2026-12-10T20:00:00+00:00", "articles": [], "article_count": 0}
        supplement = {"checked_at": now.isoformat(), "articles": [
            row, row, dict(row, source="AP News"),
            dict(row, url="https://www.reuters.com/not-yet/", published_at="2026-12-11T15:00:00+00:00"),
            dict(row, url="https://www.reuters.com/expired/", published_at="2026-12-07T15:00:00+00:00"),
        ]}
        res = news.merge_reviewed_links(report, supplement, now)
        self.assertEqual(res["article_count"], 1)
        self.assertEqual(res["updated_at"], report["updated_at"])
        self.assertEqual(res["reviewed_at"], now.isoformat(timespec="seconds"))
        self.assertEqual(res["articles"][0], dict(row, reviewed=True))
        self.assertEqual(news.merge_reviewed_links(report, supplement, now + dt.timedelta(days=4)), report)

if __name__ == "__main__":
    unittest.main()
