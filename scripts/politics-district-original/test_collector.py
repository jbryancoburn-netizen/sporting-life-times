import hashlib,json,os,tempfile,unittest
from datetime import datetime,timedelta,timezone
from pathlib import Path
from unittest.mock import patch
import collect as c
HERE=Path(__file__).parent
STAMP=c.date('2026-12-11T17:05:00Z')
REGISTRY=HERE/'registry.json';GEO=HERE/'crosswalk.json';SHA=HERE/'crosswalk.sha256'
PILOT=Path('/tmp/national-original-local-wire/evidence.json')
SRC=dict(id='unit',name='Test Gazette',kind='rss',url='https://news.example/feed/',state='MN',
         _state_names=('minnesota','minn','mn'),articlePattern=r'^/stories/[a-z0-9-]+/?$',
         fallback_endpoints=[dict(kind='section',url='https://news.example/news/')])
HEAD='Duluth council adopts the city budget'
URL='https://news.example/stories/duluth-budget/'
EXTRAS=dict(bulk='Ordinary neighborhood.',zone='-06:00')

def story(url=URL,title=HEAD,lede='DULUTH, Minn. — The Duluth City Council approved its budget Tuesday.',author='Example Reporter',sec='Local reporting',stamp='2026-12-10T22:37:00-06:00'):
    meta=json.dumps(dict(**{'@type':'NewsArticle'},author={'name':author},articleSection=sec,datePublished=stamp))
    return f'<html><head><link rel="canonical" href="{url}"><script type="application/ld+json">{meta}</script></head><body><article><h1>{title}</h1><p>{lede}</p></article></body></html>'.encode()

def feed(items):
    ns=''.join(f'<item><title>{t}</title><link>{u}</link><pubDate>Fri, 11 Dec 2026 04:37:00 GMT</pubDate></item>' for t,u in items)
    return f'<?xml version="1.0"?><rss version="2.0"><channel>{ns}</channel></rss>'.encode()

class CollectorTests(unittest.TestCase):
 @classmethod
 def setUpClass(cls):
  cls.outlets,cls.g,cls.metadata,cls.sha,cls.protected=c.load_configuration(REGISTRY,GEO,SHA)

 def test_pinned_geometry_and_strict_split_detection(self):
  self.assertLess(GEO.stat().st_size,350_000)
  self.assertEqual(len(self.metadata['source_sha256']),1+2*len(self.metadata['states']))
  self.assertEqual(sum(len(g) for g in self.g.values()),910)
  self.assertEqual(sum(x['entire'] for g in self.g.values() for x in g.values()),780)
  self.assertEqual(c.match({'state':'IA'},self.g,'West Des Moines council votes on city utilities')[1],'split_or_unresolved_place')
  for st,city,seat in [('AR','Fayetteville','AR-03'),('CT','Hartford','CT-01'),('CT','Stamford','CT-04'),('FL','Pensacola','FL-01'),('HI','Hilo','HI-02'),('KS','Wichita','KS-04'),('OR','Eugene','OR-04'),('SC','Myrtle Beach','SC-07'),('WV','Morgantown','WV-02')]:
   self.assertEqual(c.match({'state':st},self.g,city+' council approves a road repair')[0]['districts'],[seat])
  self.assertEqual(c.match({'state':'SC'},self.g,'Charleston council votes on city utilities')[1],'split_or_unresolved_place')
  self.assertEqual(c.match({'state':'IA'},self.g,'Sioux County approves a new permit near Hull')[0]['districts'],['IA-04'])
  self.assertEqual(c.match({'state':'WY'},self.g,'Casper schools convene public hearing')[0]['districts'],['WY-00'])
  self.assertIn('MN-08',self.metadata['states']['MN']['districts'])
  self.assertEqual(c.match({'state':'TX'},self.g,'Tyler council votes on Creek project')[0]['districts'],['TX-01'])
  self.assertEqual(c.match({'state':'TX'},self.g,'Lufkin council votes on Creek project')[0]['districts'],['TX-36'])
  for st in ('AK','DE','ND','SD','VT','WY'):
   self.assertEqual(self.metadata['states'][st]['districts'],[st+'-00'])
  self.assertEqual(c.match({'state':'RI'},self.g,'Providence council votes on its budget')[1],'split_or_unresolved_place')
  self.assertEqual(c.match({'state':'RI'},self.g,'Cranston City Council approves sidewalk contract')[0]['districts'],['RI-02'])
  self.assertEqual(c.match({'state':'RI'},self.g,'Pawtucket City Council approves school contract')[0]['districts'],['RI-01'])
  self.assertEqual(c.match({'state':'ME'},self.g,'Kennebec County approves new budget')[1],'split_or_unresolved_place')
  self.assertEqual(c.match({'state':'ME'},self.g,'Waldo County budget discussion starts')[0]['districts'],['ME-02'])
  self.assertEqual(c.match({'state':'ME'},self.g,'Portland public road project enters construction')[0]['districts'],['ME-01'])
  self.assertTrue(c.match({'state':'ME'},self.g,'Portland public road project enters construction')[0]['state_required'])

 def test_athletics_results_do_not_establish_civic_geography(self):
  self.assertTrue(c.ATHLETIC_HEAD.search('Shelter Island boys basketball team upsets East Islip'))
  self.assertTrue(c.ATHLETIC_HEAD.search('Girls Water Polo Roundup: Win Over Thousand Oaks'))
  self.assertFalse(c.ATHLETIC_HEAD.search('Berkeley school board approves funding for basketball gym renovations'))

 def test_sha_mismatch_and_wrong_congress(self):
  with tempfile.TemporaryDirectory() as p:
   q=Path(p)/'wrong.json'; l=q.with_suffix('.sha256'); q.write_bytes(GEO.read_bytes()+b' ')
   l.write_bytes(SHA.read_bytes())
   with self.assertRaisesRegex(ValueError,'SHA-256'):c.load_configuration(REGISTRY,q,l)
   m=json.loads(GEO.read_bytes());m['congress']=119;q.write_text(json.dumps(m));l.write_text(hashlib.sha256(q.read_bytes()).hexdigest())
   with self.assertRaisesRegex(ValueError,'vintage mismatch'):c.load_configuration(REGISTRY,q,l)

 def parse(self,doc,src=SRC):
  with patch.object(c,'pull',return_value=(doc,URL)):
   return c.parse_article(src,URL,self.g,STAMP)

 def test_original_metadata_and_local_date(self):
  row,reject=self.parse(story());self.assertIsNone(reject)
  self.assertEqual(row['published_at'],'2026-12-11T04:37:00Z')
  self.assertEqual(row['published_local_date'],'2026-12-10')
  self.assertEqual(row['district_id'],'MN-08')
  self.assertEqual(row['geography'],'Duluth')
  self.assertNotIn('excerpt',row)

 def test_reject_discovery_nonarticle_syndication_and_stale(self):
  for u in ['https://news.google.com/rss/articles/a','https://news.example.fake.com/stories/x','https://news.example@host.net/stories/x','https://news.example:8443/stories/x','http://news.example/stories/x','https://news.example/']:
   self.assertIsNone(c.canonical(SRC,u),u)
  with self.assertRaisesRegex(ValueError,'configured HTTPS'):
   c.DomainRedirect(SRC['url']).redirect_request(None,None,302,'',None,'https://foreign.example/news')
  for opts,reason in [
   (dict(author='The Associated Press'),'wire_reprint'),
   (dict(sec='Opinion'),'nonreporting_section'),
   (dict(title='Representative Smith comments on the city budget'),'no_exact_headline_place'),
   (dict(title='A municipality near Duluth adopts the city budget'),'location_near_not_proved_inside'),
   (dict(lede='Duluth, Ga. — The council there approved a budget this evening.'),'different_or_unconfirmed_state_name'),
   (dict(lede='This article never identifies the subject community again.'),'place_not_in_reporting'),
   (dict(stamp='2026-12-12T17:03:00Z'),'outside_freshness'),
   (dict(stamp='2026-10-12T17:03:00Z'),'outside_freshness'),
   (dict(url='https://theoriginal.example/something-else/'),'canonical_different'),
  ]:
   self.assertEqual(self.parse(story(**opts))[1],reason,opts)

 def test_endpoint_fallback_exact_story_and_protected_seat(self):
  row,reject=self.parse(story());self.assertIsNotNone(row)
  sources={**SRC,'singletons':[URL]}
  fake=lambda u,*a,**kw: (b'<html><a href="/stories/duluth-budget/">Duluth council adopts the city budget</a></html>',u) if u.endswith('/news/') else (story(),u) if u==URL else (_ for _ in ()).throw(TimeoutError())
  with patch.object(c,'pull',side_effect=fake):
   rows,health=c.collect(sources,self.g,STAMP,set())
   self.assertEqual(len(rows),1);self.assertEqual(rows[0]['via'],'Original publisher section')
   self.assertEqual([s['status'] for s in health['endpoints']],['unavailable','reachable'])
   rows,health=c.collect(sources,self.g,STAMP,{'MN-08'})
   self.assertFalse(rows)
  fake=lambda u,*a,**kw:(story(),u) if u==URL else (_ for _ in ()).throw(TimeoutError())
  with patch.object(c,'pull',side_effect=fake):
   rows,health=c.collect(sources,self.g,STAMP,set())
   self.assertEqual(rows[0]['via'],'Verified exact publisher article fallback')
   self.assertEqual(health['status'],'unavailable')

 def test_dedup_retention_and_publisher_diversity(self):
  with patch.object(c,'pull',side_effect=lambda u,*a,**k:(feed([(HEAD,URL),(HEAD,URL.rstrip('/'))]),u) if u.endswith('/feed/') else (story(),u)):
   rows,health=c.collect(SRC,self.g,STAMP,set())
  self.assertEqual(len(rows),1); self.assertEqual(health['checked_articles'],1)
  r=rows[0]; s=dict(r,title='DULUTH: council adopts the city budget!',url='https://news.example/stories/dupe')
  m={'unit':SRC}
  retained,counts=c.combine([],rows,m,self.g,STAMP+timedelta(hours=1),set())
  self.assertEqual(counts['retained'],1);self.assertEqual(retained['MN-08'][0]['collected_at'],r['collected_at'])
  merged,counts=c.combine([r,s],[],m,self.g,STAMP,set())
  self.assertEqual(counts['rows'],1);self.assertEqual(counts['title_duplicates'],1)
  self.assertFalse(c.combine([],rows,m,self.g,STAMP+timedelta(days=22),set())[0])

 def test_cannot_replace_legacy_or_wrong_snapshot(self):
  with tempfile.TemporaryDirectory() as d:
   p=Path(d); c.atomic(p/'mn.json',{'schema':1,'congress':119,'state':'MN','districts':{}})
   with self.assertRaisesRegex(ValueError,'foreign or wrong-vintage'):c.load_previous(p,['MN'])

if __name__=='__main__':unittest.main(verbosity=2)
