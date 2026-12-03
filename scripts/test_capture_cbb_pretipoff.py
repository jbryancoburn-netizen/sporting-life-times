import datetime as dt
import unittest
from capture_cbb_pretipoff import candidates, extend, stamp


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
           'date':tip,'timeValid':time_valid,'neutralSite':True}
        return {'id':'1234','status':{'type':{'name':status,'state':'pre'}},'competitions':[c]},'https://example.test'

    def capture(self, *events):
        return candidates(events,self.ids,self.now,self.days)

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
