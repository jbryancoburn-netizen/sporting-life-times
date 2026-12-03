import datetime as dt
import unittest
from capture_cbb_pretipoff import candidates, extend, men_models, review_archived_venues, stamp, verify_venues
from unittest.mock import patch


class TestCapture(unittest.TestCase):
    def setUp(self):
        self.now=stamp('2026-12-03T02:00:00Z')
        self.days={dt.date(2026,12,2),dt.date(2026,12,3)}
        self.ids={'1':'ncaa:11','2':'ncaa:22'}
        self.archive={'season':'2026-27','predictions':[]}
        self.model=[(12.1,.78,'central-model','neutral')]

    def event(self, status='STATUS_SCHEDULED', time_valid=True, tip='2026-12-03T03:00:00Z', swap=False):
        home,away=('2','1') if swap else ('1','2')
        c={'competitors':[{'homeAway':'home','team':{'id':home}},{'homeAway':'away','team':{'id':away}}],
           'date':tip,'timeValid':time_valid,'neutralSite':True,'venue':{'fullName':'Tournament Arena'}}
        return {'id':'1234','status':{'type':{'name':status,'state':'pre'}},'competitions':[c]},'https://example.test'

    def capture(self, *events):
        games,review=candidates(events,self.ids,self.now,self.days)
        verify_venues(games,'men',{}, {'teams':[]})
        return games,review

    def test_confirmed_same_eastern_day_survives_utc_rollover(self):
        games,gaps=self.capture(self.event())
        self.assertFalse(gaps)
        self.assertEqual(games[0]['date'],'2026-12-02')
        new,gaps=extend(self.archive,games,self.model,self.now,'2026-12-02')
        self.assertFalse(gaps)
        self.assertEqual(new[0]['projected_home_margin'],12)
        self.assertLess(stamp(new[0]['captured_at_utc']),stamp(new[0]['tipoff_at_utc']))

    def test_unconfirmed_tbd_cancelled_and_started_never_archive(self):
        games,gaps=self.capture(self.event(time_valid=False),self.event('STATUS_CANCELED'),
                                self.event(tip='2026-12-03T00:30:00Z'))
        self.assertFalse(games)
        self.assertEqual(gaps[0]['reason'],'unconfirmed tip time')

    def test_immutable_and_revalidation_at_write(self):
        games,_=self.capture(self.event())
        original,_=extend(self.archive,games,self.model,self.now,'2026-12-02')
        already={'season':'2026-27','predictions':original}
        self.assertEqual(extend(already,games,[(30,.95,'new','neutral')],self.now,'2026-12-02'),([],[]))
        new,gaps=extend(self.archive,games,self.model,stamp('2026-12-03T03:01Z'),'2026-12-02')
        self.assertFalse(new)
        self.assertTrue(gaps)
        self.assertEqual(original[0]['projected_home_margin'],12)

    def test_conflicting_provider_identity_is_not_selected(self):
        games,gaps=self.capture(self.event(),self.event(swap=True))
        self.assertFalse(games)
        self.assertTrue(gaps)

    def test_known_home_court_flips_gcu_forecast_without_rewriting_old_pick(self):
        source = 'https://site.api.espn.com/example'
        event, _ = self.event(tip='2026-12-03T01:00:00Z')
        event['id']='401911401'
        competition=event['competitions'][0]
        competition.update(neutralSite=False,venue={'fullName':'Gallagher-Iba Arena'})
        now=stamp('2026-12-02T14:26:23Z')
        games,_=candidates([(event,source)],self.ids,now,self.days)
        crosswalk={'teams':[{'id':'ncaa:11','espn_id':'1'},{'id':'ncaa:22','espn_id':'2'}]}
        official='https://okstate.com/sports/mens-basketball/schedule/text/2026-27'
        registry={'teams':{'1':{'home_arena':'Gallagher-Iba Arena','home_arena_source':official}}}
        verify_venues(games,'men',registry,crosswalk)
        self.assertEqual(games[0]['venue_verification'],'verified_home')
        ratings={'rankings':[{'team_id':'ncaa:11','elo':1676.287},{'team_id':'ncaa:22','elo':1751.432}],
                 'parameters':{'home_edge':100}}
        with patch('capture_cbb_pretipoff.read',return_value={'parameters':{'elo_margin_slope':.05681226}}):
            models=men_models(games,ratings)
        new,gaps=extend(self.archive,games,models,now,'2026-12-01')
        self.assertFalse(gaps)
        self.assertEqual(new[0]['projected_home_margin'],1.5)
        self.assertEqual(new[0]['venue_source_url'],source)
        self.assertEqual(new[0]['venue_reference_url'],official)
        old={'season':'2026-27','predictions':[dict(new[0],projected_home_margin=-4.5)]}
        self.assertEqual(extend(old,games,models,now,'2026-12-01'),([],[]))
        self.assertEqual(old['predictions'][0]['projected_home_margin'],-4.5)

    def test_missing_and_disagreeing_sites_do_not_freeze_a_guess(self):
        one,_=self.event()
        one['competitions'][0].update(neutralSite=False,venue={'fullName':'Unmatched Arena'})
        games,_=self.capture((one,'https://example.test'))
        new,gaps=extend(self.archive,games,self.model,self.now,'2026-12-02')
        self.assertFalse(new)
        self.assertEqual(gaps[0]['status'],'unverified')
        two,_=self.event()
        games,_=self.capture((one,'https://example.test'),(two,'https://example.test'))
        self.assertEqual(games[0]['venue_verification'],'disputed')

    def test_women_requires_exact_site_venue_and_fixture_match(self):
        e,url=self.event()
        e['competitions'][0]['neutralSite']=False
        ids={'1':'1','2':'2'}
        games,_=candidates([(e,url)],ids,self.now,self.days)
        rolling=[{'id':'1234','home_id':'1','away_id':'2','date':games[0]['tipoff_at_utc'],
                  'venue':'Tournament Arena','neutral':False,'site_verified':True}]
        verify_venues(games,'women',{},rolling=rolling)
        self.assertEqual(games[0]['venue_verification'],'verified_home')
        games,_=candidates([(e,url)],ids,self.now,self.days)
        rolling[0]['home_id']='2'
        verify_venues(games,'women',{},rolling=rolling)
        self.assertEqual(games[0]['venue_verification'],'unverified')

    def test_official_override_matches_both_teams_and_keeps_earlier_receipts(self):
        e,url=self.event()
        e['competitions'][0].update(neutralSite=False, venue={'fullName':'Resch Center','id':'123',
                                      'address':{'city':'Green Bay'}})
        games,_=candidates([(e,url)],self.ids,self.now,self.days)
        record={'date':'2026-12-02','away_espn_id':'2','home_espn_id':'1',
                'arena':'Kress Center','neutral':False,'source_url':'https://greenbayphoenix.com/preview'}
        verify_venues(games,'men',{}, {'teams':[]},overrides={'1234':record})
        self.assertEqual(games[0]['venue_arena'],'Kress Center')
        old={'season':'2026-27','predictions':[{'id':'1234','date':'2026-12-02',
             'home_id':'ncaa:11','away_id':'ncaa:22','venue_verification':'unverified'}]}
        self.assertEqual(review_archived_venues(old,games)[0]['current_venue_status'],'verified_home')
        self.assertEqual(extend(old,games,self.model,self.now,'2026-12-02'),([],[]))
        self.assertEqual(old['predictions'][0]['venue_verification'],'unverified')
        verify_venues(games,'men',{}, {'teams':[]},overrides={'1234':dict(record,away_espn_id='3')})
        self.assertEqual(games[0]['venue_verification'],'disputed')
