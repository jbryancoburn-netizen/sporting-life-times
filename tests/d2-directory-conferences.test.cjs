const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');

test('team directory and Conference Desk share official art for both DII editions',()=>{
 const context={window:{}};
 vm.runInNewContext(fs.readFileSync('d2-conference-desk.js','utf8'),context);
 const info=context.window.SLTD2ConferenceDesk.conferenceInfo;
 for(const gender of ['men','women']){
  const payload=JSON.parse(fs.readFileSync('data/d2-'+gender+'-2026-27.json','utf8'));
  const names=new Set(payload.teams.map(t=>t.conference).filter(Boolean));
  assert.ok(names.size>=24);
  for(const name of names){
   const conf=info(name);
   if(conf.name==='Independent') assert.equal(conf.art,undefined);
   else {
    assert.match(conf.art || '',/^https:\/\//,name);
    assert.match(conf.site || '',/^https:\/\//,name);
   }
  }
 }
});

test('conference buttons retain named links and a fallback when artwork fails',()=>{
 const script=fs.readFileSync('d2-basketball.js','utf8').split('function directoryPill')[1].split('function renderDirectory')[0];
 assert.match(script,/conferenceInfo/);
 assert.match(script,/leagueHref\(t\.conference\)/);
 assert.match(script,/esc\(conf\.name\)\+' standings"/);
 assert.match(script,/nextElementSibling\.hidden=false;this\.remove\(\)/);
 assert.match(script,/\(conf\.art\?' hidden':''\)/);
});
