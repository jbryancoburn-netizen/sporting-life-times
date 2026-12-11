import datetime as dt
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from stage_politics_headlines import choose, dates

NOW = dt.datetime(2026, 12, 11, 15, tzinfo=dt.timezone.utc)


def sample(checked, newest):
    return {
        "updated_at": (NOW - dt.timedelta(minutes=checked)).isoformat(),
        "status": "ok", "source_count": 2, "article_count": 4,
        "sources": {"PBS News": {"status": "ok"}, "NPR": {"status": "ok"}},
        "articles": [
            {"title": f"Original number {i}", "source": "PBS News",
             "url": f"https://www.pbs.org/newshour/politics/item-{i}",
             "published_at": (NOW - dt.timedelta(minutes=newest+i)).isoformat()}
            for i in range(4)
        ],
    }


class HourlyHeadlinesTest(unittest.TestCase):
    def test_fresh_feed_does_not_call_publishers_twice(self):
        live = sample(10, 15)
        do_not_fetch = lambda: self.fail("The existing feed is current")
        self.assertEqual(choose(sample(80, 110), live, NOW, do_not_fetch, None, 45)[0], live)

    def test_expired_receipt_checks_existing_sources(self):
        new = sample(1, 7)
        out, reason = choose(sample(80, 110), None, NOW, lambda: new, None, 45)
        self.assertEqual(out, new)
        self.assertIn("publisher feeds checked", reason)

    def test_do_not_regress_publication_if_sources_are_delayed_or_invalid(self):
        old = sample(240, 270)
        recent_live = sample(60, 95)
        for failed in ({"status": "insufficient_sources"}, sample(0, 300)):
            self.assertEqual(choose(old, recent_live, NOW, lambda: failed, None, 45)[0], recent_live)

    def test_invalid_url_or_duplicate_is_not_a_snapshot(self):
        a = sample(10, 15)
        a["articles"][0]["url"] = "https://pbs.org.invalid/arbitrary"
        self.assertIsNone(dates(a, NOW))
        b = sample(10, 15)
        b["articles"][-1]["url"] = b["articles"][0]["url"]
        self.assertIsNone(dates(b, NOW))


if __name__ == "__main__":
    unittest.main()
