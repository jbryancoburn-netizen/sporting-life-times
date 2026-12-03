'use strict';
const assert=require('node:assert/strict');
const {indexMenPregameArchive,menArchivedPregame}=require('../ncaam-slate.js');
require('../cbb-ledger-scorebug.js');

const day='2026-12-02', date='2026-12-03T01:30:00Z', capture='2026-12-02T14:26:23Z';
const fixture={id:'401900001',day,date,away:{canonical:'ncaa:1',name:'Away',score:15},home:{canonical:'ncaa:2',name:'Home',score:24}};
const original={id:'espn:'+fixture.id,date:day,tipoff_at_utc:date,captured_at_utc:capture,
 away_id:fixture.away.canonical,home_id:fixture.home.canonical,home_win_probability:.85,projected_home_margin:17.5};
const index=(...predictions)=>indexMenPregameArchive({season:'2026-27',predictions});
const empty=new Map();
const frozen=index(original,{...original,captured_at_utc:'2026-12-02T17:00:00Z',projected_home_margin:25});
const saved=menArchivedPregame(frozen,empty,fixture);
assert.deepEqual(saved,{captured:Date.parse(capture),probability:.85,margin:17.5});
assert.equal(menArchivedPregame(frozen,empty,{...fixture,home:fixture.away,away:fixture.home}),null);
assert.equal(menArchivedPregame(frozen,empty,{...fixture,date:capture}),null);
assert.equal(menArchivedPregame(frozen,empty,{...fixture,day:'2026-12-01'}),null);
assert.equal(index({...original,captured_at_utc:date}).size,0);
assert.equal(index({...original,date:'2026-12-03'}).size,0);
assert.equal(index({...original,home_win_probability:2}).size,0);
const scored={margin:17.5,homeId:original.home_id,awayId:original.away_id,homeScore:80,awayScore:63};
const key=day+'|'+fixture.id;
assert.equal(menArchivedPregame(frozen,new Map([[key,scored]]),fixture).homeScore,80);
assert.equal(menArchivedPregame(frozen,new Map([[key,{...scored,margin:12}]]),fixture).homeScore,undefined);
assert.equal(menArchivedPregame(empty,new Map([[key,scored]]),fixture),scored);
for(const phase of ['live','final']){
 let details='';
 const card=globalThis.SLTSportsScorebug.render({...fixture,phase,gender:'men',leanLedger:true,showThreeRetroRanks:true,
  historicalForecast:saved,captureDetails:html=>details=html});
 assert.match(details,/RETRO PREGAME/);
 assert.match(details,/Home −17\.5/);
 if(phase==='live')assert.match(card,/ledger26-favorite-spread/);
}
console.log('Men’s RETRO frozen forecasts survive tipoff without a graded result or local browser cache.');
