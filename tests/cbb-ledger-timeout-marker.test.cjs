'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
require('../cbb-ledger-scorebug.js');
const game={
 phase:'live',gender:'men',status:'16:06 - 2nd',liveTimeout:true,retroLiveEnabled:true,
 away:{id:'265',name:'Washington State',abbreviation:'WSU',score:37},
 home:{id:'2692',name:'Weber State',abbreviation:'WEB',score:44}
};
global.SLTRetroLive={estimate:()=>.841,percentages:()=>({away:'15.9',home:'84.1'})};
function render(change={}){
 let rail='';
 const html=global.SLTBasketballScorebug.render({...game,leanLedger:true,suppressMonogram:true,
  captureLiveTopline:value=>{rail=value},...change});
 return {rail,html};
}
test('verified timeout is between game clock/half and RETRO Live, for both editions',()=>{
 for(const [gender,status,label] of [['men','16:06 - 2nd','16:06 · 2nd Half'],
                                     ['women','5:42 - 3rd','5:42 · 3rd Qtr']]){
  const {rail}=render({gender,status});
  assert.match(rail, /class="sl-live-clock"[^>]*>[^<]+<\/span><span class="sl-live-timeout" data-retro-timeout[^>]*>TIMEOUT<\/span><span class="sl-live-odds"/);
  assert.ok(rail.includes(label));
  assert.match(rail,/RETRO Live<\/strong>.*15\.9%.*84\.1%/);
 }
});
test('timeout clears on resume and never carries into halftime, interruptions, pregame, or final',()=>{
 for(const change of [{liveTimeout:false},{liveTimeout:undefined},{liveTimeout:'true'},{status:'Halftime'},
  {status:'4:56 - 2nd Suspended'},{status:'4:56 - 2nd Delayed'},{liveStatusOverride:'Review'},
  {phase:'final',status:'FINAL'},{phase:'upcoming',status:'7:00 PM ET'}, {status:'Clock unavailable'}]){
  const {rail,html}=render(change);assert.doesNotMatch(rail+html,/data-retro-timeout/,JSON.stringify(change));
 }
 assert.doesNotMatch(render({status:'16:06 - 2nd Timeout',liveTimeout:false}).rail,/data-retro-timeout/);
});
test('a confirmed timeout does not invent odds if their source is unavailable',()=>{
 const original=global.SLTRetroLive;
 global.SLTRetroLive={estimate:()=>null};
 try{
  const {rail}=render({omitUnavailableLiveOdds:true});
  assert.match(rail,/class="sl-live-clock".*data-retro-timeout.*>TIMEOUT<\/span>$/);
  assert.doesNotMatch(rail,/sl-live-odds/);
 }finally{global.SLTRetroLive=original}
});
