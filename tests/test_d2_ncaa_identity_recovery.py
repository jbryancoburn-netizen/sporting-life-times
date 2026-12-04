import unittest
from scripts import build_d2_basketball as d2

class Recovery(unittest.TestCase):
    def test_point_loma_uses_ncaa_slug_in_both_editions(self):
        for gender,key,name in [('men','point-loma-nazarene','Point Loma Nazarene'),
                                ('women','point-loma-nazarene-university','Point Loma Nazarene University')]:
            teams={key:{'name':name,'city':'San Diego','d2_confirmed':True,'slug':''}}
            source={'name':'Point Loma','slug':'point-loma','official_ncaa_slug':'point-loma'}
            self.assertIsNone(d2.resolve_dii_team_id(source,d2.build_dii_team_lookup(teams)))
            d2.apply_published_ncaa_identities(gender,teams)
            self.assertEqual(d2.resolve_dii_team_id(source,d2.build_dii_team_lookup(teams)),key)
            self.assertEqual(teams[key]['ncaa_identity_id'],'27375')
    def test_maryville_missouri_does_not_merge_into_tennessee(self):
        teams={'maryville':{'name':'Maryville','city':'St. Louis','d2_confirmed':True,'slug':'maryville-tn'}}
        d2.apply_published_ncaa_identities('men',teams)
        lookup=d2.build_dii_team_lookup(teams)
        self.assertEqual(d2.resolve_dii_team_id({'name':'Maryville','slug':'maryville-mo','official_ncaa_slug':'maryville-mo'},lookup),'maryville')
        self.assertIsNone(d2.resolve_dii_team_id({'name':'Maryville','slug':'maryville-tn','official_ncaa_slug':'maryville-tn'},lookup))
    def test_wrong_division_and_ambiguous_existing_slug_fail_closed(self):
        team={'name':'Point Loma Nazarene','city':'San Diego','slug':'','d2_confirmed':True}
        teams={'point-loma-nazarene':dict(team,not_eligible_for_dii_elo=True)}
        self.assertEqual(d2.apply_published_ncaa_identities('men',teams)['applied'],0)
        with self.assertRaises(ValueError):
            d2.apply_published_ncaa_identities('men',{'point-loma-nazarene':team,'other':{'slug':'point-loma'}})
    def test_merge_recovered_final_keeps_fixture_provenance(self):
        old={'id':'old','date':'2026-11-28','away':'a','home':'b','status':'scheduled',
             'away_score':None,'home_score':None,'source_url':'https://official.example/schedule'}
        now={'id':'6678674','date':'2026-11-28','status':'final','away_score':75,'home_score':71,
             'source_url':'https://www.ncaa.com/game/6678674'}
        games={'old':old}
        self.assertEqual(d2.merge_ncaa_contest(games,now,'a','b'),'updated')
        self.assertEqual(len(games),1)
        self.assertEqual(games['old']['source_url'],'https://official.example/schedule')
        self.assertEqual(games['old']['ncaa_id'],'6678674')
        self.assertEqual(games['old']['home_score'],71)
