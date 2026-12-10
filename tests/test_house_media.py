import datetime as dt
import importlib.util
from pathlib import Path
import sys
import unittest

p=Path(__file__).resolve().parents[1]/"scripts/refresh_house_media.py"
sys.path.insert(0,str(p.parent))
spec=importlib.util.spec_from_file_location("media",p)
media=importlib.util.module_from_spec(spec);spec.loader.exec_module(media)
PEOPLE={"WI-06":{"member":{"name":"Glenn Grothman","bioguide":"G000576","last":"Grothman"}},
        "MI-02":{"member":{"name":"John Moolenaar","bioguide":"M001194","last":"Moolenaar"}},
        "NY-05":{"member":{"name":"Gregory Meeks","bioguide":"M001137","last":"Meeks"}},
        "FL-20":{"member":None}}
TODAY=dt.date(2026,12,10)

class MediaTest(unittest.TestCase):
    def test_clerk_distinct_seats_delegate_and_vacancy(self):
        xml=b'''<MemberData publish-date="December 3, 2026"><members>
        <member><statedistrict>WI06</statedistrict><member-info><official-name>Glenn Grothman</official-name><bioguideID>G000576</bioguideID><lastname>Grothman</lastname></member-info></member>
        <member><statedistrict>FL20</statedistrict><member-info><official-name/><bioguideID/></member-info></member>
        <member><statedistrict>DC00</statedistrict><member-info><official-name>Eleanor Holmes Norton</official-name><bioguideID>N000147</bioguideID></member-info></member>
        </members></MemberData>'''
        v,roster=media.clerk_roster(xml,{"WI-06","FL-20"})
        self.assertEqual(v,"2026-12-03")
        self.assertEqual(roster["WI-06"]["member"]["bioguide"],"G000576")
        self.assertIsNone(roster["FL-20"]["member"])
        self.assertNotIn("DC-00",roster)
        with self.assertRaises(ValueError):media.clerk_roster(xml,{"WI-06","FL-20","CA-34"})

    def test_only_explicitly_booked_named_guests(self):
        sample='''<h1>Rep. John Moolenaar &amp; Rep. Gregory Meeks, Sunday on “This Week”</h1>
        <p>This is a listing for the show airing Sunday, December 13, 2026.</p>
        <p><b>Rep. John Moolenaar</b></p><p>Rep. Gregory Meeks</p><p>Rep. Glenn Grothman</p>'''
        result=list(media.abc_booking_rows(sample,"https://abcnews.com/lineup",PEOPLE,TODAY))
        self.assertEqual([r["district"] for r in result],["MI-02","NY-05"])
        self.assertEqual(result[0]["date"],"2026-12-13")
        self.assertEqual(result[0]["status"],"scheduled")
        self.assertNotIn("start",result[0])  # Not an individual airtime.
        for template in (sample.replace("airing", "discussed"),sample.replace("December 13", "December 6"),
                         sample.replace("Sunday on","speaks about")):
            self.assertEqual(list(media.abc_booking_rows(template,"https://abcnews.com/story",PEOPLE,TODAY)),[])

    def test_pbs_needs_participant_and_original_program_not_mention(self):
        item='''<item><title>Rep. Grothman on technology policy</title>
        <link>https://www.pbs.org/newshour/show/house-talk</link>
        <description>Our host spoke with Rep. Grothman about an export bill.</description>
        <pubDate>Wed, 09 Dec 2026 19:00:00 -0500</pubDate></item>'''
        feed=lambda i:("<rss><channel>"+i+"</channel></rss>").encode()
        result=list(media.pbs_rows(feed(item),PEOPLE,TODAY))
        self.assertEqual([r["district"] for r in result],["WI-06"])
        self.assertEqual(result[0]["date_basis"],"published")
        for variation in (item.replace("spoke with Rep.", "mentioned Rep."),
                          item.replace("/show/","/politics/"),
                          item.replace("Rep. Grothman on","News about Rep. Grothman on")):
            self.assertEqual(list(media.pbs_rows(feed(variation),PEOPLE,TODAY)),[])

    def test_time_validation_and_no_aggressive_deduction(self):
        r=media.record("WI-06",PEOPLE["WI-06"]["member"],"scheduled","2026-12-13","Some Show","Some Station","radio","local","https://example.org/show","A sourced plan",start="2026-12-13T18:00:00-06:00",timezone="America/Chicago")
        media.validate({"schema":1,"districts":PEOPLE,"appearances":[r],"sources":[]},set(PEOPLE))
        for start in ("2026-12-13T18:00:00","2026-12-13T01:00:00Z"):
            with self.assertRaises(ValueError):
                media.validate({"schema":1,"districts":PEOPLE,"appearances":[{**r,"start":start}],"sources":[]},set(PEOPLE))
        self.assertFalse(media.safe_url("https://pbs.org@example.org/fake"))

if __name__=="__main__":unittest.main()
