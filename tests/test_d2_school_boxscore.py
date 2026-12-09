import unittest

from scripts.d2_school_boxscore import parse_school_boxscore


def side(name,pts,shots):
    def cells():
        fields="MIN FG 3PT FT ORB-DRB REB PF A TO BLK STL PTS".split()
        values=[20,shots,"1-3","4-5","5-8",13,1,2,3,0,1,pts]
        return "".join(f'<td data-label="{key}">{value}</td>' for key,value in zip(fields,values))
    return f'''<table class="overall-stats full" sortable-table><caption>{name} {pts}</caption>
<tbody><tr><td>2</td><td><a class="boxscore_player_link">Example, Alex</a></td><td>*</td>{cells()}</tr></tbody>
<tfoot><tr><td></td><td>Totals</td><td>-</td>{cells()}</tr></tfoot></table>'''


class SchoolBoxscore(unittest.TestCase):
    def test_exact_date_schools_and_result_with_reversed_neutral_display(self):
        html='<title>Men\'s Basketball vs Away on 10/30/2026 - Box Score - School Athletics</title>'
        html+=side("Home School",25,"10-20")+side("Away School",23,"9-20")
        g={"id":"1","date":"2026-10-30","away":"a","home":"h","away_score":23,"home_score":25,"neutral":True}
        source={"away_name":"Away School","home_name":"Home School","url":"https://school.example/boxscore"}
        result=parse_school_boxscore(html,g,source,"men")
        self.assertEqual(result["away_stats"]["points"],23)
        self.assertEqual(result["home_players"][0]["name"],"Alex Example")
        self.assertIsNone(parse_school_boxscore(html,g,source,"women"))
        self.assertIsNone(parse_school_boxscore(html,{**g,"date":"2026-10-31"},source,"men"))
        self.assertIsNone(parse_school_boxscore(html,{**g,"away_score":24},source,"men"))
        self.assertIsNone(parse_school_boxscore(html,g,{**source,"away_name":"Other"},"men"))

    def test_full_game_box_ignores_separate_period_tabs(self):
        title="<title>Women's Basketball vs Away on 11/15/2026 - Box Score - School Athletics</title>"
        full=side("Home School",25,"10-20")+side("Away School",23,"9-20")
        quarter=side("Home School",13,"4-10")+side("Away School",9,"2-8")
        game={"id":"1","date":"2026-11-15","away":"a","home":"h","away_score":23,"home_score":25}
        source={"away_name":"Away School","home_name":"Home School","url":"https://school.example/boxscore"}
        html=title+'<div id="box-score">'+full+'</div><div id="1-box">'+quarter+'</div>'
        result=parse_school_boxscore(html,game,source,"women")
        self.assertEqual(result["away_stats"]["points"],23)
        self.assertEqual(result["home_stats"]["points"],25)
        self.assertIsNone(parse_school_boxscore(html,{**game,"away_score":9},source,"women"))
        # Never prefer an unrelated pane that happens to match both final scores.
        wrong=title+'<div id="box-score">'+quarter+'</div><div id="1-box">'+full+'</div>'
        self.assertIsNone(parse_school_boxscore(wrong,game,source,"women"))

    def test_official_conference_index_binding_rejects_unverified_or_reversed_scores(self):
        from scripts.d2_conference_boxscore_sources import discover
        html='''<tr><th scope="row"><span class="hide-on-small-down">12/03/2026</span></th>
<td><a href="boxscore.aspx?id=abc123&amp;path=mbball">* Away School <b>23</b>, Home School <b>25</b></a></td></tr>'''
        teams=[{"id":"a","name":"Away School"},{"id":"h","name":"Home School"}]
        game={"id":"g","date":"2026-12-03","away":"a","home":"h","away_score":23,"home_score":25,
              "status":"final","verified":True}
        url="https://gnacsports.com/stats.aspx?path=mbball&year=2026"
        result=discover(html,url,[game],teams,{},"men")
        self.assertIn("g",result)
        self.assertEqual(result["g"]["side_aliases"]["away"],["away school"])
        self.assertEqual(discover(html,url,[{**game,"away_score":25,"home_score":23}],teams,{},"men"),{})
        self.assertEqual(discover(html,url,[game],teams,{},"women"),{})
        self.assertEqual(discover(html,url,[game,{**game,"id":"duplicate"}],teams,{},"men"),{})


    def test_verified_hawaii_local_date_can_map_to_next_eastern_day(self):
        html='<title>Men\'s Basketball vs Away on 12/3/2026 - Box Score - School Athletics</title>'
        html+=side("Home School",25,"10-20")+side("Away School",23,"9-20")
        g={"id":"1","date":"2026-12-04","away":"a","home":"h","away_score":23,"home_score":25}
        proof={"away_name":"Away School","home_name":"Home School","url":"https://school.example/boxscore",
               "source_timezone":"Pacific/Honolulu","local_date":"2026-12-03","ledger_date":"2026-12-04",
               "local_tipoff":"19:00","time_source":"https://host.example/schedule"}
        self.assertIsNotNone(parse_school_boxscore(html,g,proof,"men"))
        self.assertIsNone(parse_school_boxscore(html,g,{**proof,"local_tipoff":"17:00"},"men"))
        self.assertIsNone(parse_school_boxscore(html,g,{**proof,"time_source":""},"men"))

    def test_reviewed_totals_reconcile_official_play_log_without_attributing_missing_basket(self):
        def period(events, scores):
            rows=[]
            for side,label in events:
                scores[side]+=1 if label=="FT" else 3 if label=="3PTR" else 2
                play=f"GOOD {label} by PLAYER"
                cells=["10:10",play if side==0 else "",scores[0],"",scores[1],
                       play if side==1 else "","","",""]
                rows.append("<tr>"+"".join(f"<td>{cell}</td>" for cell in cells)+"</tr>")
            return '<table class="play-by-play"><tbody>'+"".join(rows)+"</tbody></table>"

        def team(name, prior_points):
            # Remove extra attempts from the shared fixture: the event log below
            # has 2/2 FG, 1/1 from three, 4/4 at the line before the omitted dunk.
            return side(name,prior_points,"2-2").replace("1-3","1-1").replace("4-5","4-4")

        scores=[0,0]
        first=period([(s,p) for s in (0,1) for p in ("3PTR","LAYUP","FT")],scores)
        second=period([(s,"FT") for s in (0,1) for _ in range(3)]+[(1,"DUNK")],scores)
        html=('<title>Men\'s Basketball vs Away on 11/18/2026 - Box Score - School Athletics</title>'
              +'<section id="box-score">'+team("Away School",9)
              +team("Home School",9).replace("<caption>Home School 9","<caption>Home School 11")
              +'</section><section id="play-by-play">'+first+second+'</section>')
        game={"id":"1","date":"2026-11-18","away":"a","home":"h","away_score":9,"home_score":11}
        review={**game,"side":"home","original":{"fgm":2,"fga":2,"points":9},
                "corrected":{"fgm":3,"fga":3,"points":11},
                "corroborating_scorebook":"https://visitor.example/scorebook.pdf"}
        source={"away_name":"Away School","home_name":"Home School","url":"https://school.example/boxscore"}
        self.assertIsNone(parse_school_boxscore(html,game,source,"men"))
        source["reviewed_shooting"]=review
        box=parse_school_boxscore(html,game,source,"men")
        self.assertEqual((box["home_stats"]["fgm"],box["home_stats"]["fga"],box["home_stats"]["points"]),(3,3,11))
        self.assertEqual(box["home_players"],[])
        self.assertEqual(sum(p["points"] for p in box["away_players"]),9)
        self.assertEqual(box["boxscore_support_url"],review["corroborating_scorebook"])
        for game_change in ({"id":"another"},{"date":"2026-11-19"},{"home":"other"},{"home_score":9}):
            self.assertIsNone(parse_school_boxscore(html,{**game,**game_change},source,"men"))
        self.assertIsNone(parse_school_boxscore(html.replace("GOOD DUNK","MISS DUNK"),game,source,"men"))
        self.assertIsNone(parse_school_boxscore(html.replace("GOOD DUNK","GOOD 3PTR"),game,source,"men"))
