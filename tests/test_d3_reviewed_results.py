"""Release checks for exact first-party DIII finals and reviewed overrides."""

from datetime import date
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from recover_d3_first_party_finals import extract, official_index, reconcile


AS_OF = date(2026, 12, 9)
REVIEW = {
    "date": "2026-12-08",
    "away_org_id": 401,
    "home_org_id": 623,
    "away_score": 55,
    "home_score": 79,
    "neutral": False,
    "source_type": "official_box_score",
    "source_url": "https://salveathletics.com/sports/mens-basketball/stats/2026-27/umass-boston/boxscore/12280",
    "review_note": "Host box score verifies the final and teams.",
    "verified_at": "2026-12-09",
    "venue": "Rodgers Recreation Center",
    "venue_location": "Newport, RI",
}


def observation(owner, *, away_score=55, home_score=79):
    return {
        "date": REVIEW["date"],
        "away_org_id": REVIEW["away_org_id"],
        "home_org_id": REVIEW["home_org_id"],
        "away_score": away_score,
        "home_score": home_score,
        "neutral": False,
        "source_url": f"https://school{owner}.edu/sports/mens-basketball/schedule/2026-27",
        "owner_org_id": owner,
        "venue": "Reported campus venue",
        "venue_location": "Reported city",
    }


def school_grid(*, tbody=False):
    # Sidearm schedule payload serves direct TRs after THEAD, not always TBODY.
    rows = [
        ("December 8, 2026 (Tuesday)", "7:00 PM", "Home", "UMass Boston", "Newport, RI / Rodgers Recreation Center", "", "", "", "W, 79–55"),
        ("November 24, 2026 (Tuesday)", "7:00 PM", "Neutral", "Rhode Island College", "Newport, RI", "", "", "", "L, 65-75 (OT)"),
        ("November 27, 2026 (Friday)", "7:00 PM", "Away", "Rivier College", "Nashua, NH", "", "", "", "W, 51-72"),
        ("December 10, 2026 (Thursday)", "7:00 PM", "Home", "Connecticut College", "Newport, RI", "", "", "", "W, 80-70"),
        ("November 28, 2026 (Saturday)", "7:00 PM", "Home", "Nichols College (Exhibition)", "Newport, RI", "", "", "", "W, 82-80"),
    ]
    body = "".join("<tr>" + "".join(f"<td>{x}</td>" for x in row) + "</tr>" for row in rows)
    if tbody:
        body = f"<tbody>{body}</tbody>"
    header = "".join(f"<th>{x}</th>" for x in ("Date","Time","At","Opponent","Location","TV","Radio","Tournament","Result"))
    return "<title>2026-27 Men's Basketball Schedule</title>" + f"<table><thead><tr>{header}</tr></thead>{body}</table>"


class D3ReviewedResults(unittest.TestCase):
    def test_review_alone_reinstates_exact_final(self):
        finals, conflicts = reconcile([], reviewed=[REVIEW], as_of=AS_OF)
        self.assertEqual(conflicts, [])
        self.assertEqual(len(finals), 1)
        result = finals[0]
        for field in REVIEW:
            self.assertEqual(result[field], REVIEW[field])
        self.assertEqual(result["independent_school_count"], 0)
        self.assertEqual(result["sources"], [REVIEW["source_url"]])
        self.assertEqual(result["resolution"], "reviewed official box score or conference result")
        self.assertNotIn("owner_org_id", result)

    def test_conflicting_curated_reviews_remain_quarantined(self):
        contradictory = dict(REVIEW, away_score=56, source_url="https://conference.edu/final")
        finals, conflicts = reconcile([], reviewed=[REVIEW, contradictory], as_of=AS_OF)
        self.assertEqual(finals, [])
        self.assertEqual(conflicts[0]["key"], ("2026-12-08",401,623))
        self.assertEqual(conflicts[0]["reason"], "authoritative sources disagree")
        self.assertEqual(len(conflicts[0]["evidence"]), 2)

    def test_stale_future_and_malformed_reviews_never_reinstate_results(self):
        cases = [
            {"date": "2026-10-22"},
            {"date": "2026-12-10"},
            {"date": "2026-11-31"},
            {"date": None},
            {"verified_at": "2026-12-07"},
            {"verified_at": "2026-12-10T01:20:30Z"},
            {"verified_at": "2026-12-09T01:20:30"},
            {"away_org_id": True},
            {"source_url": "https://"},
            {"source_url": "https://untrusted-account@school.edu/test"},
            {"source_type": "unverified_fan_report"},
        ]
        for changes in cases:
            with self.subTest(changes=changes):
                self.assertEqual(reconcile([], reviewed=[dict(REVIEW, **changes)], as_of=AS_OF), ([], []))
        valid_observations = [observation(401),observation(623)]
        finals, conflicts = reconcile(valid_observations, reviewed=[dict(REVIEW,away_score=61,verified_at="2026-12-07")], as_of=AS_OF)
        self.assertEqual(conflicts, [])
        self.assertEqual(finals[0]["away_score"], 55)
        self.assertNotIn("resolution", finals[0])
        self.assertEqual(finals[0]["independent_school_count"], 2)

    def test_review_overrides_scraped_scores_and_keeps_source_history(self):
        scraped = [observation(401, away_score=54),observation(623, away_score=56)]
        corroboration = "https://example.edu/official-away-box"
        reviewed = dict(REVIEW,venue="",venue_location="",
                        corroborating_urls=[corroboration,"http://example.edu/unverified",None])
        finals, conflicts = reconcile(scraped, reviewed=[reviewed], as_of=AS_OF)
        self.assertEqual(conflicts, [])
        result = finals[0]
        self.assertEqual(result["away_score"],55)
        self.assertEqual(result["independent_school_count"],2)
        self.assertEqual(result["sources"], sorted([r["source_url"] for r in scraped]+[REVIEW["source_url"],corroboration]))
        self.assertEqual(result["venue"],"")

    def test_neutral_review_normalizes_orientation_and_scores_by_school(self):
        first = dict(REVIEW,neutral=True)
        reverse = dict(first,away_org_id=623,home_org_id=401,away_score=79,home_score=55,
                       source_url="https://conference.edu/final",venue="Inconsistent venue")
        finals, conflicts = reconcile([], reviewed=[first,reverse], as_of=AS_OF)
        self.assertEqual(conflicts, [])
        result = finals[0]
        self.assertEqual((result["away_org_id"],result["home_org_id"],result["away_score"],result["home_score"]),(401,623,55,79))
        self.assertEqual(result["venue"],"")
        self.assertEqual(result["independent_school_count"],0)

    def test_official_sidearm_direct_rows_recover_only_real_past_finals(self):
        schools = [(623,"Salve Regina University"),(401,"UMass Boston"),(578,"Rhode Island College"),
                   (579,"Rivier College"),(156,"Connecticut College"),(503,"Nichols College")]
        by_org, exact = official_index([dict(ncaa_org_id=k,name=n,membership_year=2027,d3_confirmed=True) for k,n in schools])
        kwargs = dict(gender="men",owner=623,url="https://salveathletics.com/sports/mens-basketball/schedule/2026-27?grid=true",
                      by_org=by_org,exact=exact,today=AS_OF.isoformat())
        direct = extract(school_grid(), **kwargs)
        self.assertEqual(extract(school_grid(tbody=True), **kwargs),direct)
        self.assertEqual(len(direct),2)
        first, neutral = direct
        self.assertEqual((first["away_org_id"],first["home_org_id"],first["away_score"],first["home_score"]),(401,623,55,79))
        self.assertEqual(first["venue"],"Rodgers Recreation Center")
        self.assertTrue(neutral["neutral"])
        self.assertEqual((neutral["away_org_id"],neutral["home_org_id"],neutral["away_score"],neutral["home_score"]),(578,623,75,65))
        with self.assertRaisesRegex(ValueError, "2026–27"):
            extract(school_grid().replace("2026-27", "2025-26"), **kwargs)
        wrong = dict(kwargs, gender="women")
        with self.assertRaisesRegex(ValueError, "Wrong women's sport"):
            extract(school_grid(), **wrong)


if __name__ == "__main__":
    unittest.main()
