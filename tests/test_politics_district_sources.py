import datetime as dt
from importlib import util
import json
from pathlib import Path
import sys
import unittest
from unittest.mock import patch

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/"scripts"))
import politics_district_sources as sources
from refresh_house_media import radio_rows

spec=util.spec_from_file_location("collector",ROOT/"scripts/collect-politics-district-news.py")
collector=util.module_from_spec(spec);spec.loader.exec_module(collector)

WI={"id":"WI-06","state":"WI","district":6,"at_large":False,
    "official_2026_candidate_snapshot":{"candidates":[{"name":"Jane Example"}]}}
FL={"id":"FL-20","state":"FL","district":20,"at_large":False}
ROSTER={"WI-06":{"member":{"name":"Glenn Grothman","bioguide":"G000576","last":"Grothman"}},
        "FL-20":{"member":None}}
NPR=("https://feeds.npr.org/1014/rss.xml","NPR","national",None,"radio")
SAMPLE_TIME=dt.datetime(2026,12,10,21,tzinfo=dt.timezone.utc)
def fixture(title, desc="Public program article",url="https://www.npr.org/2026/12/news?utm_source=feed"):
    return (f'''<rss><channel><title>Publisher Politics</title><item><title>{title}</title><description>{desc}</description>
    <link>{url}</link><pubDate>Wed, 09 Dec 2026 18:52:00 +0000</pubDate></item></channel></rss>''').encode()

class DistrictSourceTests(unittest.TestCase):
    def setUp(self):
        self.idx,_=sources.identity_index(ROSTER)
    def test_exact_clerk_identity_and_no_generic_national_distribution(self):
        title="Rep. Glenn Grothman responds to proposal"
        self.assertEqual(collector.relevance(title,WI,"Wisconsin",self.idx),"verified_current_house_member")
        self.assertIsNone(collector.relevance(title,FL,"Florida",self.idx))
        for title in ("Government funding deal reaches Congress", "Wisconsin governor announces spending plan",
                      "Glenn Grothman wins chess match","State Rep. Glenn Grothman in the Capitol"):
            self.assertIsNone(collector.relevance(title,WI,"Wisconsin",self.idx))
    def test_explicit_district_outlet_location_never_used_as_evidence(self):
        self.assertEqual(collector.relevance("Housing proposals in Wisconsin’s 6th Congressional District",WI,"Wisconsin",self.idx),"named_2026_district")
        self.assertIsNone(collector.relevance("Concerns in Wisconsin’s 5th Congressional District",WI,"Wisconsin",self.idx))
        self.assertEqual(collector.relevance("Jane Example campaigns ahead of election",WI,"Wisconsin",self.idx),"verified_2026_ballot_candidate")
    def test_publisher_redirect_preference_and_retention(self):
        with patch.object(collector,"NOW",SAMPLE_TIME):
            a=collector.item("A representative's statement","NPR","https://news.google.com/rss/articles/example",SAMPLE_TIME,"WI-06","verified_current_house_member","discovery","national","https://news.google.com/rss/search")
            b={**a,"url":"https://www.npr.org/news","source_kind":"publisher"}
            old={**a,"title":"An old headline","published_at":"2026-10-05T00:00:00Z"}
            self.assertEqual(collector.combine([a,b,old],[]),[b])
    def test_attribution_and_original_host(self):
        hit=sources.feed_items(fixture("Rep. Glenn Grothman on an issue"),NPR[0])[0]
        self.assertEqual(hit["url"],"https://www.npr.org/2026/12/news")
        for fake in ("https://example.org/segment","https://www.npr.org@example.org/segment","http://www.npr.org/segment"):
            self.assertFalse(sources.feed_items(fixture("Rep. Glenn Grothman on an issue",url=fake),NPR[0]))
    def test_in03_news_geography_is_source_and_district_specific(self):
        local=collector.IN03_LOCAL_FEEDS[0]
        in03={"id":"IN-03"}
        record={"title":"City Council approves road plan","metadata":"FORT WAYNE, Ind. — City officials voted on a road plan."}
        self.assertEqual(collector.district_geography(record,in03,"local",local[0]),"Fort Wayne")
        self.assertIsNone(collector.district_geography(record,{"id":"IN-02"},"local",local[0]))
        self.assertIsNone(collector.district_geography(record,in03,"local","https://example.org/feed"))
        self.assertIsNone(collector.district_geography(record,in03,"national",NPR[0]))
        self.assertEqual(collector.district_geography({"title":"A hospital in Fort Wayne to expand"},in03,"national",NPR[0]),"Fort Wayne")
        self.assertIsNone(collector.district_geography({"title":"Auburn hires new coach"},in03,"state","https://indianacapitalchronicle.com/feed/"))
        self.assertIsNone(collector.district_geography({"title":"Indiana legislature votes on bill"},in03,"state","https://indianacapitalchronicle.com/feed/"))
    def test_in03_paper_excludes_wrong_kpc_edition_and_unrelated_syndication(self):
        in03={"id":"IN-03"}
        url=collector.public_rss("www.kpcnews.com","thestar")
        row={"title":"County airport gets federal funds","url":"https://www.kpcnews.com/thestar/article_1.html",
             "metadata":"The DeKalb Airport is planning a new runway."}
        self.assertEqual(collector.district_geography(row,in03,"local",url),"DeKalb Airport")
        self.assertIsNone(collector.district_geography({**row,"url":"https://www.kpcnews.com/columnists/article_1.html"},in03,"local",url))
        self.assertIsNone(collector.district_geography({**row,"metadata":"The Chicago airport is planning a new runway."},in03,"local",url))
        self.assertIsNone(collector.district_geography(row,{"id":"IN-02"},"local",url))
    def test_in03_scope_balance_and_url_deduplication(self):
        def story(name,scope,days,**fields):
            return {**collector.item(name,"Publisher","https://example.org/"+name.replace(" ","-"),SAMPLE_TIME-dt.timedelta(days=days),
                                     "IN-03","verified_district_geography","publisher",scope,"https://example.org/feed"),**fields}
        local=[story("Local story "+str(i),"local",0) for i in range(14)]
        national=story("An older national original","national",3)
        state=story("A statewide story","state",2)
        with patch.object(collector,"NOW",SAMPLE_TIME):
            result=collector.combine([*local,state,national,{**national,"title":"Duplicate national original"}],[],balance_scopes=True)
        self.assertEqual(len(result),12)
        self.assertEqual({r["scope"] for r in result},{"local","state","national"})
        self.assertEqual(sum(r["scope"]=="national" for r in result),1)
    def test_radio_needs_explicit_participation_and_right_seat(self):
        title="Rep. Glenn Grothman on an issue"
        desc="Morning Edition speaks with Rep. Glenn Grothman about the bill."
        result=list(radio_rows(fixture(title,desc),NPR,ROSTER,SAMPLE_TIME.date()))
        self.assertEqual([x["district"] for x in result],["WI-06"])
        self.assertEqual(result[0]["source_headline"],title)
        self.assertEqual(list(radio_rows(fixture(title,"A presenter mentioned Rep. Glenn Grothman."),NPR,ROSTER,SAMPLE_TIME.date())),[])
        self.assertEqual(list(radio_rows(fixture("Rep. Unrelated Member on an issue",desc),NPR,ROSTER,SAMPLE_TIME.date())),[])
        self.assertEqual(list(radio_rows(fixture(title,desc),"https://www.npr.org NPR state FL radio".split(),ROSTER,SAMPLE_TIME.date())),[])
    def test_search_error_and_first_party_snapshot_coverage(self):
        def mock_get(url):raise OSError("source down")
        atlas=json.loads((ROOT/"politics-house-atlas.json").read_text())
        roster=json.loads((ROOT/"data/politics-house-media.json").read_text())["districts"]
        old={"districts":{"WI-06":{"news_checked_at":"2026-12-09T12:00:00Z","articles":[]}}}
        with patch.object(collector,"NOW",SAMPLE_TIME):
            data=collector.build(atlas,roster,old,batch=2,get=mock_get)
        self.assertEqual(len(data["districts"]),435)
        self.assertEqual(data["last_error_count"],2)
        self.assertEqual(data["districts"]["WI-06"]["news_checked_at"],"2026-12-09T12:00:00Z")
        self.assertFalse(data["districts"]["WI-06"].get("publisher_sources_checked_at"))
        for id in [atlas["districts"][0]["id"],atlas["districts"][1]["id"]]:
            self.assertEqual(data["districts"][id]["last_attempt_error"],"OSError")
            self.assertTrue(data["districts"][id]["news_attempted_at"])

if __name__=="__main__":unittest.main()
