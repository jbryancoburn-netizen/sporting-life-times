'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict');
const {broadcastStrip}=require('../ncaam-slate.js');
require('../cbb-ledger-scorebug.js');
require('../cbb-retro-live.js');
const matchup=require('../cbb-gamefile-retro.js');
const gf=require('../cbb-inline-gamefile.js');
const html=fs.readFileSync(require('node:path').join(__dirname,'../ncaam-slate.html'),'utf8');
const source=fs.readFileSync(require.resolve('../ncaam-slate.js'),'utf8');
assert.doesNotMatch(html,/cbb-womens-ledger-live/);
assert.match(html,/id="sl-filter-exhibitions"/);
assert.doesNotMatch(source,/sl-filter-exhibitions'\)\.hidden/);
const fixture={id:'401920359',gameId:'401920359',day:'2026-12-02',date:'2026-12-02T23:30:00Z',timed:true,venue:'Arena',broadcast:'ESPN+',
 away:{id:'108',name:'Away State',abbreviation:'AWAY',score:18,games:7,record:'3–5',elo:1530,color:'#a71930',retroSnapshot:{elo:1530,rank:33}},
 home:{id:'160',name:'Home State',abbreviation:'HOME',score:22,games:7,record:'3–5',elo:1560,color:'#1f4067',retroSnapshot:{elo:1560,rank:31}}};
function edition(women,phase){
 const gender=women?'women':'men';
 const g={...fixture,gender,leanLedger:true,phase,retroLiveEnabled:true,retroLivePrior:.6,status:phase==='live'?'6:15 - 1st':phase==='final'?'Final':'Scheduled',
  showThreeRetroRanks:true,compactFinal:true,retroMatchup:{away:fixture.away,home:fixture.home}};
 let headline='';
 const card=global.SLTBasketballScorebug.render({...g,captureLiveTopline:markup=>headline=markup});
 const broadcast=broadcastStrip(g,false,true,headline);
 const gamefile=gf.renderHTML(g,null,null,women,gender+'-fixture',true);
 return {card,broadcast,gamefile};
}
for(const phase of ['upcoming','live','final']){
 const men=edition(false,phase),women=edition(true,phase);
 for(const [name,p] of [['card',/class="[^"]+"/g],['broadcast',/class="[^"]+"/g],['gamefile',/data-inline-tab="[^"]+"/g]]){
  assert.deepEqual(men[name].match(p),women[name].match(p),phase+' '+name+' shared layout and controls');
 }
 if(phase==='live'){
  assert.match(men.broadcast,/1st Half/);
  assert.match(women.broadcast,/1st Qtr/);
 }
}
const comparison=matchup.render({away:fixture.away,home:fixture.home},null,false);
assert.doesNotMatch(comparison,/efficiency games/);
assert.match(comparison,/Record 3–5/);
assert.match(comparison,/Overall RETRO Elo/);
assert.match(comparison,/1530\.0/);
module.exports={edition};
