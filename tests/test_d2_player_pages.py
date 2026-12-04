import copy
import unittest

from scripts.build_d2_player_pages import collect, game_impact, player_id

FINAL={"id":"6665918","date":"2026-12-04","status":"final","verified":True,"away":"vanguard","home":"chaminade",
       "away_score":80,"home_score":76,"ncaa_id":"6665918","neutral":False}
LEDGER={"division":"II","gender":"men","season":"2026-27","as_of":"2026-12-04","games":[FINAL],
        "teams":[{"id":"vanguard","name":"Vanguard"},{"id":"chaminade","name":"Chaminade"}]}
EVIDENCE={"season":"2026-27","men":{"vanguard":[{"name":"Verified Player","position":"G",
    "photo_url":"https://vanguard.example/image.png","photo_source_url":"https://vanguard.example/roster/1"},
    {"name":"Listed Player","position":"F"}]},"women":{"vanguard":[{"name":"Verified Player","photo_url":"https://wrong.example/1",
    "photo_source_url":"https://wrong.example/roster"}]}}
AWAY={"points":80,"fga":70,"fgm":30,"fta":27,"ftm":16,"orb":8,"reb":36,"tpa":24,"tpm":4,"to":9,"ast":14}
HOME={"points":76,"fga":63,"fgm":26,"fta":31,"ftm":20,"orb":11,"tpa":18,"tpm":4,"to":10}
BOX={**FINAL,"source_type":"ncaa","official_url":"https://www.ncaa.com/game/6665918/boxscore",
     "away_stats":AWAY,"home_stats":HOME,
     "away_players":[{"name":"Verified Player","points":40,"reb":5,"orb":2,"fga":20,"fgm":10,
                     "fta":21,"ftm":20,"stl":2,"blk":0,"ast":5,"to":1,"minutes":"32:30"},
                    {"name":"Unmatched Player","points":40,"minutes":"21.5"}],
     "home_players":[{"name":"Other Player","points":76}]}


class D2PlayerPages(unittest.TestCase):
    def test_roster_and_exact_archive_match_share_one_profile(self):
        idx,shards=collect(LEDGER,{FINAL["id"]:BOX},EVIDENCE)
        self.assertEqual(idx["coverage"]["players"],4)
        self.assertEqual(idx["coverage"]["players_with_photos"],1)
        self.assertEqual(idx["coverage"]["players_with_logs"],3)
        players={r["name"]:r for r in shards["vanguard"]["players"]}
        self.assertEqual(players["Verified Player"]["totals"]["points"],40)
        self.assertEqual(players["Verified Player"]["shooting"]["fg_pct"],50.0)
        self.assertEqual(players["Verified Player"]["game_log"][0]["minutes_seconds"],1950)
        self.assertEqual(players["Verified Player"]["photo_url"],"https://vanguard.example/image.png")
        self.assertEqual(players["Listed Player"]["games"],0)
        self.assertNotIn("photo_url",players["Unmatched Player"])
        self.assertNotIn("totals",idx["players"][0])

    def test_score_conflicts_and_wrong_roster_edition_fail_closed(self):
        corrupted={**BOX,"away_score":81}
        idx,shards=collect(LEDGER,{FINAL["id"]:corrupted},EVIDENCE)
        self.assertEqual(idx["coverage"]["players_with_logs"],0)
        self.assertEqual(idx["coverage"]["team_boxes"],0)
        self.assertEqual(set(shards),{"vanguard"})
        self.assertNotEqual(player_id("Jose Del Rio"),player_id("José Del Rio"))
        self.assertEqual(player_id(" Jose  Del Rio "),player_id("JOSE DEL RIO"))
        with self.assertRaises(ValueError):
            collect(LEDGER,{},{"season":"2025-26"})

    def test_missing_rebounds_remain_unknown_and_duplicate_names_are_withheld(self):
        d=copy.deepcopy(BOX)
        d["away_players"][0]["name"]="Unmatched Player"
        index,shards=collect(LEDGER,{FINAL["id"]:d},EVIDENCE)
        self.assertEqual(index["coverage"]["ambiguous_names_withheld"],1)
        self.assertNotIn("Unmatched Player",{r["name"] for r in shards["vanguard"]["players"]})
        other=shards["chaminade"]["players"][0]
        self.assertNotIn("reb",other["totals"])
        self.assertEqual(game_impact({"points":8,"fga":4,"fta":0,"orb":0,"ast":2,"to":1}),
                         {"retro_offense_impact":5.45})
