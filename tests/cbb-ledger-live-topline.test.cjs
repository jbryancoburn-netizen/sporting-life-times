'use strict';
const assert=require('node:assert/strict');
const {broadcastStrip}=require('../ncaam-slate.js');
require('../cbb-retro-live.js');
require('../cbb-ledger-scorebug.js');
const sl=globalThis.SLTBasketballScorebug;
const fixture={id:'401920359',gameId:'401920359',day:'2026-12-02',date:'2026-12-02T23:30:00Z',timed:true,
 venue:'Lundholm Gymnasium',broadcast:'ESPN+',away:{id:'108',name:'Harvard',abbreviation:'HARV',score:14},home:{id:'160',name:'New Hampshire',abbreviation:'UNH',score:19}};
function renderCase(g){
 let header='';
 const game={...fixture,leanLedger:true,retroLiveEnabled:true,phase:'live',gender:'men',status:'4:49 - 1st',retroLivePrior:.7, ...g};
 const card=sl.render({...game,captureLiveTopline:markup=>{header=markup;}});
 return {header,broadcast:broadcastStrip(game,false,true,header),card};
}
for(const [status,gender,label] of [['4:49 - 1st','men','4:49 · 1st Half'],['8:42 - 3rd','women','8:42 · 3rd Qtr'],['HALFTIME','men','Halftime'],['0:18.6 - 2OT','men','0:18.6 · 2OT']]){
 const {header,broadcast,card}=renderCase({status,gender});
 assert.ok(header.includes(label)); assert.match(header,/RETRO Live.+HARV<\/span> <b>\d+%.+UNH<\/span> <b>\d+%/);
 assert.match(broadcast,/<summary class="sl-broadcast-summary sl-broadcast-summary--live">/);
 assert.match(broadcast,/<\/summary><div class="sl-broadcast-body">.*Tipoff.*Lundholm Gymnasium.*ESPN\+/);
 assert.doesNotMatch(card,/class="ledger26-live-headline"|class="ledger26-retro-live"/);
 assert.match(card,/data-team-leads/);
}
assert.match(renderCase({status:'LIVE'}).header,/Live odds not yet available/);
assert.equal(renderCase({phase:'upcoming'}).header,'');
assert.equal(renderCase({phase:'final'}).header,'');
assert.match(sl.render({...fixture,phase:'live',status:'2:05 - 2nd',retroLiveEnabled:true}),/class="ledger26-retro-live"/);
module.exports={renderCase};
