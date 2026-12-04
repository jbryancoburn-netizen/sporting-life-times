import datetime as dt
import urllib.parse as parse
import json
import unittest
from unittest.mock import patch

from scripts import build_d2_basketball as d2


class OfficialNCAASeasonYear(unittest.TestCase):
    def test_august_rollover_keeps_winter_games_in_starting_year(self):
        for day, year in [((2026, 7, 31), 2025), ((2026, 8, 1), 2026),
                          ((2026, 12, 3), 2026), ((2027, 1, 1), 2026),
                          ((2027, 4, 12), 2026), ((2027, 8, 1), 2027)]:
            with self.subTest(day=day):
                self.assertEqual(d2.ncaa_scoreboard_season_year(dt.date(*day)), year)

    def test_live_graphql_request_and_exact_verified_finals_from_both_editions(self):
        # Dec. 3 games: https://www.ncaa.com/game/6674883 and /6657792.
        for gender, sport, ident, scores, tip, epoch in [
            ('men', 'MBB', 6674883, (77,79), '10:00 PM ET', 1796353200),
            ('women', 'WBB', 6657792, (60,57), '8:00 PM ET', 1796346000),
        ]:
            with self.subTest(gender=gender):
                raw = {'contestId':ident, 'url':f'/game/{ident}', 'gameState':'F',
                    'startTime':'wrong-short-time', 'startTimeEpoch':epoch, 'hasStartTime':True,
                    'teams':[
                       {'seoname':'point-loma','nameShort':'Point Loma','score':scores[0],'isHome':False},
                       {'seoname':'jessup','nameShort':'Jessup','score':scores[1],'isHome':True},
                    ]}
                def feed(url):
                    target=parse.urlsplit(url)
                    if target.netloc=='sdataprod.ncaa.com':
                        variables=json.loads(parse.parse_qs(target.query)['variables'][0])
                        self.assertEqual(variables, {'sportCode':sport,'division':2,'seasonYear':2026,'contestDate':'2026/12/03'})
                        return {'data':{'contests':[raw]}}
                    if target.netloc=='ncaa-api.henrygd.me':
                        self.assertIn(f'/basketball-{gender}/d2/2026/12/03',target.path)
                        return {'games':[]}
                    return {'events':[]}
                with patch.object(d2,'get_json',side_effect=feed):
                    games, source=d2.fetch_day(gender,dt.date(2026,12,3))
                self.assertEqual(source,'NCAA official GraphQL')
                contest, away, home=games[0]
                key='point-loma-nazarene'+('-university' if gender=='women' else '')
                teams={key:{'name':'Point Loma Nazarene'+(' University' if gender=='women' else ''),
                            'city':'San Diego','slug':'','d2_confirmed':True},
                       'jessup':{'name':'Jessup','slug':'jessup','d2_confirmed':True}}
                pre=d2.build_dii_team_lookup(teams)
                self.assertIsNone(d2.resolve_dii_team_id(away,pre))
                d2.apply_published_ncaa_identities(gender,teams)
                lookup=d2.build_dii_team_lookup(teams)
                aa=d2.resolve_dii_team_id(away,lookup)
                hh=d2.resolve_dii_team_id(home,lookup)
                published={}
                self.assertEqual(d2.merge_ncaa_contest(published,contest,aa,hh),'added')
                final=published[str(ident)]
                self.assertEqual((final['away'],final['home']),(key,'jessup'))
                self.assertTrue(final['verified'])
                self.assertEqual((final['away_score'],final['home_score']),scores)
                self.assertEqual(final['start_time'],tip)
                raw['hasStartTime']=False
                unknown, _, _=d2.normalise_contest(raw,'2026/12/03',gender)
                self.assertEqual(unknown['start_time'],'')

    def test_existing_verified_fixture_and_final_remain_authoritative(self):
        future = {'id':'school-schedule-fixture', 'date':'2026-12-05', 'away':'point-loma', 'home':'jessup',
                  'status':'scheduled', 'verified':True, 'away_score':None, 'home_score':None,
                  'source_url':'https://plnusealions.com/schedule', 'start_time':'4:00 PM ET', 'network':'PacWest Network'}
        ledger = {future['id']:future.copy()}
        ncaa = {'id':'6657792','date':future['date'],'status':'scheduled','away_score':None,'home_score':None,
                'source_provider':'NCAA official GraphQL','source_url':'https://www.ncaa.com/game/6657792',
                'start_time':'6:00 PM ET','network':''}
        self.assertEqual(d2.merge_ncaa_contest(ledger,ncaa,'point-loma','jessup'),'updated')
        kept=ledger[future['id']]
        for key in ('id','source_url','start_time','network','verified'):
            self.assertEqual(kept[key],future[key])
        self.assertEqual(len(ledger),1)

        original={'id':'6657792','date':'2026-12-03','away':'point-loma','home':'jessup',
                  'status':'final','verified':True,'away_score':60,'home_score':57}
        ledger={original['id']:original.copy()}
        wrong={**ncaa,'status':'final','away_score':61,'home_score':57}
        for day in (original['date'],'2026-12-04'):
            with self.subTest(day=day):
                self.assertEqual(d2.merge_ncaa_contest(ledger,{**wrong,'date':day},'point-loma','jessup'),'score_conflict')
                self.assertEqual(ledger,{original['id']:original})


if __name__=='__main__':
    unittest.main()
