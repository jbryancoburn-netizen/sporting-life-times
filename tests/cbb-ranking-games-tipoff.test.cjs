const test=require('node:test'), assert=require('node:assert/strict');
const {scheduledClock, espnMatch, detailedId, dayOf, ledgerHref}=require('../cbb-ranking-games.js');
const december='2026-12-07';
const school={
 id:'indiana-official-2027-11', date:december+'T19:00:00-05:00',
 official_time_tba:false, official_school_time:'7:00 PM'
};
const espn={id:'401921882', date:'2026-12-08T00:00Z',
 status:{type:{name:'STATUS_SCHEDULED',detail:'Mon, December 7th at 7:00 PM EST'}},
 competitions:[{timeValid:true, competitors:[{homeAway:'home',team:{id:'2294'}},{homeAway:'away',team:{id:'84'}}]}]};
test('accepts verified local offsets and confirmed UTC midnight as an Eastern evening tip',()=>{
 assert.equal(scheduledClock(school), school.date);
 assert.equal(dayOf(school.date), december);
 assert.equal(scheduledClock(espn,true), espn.date);
 assert.equal(dayOf(espn.date), december);
 assert.equal(scheduledClock({id:'401921882',date:espn.date,official_tipoff_verified:true}),espn.date);
});
test('never displays an unknown clock, date placeholder or synthetic unverified noon',()=>{
 assert.equal(scheduledClock({...espn,competitions:[{timeValid:false}]}),null);
 assert.equal(scheduledClock({...espn,status:{type:{name:'STATUS_TBD'}}}),null);
 assert.equal(scheduledClock({id:'401921882',date:'2026-12-07T05:00Z'}),null);
 assert.equal(scheduledClock({id:'401921882',date:december}),null);
 assert.equal(scheduledClock({id:'cross-school-2294-2026-12-07_84',date:december+'T12:00:00-05:00',official_time:'6:00 PM'}),null);
 assert.equal(scheduledClock({...school,official_time_tba:true}),null);
});
test('recovers only an exact same-day away/home contest, independently of tipoff',()=>{
 const tbd={...espn,status:{type:{name:'STATUS_TBD'}},competitions:[{...espn.competitions[0],timeValid:false}]};
 assert.equal(espnMatch([tbd],december,'84','2294'),tbd);
 assert.equal(espnMatch([espn],december,'2294','84'),null);
 assert.equal(espnMatch([espn],'2026-12-08','84','2294'),null);
 assert.equal(espnMatch([espn,{...espn,id:'401921883'}],december,'84','2294'),null);
 assert.equal(espnMatch([{...espn,status:{type:{name:'STATUS_CANCELED'}}}],december,'84','2294'),null);
 assert.equal(detailedId(school.id),'');
 assert.equal(detailedId('ncaa:1234567'),'ncaa:1234567');
 assert.equal(ledgerHref('men',december,detailedId(tbd.id)),'ncaam-slate.html?gender=men&date=2026-12-07&game=401921882');
});
