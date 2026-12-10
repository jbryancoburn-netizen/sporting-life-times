import json
import unittest
from datetime import date
from pathlib import Path

from scripts.d2_cross_division_games import collect
from scripts.d2_verified_records import record_results


EXPECTED = json.loads(r'''{
  "6648499": [
    "women",
    "2026-11-09",
    "rogers-state-university",
    "outside-oral-roberts",
    50,
    61,
    true,
    "Mabee Center · Tulsa, OK"
  ],
  "6655160": [
    "men",
    "2026-11-06",
    "roberts-wesleyan",
    "outside-kent-state",
    50,
    102,
    true,
    "Memorial Athletic and Convocation Center · Kent, OH"
  ],
  "6655872": [
    "men",
    "2026-11-18",
    "malone",
    "outside-wright-state",
    60,
    77,
    true,
    "Nutter Center · Fairborn, OH"
  ],
  "6657567": [
    "women",
    "2026-11-23",
    "outside-azusa-pacific",
    "chaminade-university",
    74,
    68,
    false,
    "McCabe Gym · Honolulu, HI"
  ],
  "6658360": [
    "women",
    "2026-11-09",
    "outside-azusa-pacific",
    "biola-university",
    42,
    59,
    false,
    "Chase Gym · La Mirada, CA"
  ],
  "6659735": [
    "women",
    "2026-11-18",
    "outside-stanton",
    "university-of-alaska-fairbanks",
    78,
    97,
    false,
    "Alaska Airlines Gymnasium · Fairbanks, AK"
  ],
  "6659736": [
    "women",
    "2026-11-20",
    "outside-stanton",
    "university-of-alaska-fairbanks",
    70,
    111,
    false,
    "Alaska Airlines Gymnasium · Fairbanks, AK"
  ],
  "6660013": [
    "women",
    "2026-11-27",
    "outside-cheyney",
    "virginia-state-university",
    36,
    71,
    false,
    "Multipurpose Center · Petersburg, VA"
  ],
  "6662114": [
    "men",
    "2026-11-16",
    "outside-clinton",
    "johnson-c-smith",
    56,
    59,
    false,
    "Brayboy Gymnasium · Charlotte, NC"
  ],
  "6662143": [
    "men",
    "2026-11-28",
    "outside-cheyney",
    "bowie-state",
    69,
    89,
    false,
    "A.C. Jordan Arena · Bowie, MD"
  ],
  "6667792": [
    "men",
    "2026-11-23",
    "outside-west-virginia-tech",
    "west-virginia-wesleyan",
    74,
    71,
    false,
    "Rockefeller Center · Buckhannon, WV"
  ],
  "6674895": [
    "men",
    "2026-11-18",
    "outside-stanton",
    "point-loma-nazarene",
    58,
    77,
    false,
    "Golden Gym · San Diego, CA"
  ],
  "6675881": [
    "men",
    "2026-11-10",
    "outside-paine",
    "north-greenville",
    54,
    78,
    false,
    "Hayes Gymnasium · Tigerville, SC"
  ],
  "6676359": [
    "men",
    "2026-11-21",
    "outside-ohio-christian",
    "kentucky-wesleyan",
    58,
    112,
    false,
    "Owensboro Sportscenter · Owensboro, KY"
  ],
  "6676566": [
    "men",
    "2026-11-25",
    "outside-ohio-christian",
    "ohio-dominican",
    42,
    82,
    false,
    "Alumni Hall · Columbus, OH"
  ],
  "6676920": [
    "men",
    "2026-11-24",
    "outside-ohio-christian",
    "ashland",
    70,
    127,
    false,
    "Charles Kates Gym · Ashland, OH"
  ],
  "6678585": [
    "men",
    "2026-11-24",
    "outside-ecclesia",
    "ouachita-baptist",
    57,
    127,
    false,
    "Vining Arena · Arkadelphia, AR"
  ],
  "6678722": [
    "men",
    "2026-11-19",
    "outside-ecclesia",
    "arkansas-tech",
    71,
    97,
    false,
    "Tucker Coliseum · Russellville, AR"
  ],
  "6679017": [
    "men",
    "2026-11-21",
    "outside-hannibal-lagrange",
    "mckendree",
    47,
    57,
    false,
    "Harry M. Statham Sports Center · Lebanon, IL"
  ],
  "6679026": [
    "men",
    "2026-11-30",
    "outside-ohio-christian",
    "tiffin",
    62,
    91,
    false,
    "Gillmor Student Center · Tiffin, OH"
  ],
  "6679062": [
    "men",
    "2026-11-24",
    "outside-florida-memorial",
    "nova-southeastern",
    70,
    103,
    false,
    "Rick Case Arena · Fort Lauderdale, FL"
  ],
  "6679612": [
    "men",
    "2026-11-30",
    "outside-clinton",
    "erskine",
    96,
    102,
    false,
    "Belk Arena · Due West, SC"
  ],
  "6679613": [
    "women",
    "2026-11-30",
    "outside-clinton",
    "erskine-college",
    60,
    76,
    false,
    "Belk Arena · Due West, SC"
  ]
}''')


class NovemberOutsideDivisionFinalsTests(unittest.TestCase):
    def setUp(self):
        path = Path(__file__).resolve().parents[1] / "data" / "d2-cross-division-2026-27.json"
        self.source = json.loads(path.read_text())
        for gender in ("men", "women"):
            self.source[gender]["games"] = [
                game for game in self.source[gender]["games"] if game["id"] in EXPECTED
            ]

    def test_exact_results_landing_in_correct_division_and_gender(self):
        for gender, expected_count, expected_exhibitions in (("men", 16, 2), ("women", 7, 1)):
            with self.subTest(gender=gender):
                expected = {gid: spec for gid, spec in EXPECTED.items() if spec[0] == gender}
                active = {team for spec in expected.values() for team in spec[2:4]
                          if not team.startswith("outside-")}
                teams = {school: {"d2_confirmed": True} for school in active}
                _, games = collect(teams, {}, self.source, gender, date(2026, 12, 10))
                self.assertEqual(len(games), expected_count)
                self.assertEqual(sum(g["exhibition"] for g in games), expected_exhibitions)
                for g in games:
                    self.assertEqual(
                        [gender, *(g[key] for key in ("date", "away", "home", "away_score",
                                                      "home_score", "exhibition", "venue"))],
                        expected[g["id"]])
                    self.assertTrue(g["nonmember_opponent"])
                    self.assertFalse(g["conference_game"])
                    self.assertFalse(g["elo_eligible"])
                    self.assertNotIn("retro_mens_pick", g)
                    self.assertNotIn("pred_home_pct", g)
                    self.assertTrue(g["official_box_url"].startswith("https://"))
                    self.assertNotEqual(*g["official_schedule_sources"])
                wins, losses = record_results(teams, [], games)
                self.assertEqual(sum(wins.values()) + sum(losses.values()), expected_count - expected_exhibitions)
                canonical = games[0]
                alias = {"ncaa-official-alias": {**canonical, "ncaa_id": canonical["id"]}}
                _, deduped = collect(teams, alias, self.source, gender, date(2026, 12, 10))
                self.assertNotIn(canonical["id"], [row["id"] for row in deduped])


if __name__ == "__main__":
    unittest.main()
